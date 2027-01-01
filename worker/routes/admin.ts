import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { z } from 'zod';
import type { Env } from '../types';
import {
  checkRateLimit,
  hashIp,
  signJwt,
  verifyJwt,
  verifyPassword,
} from '../services/security';
import { pushOrderToSteadfast } from '../services/steadfast';
import { getProductById } from '../../packages/shared/index';

export const adminRoutes = new Hono<{ Bindings: Env }>();

const COOKIE_NAME = 'bp_admin_jwt';

function getClientIp(req: Request): string {
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    '127.0.0.1'
  );
}

// Login (public)
adminRoutes.post('/login', async (c) => {
  const db = c.env.DB;
  const ip = getClientIp(c.req.raw);
  const ipHash = await hashIp(ip, c.env.IP_HASH_SALT || 'default-salt');

  const allowed = await checkRateLimit(db, `admin_login:${ipHash}`, 5, 900);
  if (!allowed) {
    return c.json(
      { success: false, message: 'Too many login attempts. Wait 15 minutes.' },
      429
    );
  }

  let body: { password?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, message: 'Invalid JSON' }, 400);
  }

  const password = body.password || '';
  const storedHash = c.env.ADMIN_PASSWORD_HASH || '';
  const ok = await verifyPassword(password, storedHash);
  if (!ok) {
    return c.json({ success: false, message: 'Invalid password' }, 401);
  }

  const jwtSecret = c.env.JWT_SECRET || 'dev-jwt-secret-change-in-production-32chars';
  const token = await signJwt({ role: 'admin' }, jwtSecret, 12 * 3600);
  const isHttps = c.req.url.startsWith('https://');

  setCookie(c, COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'Strict',
    path: '/',
    maxAge: 12 * 3600,
  });

  return c.json({ success: true });
});

adminRoutes.post('/logout', (c) => {
  deleteCookie(c, COOKIE_NAME, { path: '/' });
  return c.json({ success: true });
});

// Auth Middleware for all remaining /api/admin/* routes
adminRoutes.use('/*', async (c, next) => {
  const token = getCookie(c, COOKIE_NAME);
  const jwtSecret = c.env.JWT_SECRET || 'dev-jwt-secret-change-in-production-32chars';
  if (!token) {
    return c.json({ success: false, message: 'Unauthorized' }, 401);
  }
  const claims = await verifyJwt(token, jwtSecret);
  if (!claims || claims.role !== 'admin') {
    return c.json({ success: false, message: 'Unauthorized' }, 401);
  }
  await next();
});

// Dashboard Stats
adminRoutes.get('/stats', async (c) => {
  const range = c.req.query('range') || 'today';
  const db = c.env.DB;
  let sinceClause = "date(created_at) = date('now')";
  if (range === '7d') sinceClause = "created_at >= datetime('now', '-7 days')";
  if (range === '30d') sinceClause = "created_at >= datetime('now', '-30 days')";

  const summary = await db
    .prepare(
      `SELECT
         COUNT(*) as total_orders,
         COALESCE(SUM(CASE WHEN status != 'CANCELLED' THEN total ELSE 0 END), 0) as revenue,
         SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END) as pending_count
       FROM orders WHERE ${sinceClause}`
    )
    .first<{ total_orders: number; revenue: number; pending_count: number }>();

  const openLeadsRow = await db
    .prepare(`SELECT COUNT(*) as open_leads FROM leads WHERE status = 'OPEN'`)
    .first<{ open_leads: number }>();

  const visitsRow = await db
    .prepare(
      `SELECT COUNT(*) as visits, COUNT(DISTINCT ip_hash) as unique_visitors
       FROM page_visits WHERE ${sinceClause}`
    )
    .first<{ visits: number; unique_visitors: number }>();

  const ordersCount = summary?.total_orders ?? 0;
  const openLeads = openLeadsRow?.open_leads ?? 0;
  const conversionRate =
    ordersCount + openLeads > 0
      ? Math.round((ordersCount / (ordersCount + openLeads)) * 100)
      : 0;

  return c.json({
    success: true,
    stats: {
      orders: ordersCount,
      revenue: summary?.revenue ?? 0,
      pending: summary?.pending_count ?? 0,
      openLeads,
      conversionRate,
      visits: visitsRow?.visits ?? 0,
      uniqueVisitors: visitsRow?.unique_visitors ?? 0,
    },
  });
});

// Traffic & Source Breakdown (chatgpt.com, facebook, direct, etc.)
adminRoutes.get('/traffic', async (c) => {
  const range = c.req.query('range') || '7d';
  let sinceClause = "visit_date = date('now')";
  let orderSince = "date(created_at) = date('now')";
  if (range === '7d') {
    sinceClause = "visit_date >= date('now', '-7 days')";
    orderSince = "created_at >= datetime('now', '-7 days')";
  } else if (range === '30d') {
    sinceClause = "visit_date >= date('now', '-30 days')";
    orderSince = "created_at >= datetime('now', '-30 days')";
  }

  const { results: bySource } = await c.env.DB.prepare(
    `SELECT
       utm_source as source,
       COUNT(*) as visits,
       COUNT(DISTINCT ip_hash) as unique_visitors,
       MAX(created_at) as last_visit
     FROM page_visits
     WHERE ${sinceClause}
     GROUP BY utm_source
     ORDER BY visits DESC`
  ).all<{ source: string; visits: number; unique_visitors: number; last_visit: string }>();

  const { results: ordersBySource } = await c.env.DB.prepare(
    `SELECT COALESCE(NULLIF(LOWER(utm_source), ''), 'direct') as source, COUNT(*) as orders
     FROM orders
     WHERE ${orderSince}
     GROUP BY source`
  ).all<{ source: string; orders: number }>();

  const orderMap: Record<string, number> = {};
  for (const r of ordersBySource) orderMap[r.source] = r.orders;

  const { results: recent } = await c.env.DB.prepare(
    `SELECT path, utm_source, referrer, created_at
     FROM page_visits
     ORDER BY id DESC LIMIT 20`
  ).all();

  return c.json({
    success: true,
    sources: bySource.map((s) => ({
      ...s,
      orders: orderMap[s.source] ?? 0,
    })),
    recent,
  });
});

// List Orders with Customer Risk & History Badges
adminRoutes.get('/orders', async (c) => {
  const status = (c.req.query('status') || '').trim();
  const q = (c.req.query('q') || '').trim();
  const page = Math.max(1, Number(c.req.query('page') || 1));
  const limit = 30;
  const offset = (page - 1) * limit;

  const where: string[] = [];
  const binds: unknown[] = [];

  if (status && status !== 'ALL') {
    where.push('o.status = ?');
    binds.push(status);
  }
  if (q) {
    where.push('(o.phone LIKE ? OR o.name LIKE ? OR o.order_no LIKE ?)');
    const like = `%${q}%`;
    binds.push(like, like, like);
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const sql = `
    SELECT o.id, o.order_no, o.phone, o.name, o.address, o.area, o.total,
           o.payment_method, o.bkash_number, o.bkash_trx_id,
           o.status, o.courier, o.consignment_id, o.order_bump, o.created_at,
           c.total_orders as cust_total, c.delivered_orders as cust_delivered,
           c.returned_orders as cust_returned, c.is_blacklisted as cust_blacklisted
    FROM orders o
    LEFT JOIN customers c ON o.phone = c.phone
    ${whereSql}
    ORDER BY o.id DESC
    LIMIT ? OFFSET ?
  `;

  const { results } = await c.env.DB.prepare(sql)
    .bind(...binds, limit, offset)
    .all();

  return c.json({ success: true, orders: results, page });
});

// Order Detail
adminRoutes.get('/orders/:orderNo', async (c) => {
  const orderNo = c.req.param('orderNo');
  const db = c.env.DB;
  const order = await db
    .prepare(
      `SELECT o.*, c.total_orders as cust_total, c.delivered_orders as cust_delivered,
              c.returned_orders as cust_returned, c.is_blacklisted as cust_blacklisted
       FROM orders o
       LEFT JOIN customers c ON o.phone = c.phone
       WHERE o.order_no = ?`
    )
    .bind(orderNo)
    .first<Record<string, unknown>>();

  if (!order) return c.json({ success: false, message: 'Order not found' }, 404);

  const { results: items } = await db
    .prepare('SELECT * FROM order_items WHERE order_id = ?')
    .bind(order.id)
    .all<{ product_id: string; size: string; qty: number; unit_price: number; line_total: number; is_upsell: number }>();

  const { results: history } = await db
    .prepare('SELECT * FROM order_status_history WHERE order_id = ? ORDER BY id DESC')
    .bind(order.id)
    .all();

  return c.json({
    success: true,
    order,
    items: items.map((it) => ({
      ...it,
      nameBn: getProductById(it.product_id)?.nameBn ?? it.product_id,
    })),
    history,
  });
});

// Update Order Status / Address / Note
const updateOrderSchema = z.object({
  status: z
    .enum(['PENDING', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'RETURNED', 'CANCELLED'])
    .optional(),
  address: z.string().trim().min(5).max(400).optional(),
  phone: z.string().trim().min(11).max(15).optional(),
  internalNote: z.string().trim().max(500).optional(),
});

adminRoutes.patch('/orders/:orderNo', async (c) => {
  const orderNo = c.req.param('orderNo');
  const raw = await c.req.json().catch(() => ({}));
  const parsed = updateOrderSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ success: false, message: 'Invalid update payload' }, 400);
  }

  const db = c.env.DB;
  const order = await db
    .prepare('SELECT id, status, phone FROM orders WHERE order_no = ?')
    .bind(orderNo)
    .first<{ id: number; status: string; phone: string }>();

  if (!order) return c.json({ success: false, message: 'Order not found' }, 404);

  const d = parsed.data;
  const sets: string[] = ["updated_at = datetime('now')"];
  const binds: unknown[] = [];

  if (d.status) {
    sets.push('status = ?');
    binds.push(d.status);
  }
  if (d.address !== undefined) {
    sets.push('address = ?');
    binds.push(d.address);
  }
  if (d.phone !== undefined) {
    sets.push('phone = ?');
    binds.push(d.phone);
  }
  if (d.internalNote !== undefined) {
    sets.push('internal_note = ?');
    binds.push(d.internalNote);
  }

  await db
    .prepare(`UPDATE orders SET ${sets.join(', ')} WHERE id = ?`)
    .bind(...binds, order.id)
    .run();

  if (d.status && d.status !== order.status) {
    await db
      .prepare(
        `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by)
         VALUES (?, ?, ?, 'admin')`
      )
      .bind(order.id, order.status, d.status)
      .run();

    if (d.status === 'DELIVERED' && order.status !== 'DELIVERED') {
      await db
        .prepare('UPDATE customers SET delivered_orders = delivered_orders + 1 WHERE phone = ?')
        .bind(order.phone)
        .run();
    } else if (d.status === 'RETURNED' && order.status !== 'RETURNED') {
      await db
        .prepare('UPDATE customers SET returned_orders = returned_orders + 1 WHERE phone = ?')
        .bind(order.phone)
        .run();
    }
  }

  return c.json({ success: true });
});

// Push Order to Steadfast Courier
adminRoutes.post('/orders/:orderNo/courier', async (c) => {
  const orderNo = c.req.param('orderNo');
  const db = c.env.DB;
  const order = await db
    .prepare('SELECT id, order_no, name, phone, address, total, status, note FROM orders WHERE order_no = ?')
    .bind(orderNo)
    .first<{
      id: number;
      order_no: string;
      name: string;
      phone: string;
      address: string;
      total: number;
      status: string;
      note: string;
    }>();

  if (!order) return c.json({ success: false, message: 'Order not found' }, 404);

  const result = await pushOrderToSteadfast(c.env, {
    invoice: order.order_no,
    recipientName: order.name,
    recipientPhone: order.phone,
    recipientAddress: order.address,
    codAmount: order.total,
    note: order.note || undefined,
  });

  if (!result.ok) {
    return c.json({ success: false, message: result.error || 'Courier push failed' }, 400);
  }

  await db.batch([
    db
      .prepare(
        `UPDATE orders SET status = 'SHIPPED', courier = 'steadfast',
         consignment_id = ?, tracking_code = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(result.consignmentId || '', result.trackingCode || '', order.id),
    db
      .prepare(
        `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by)
         VALUES (?, ?, 'SHIPPED', 'admin:steadfast')`
      )
      .bind(order.id, order.status),
  ]);

  return c.json({
    success: true,
    consignmentId: result.consignmentId,
    trackingCode: result.trackingCode,
  });
});

// Leads Management
adminRoutes.get('/leads', async (c) => {
  const status = c.req.query('status') || 'OPEN';
  const where = status === 'ALL' ? '' : 'WHERE status = ?';
  const stmt = c.env.DB.prepare(
    `SELECT * FROM leads ${where} ORDER BY id DESC LIMIT 100`
  );
  const { results } = status === 'ALL' ? await stmt.all() : await stmt.bind(status).all();
  return c.json({ success: true, leads: results });
});

adminRoutes.patch('/leads/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const raw = await c.req.json().catch(() => ({})) as { status?: string; note?: string };
  if (!['OPEN', 'CONVERTED', 'DISCARDED'].includes(raw.status || '')) {
    return c.json({ success: false, message: 'Invalid status' }, 400);
  }
  await c.env.DB.prepare(
    `UPDATE leads SET status = ?, note = COALESCE(?, note), updated_at = datetime('now') WHERE id = ?`
  )
    .bind(raw.status, raw.note ?? null, id)
    .run();
  return c.json({ success: true });
});

// Customer History & Blacklist
adminRoutes.get('/customers/:phone', async (c) => {
  const phone = c.req.param('phone');
  const db = c.env.DB;
  const customer = await db
    .prepare('SELECT * FROM customers WHERE phone = ?')
    .bind(phone)
    .first();
  if (!customer) return c.json({ success: false, message: 'Customer not found' }, 404);

  const { results: orders } = await db
    .prepare('SELECT order_no, total, status, created_at FROM orders WHERE phone = ? ORDER BY id DESC')
    .bind(phone)
    .all();

  return c.json({ success: true, customer, orders });
});

adminRoutes.patch('/customers/:phone', async (c) => {
  const phone = c.req.param('phone');
  const raw = await c.req.json().catch(() => ({})) as {
    isBlacklisted?: boolean;
    note?: string;
  };

  await c.env.DB.prepare(
    `UPDATE customers
     SET is_blacklisted = COALESCE(?, is_blacklisted),
         note = COALESCE(?, note)
     WHERE phone = ?`
  )
    .bind(
      raw.isBlacklisted === undefined ? null : raw.isBlacklisted ? 1 : 0,
      raw.note ?? null,
      phone
    )
    .run();

  return c.json({ success: true });
});

// Bulk Inquiries
adminRoutes.get('/bulk-inquiries', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM bulk_inquiries ORDER BY id DESC LIMIT 100'
  ).all();
  return c.json({ success: true, inquiries: results });
});

// ==================== CATALOG: CATEGORIES & SUB-CATEGORIES ====================
adminRoutes.get('/categories', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT * FROM categories ORDER BY parent_id ASC NULLS FIRST, sort_order ASC, id ASC'
  ).all();
  return c.json({ success: true, categories: results });
});

const categorySchema = z.object({
  nameBn: z.string().trim().min(1).max(80),
  slug: z.string().trim().min(1).max(80).regex(/^[a-z0-9-]+$/),
  parentId: z.number().int().positive().nullable().optional(),
  sortOrder: z.number().int().optional().default(0),
});

adminRoutes.post('/categories', async (c) => {
  const raw = await c.req.json().catch(() => ({}));
  const parsed = categorySchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ success: false, message: 'Invalid category data (use lowercase slug like polo-shirts)' }, 400);
  }
  const d = parsed.data;
  try {
    const res = await c.env.DB.prepare(
      `INSERT INTO categories (name_bn, slug, parent_id, sort_order, is_active)
       VALUES (?, ?, ?, ?, 1) RETURNING *`
    )
      .bind(d.nameBn, d.slug, d.parentId ?? null, d.sortOrder)
      .first();
    return c.json({ success: true, category: res }, 201);
  } catch (err) {
    return c.json({ success: false, message: 'Slug already exists or invalid parent category' }, 400);
  }
});

adminRoutes.delete('/categories/:id', async (c) => {
  const id = Number(c.req.param('id'));
  await c.env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(id).run();
  return c.json({ success: true });
});

// ==================== CATALOG: PRODUCTS & IMAGE UPLOAD ====================
adminRoutes.get('/products', async (c) => {
  const { results } = await c.env.DB.prepare(
    `SELECT p.*, c.name_bn as category_name, sc.name_bn as subcategory_name
     FROM products p
     LEFT JOIN categories c ON p.category_id = c.id
     LEFT JOIN categories sc ON p.subcategory_id = sc.id
     ORDER BY p.sort_order ASC, p.created_at DESC`
  ).all();
  return c.json({ success: true, products: results });
});

const productUpsertSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  slug: z.string().trim().min(2).max(120),
  styleNo: z.string().trim().max(40).optional().default('BP-NEW'),
  nameBn: z.string().trim().min(2).max(120),
  color: z.string().trim().max(50).optional().default('Standard'),
  fabric: z.string().trim().max(120).optional().default('100% Cotton'),
  regularPrice: z.number().int().min(1),
  offerPrice: z.number().int().min(1),
  categoryId: z.number().int().positive(),
  subcategoryId: z.number().int().positive().nullable().optional(),
  shortDesc: z.string().trim().max(250).optional().default(''),
  description: z.string().trim().max(5000).optional().default(''),
  sizes: z.array(z.string()).min(1).optional().default(['S', 'M', 'L', 'XL', 'XXL', '3XL']),
  images: z.object({
    front: z.string().min(1),
    gallery: z.array(z.string()).optional().default([]),
  }),
  stockQty: z.number().int().min(0).optional().default(100),
  isFeatured: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

adminRoutes.post('/products', async (c) => {
  const raw = await c.req.json().catch(() => ({}));
  const parsed = productUpsertSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ success: false, message: 'Invalid product data', errors: parsed.error.flatten() }, 400);
  }
  const d = parsed.data;
  const id = d.id || `prod-${Date.now().toString(36)}`;
  const cleanSlug = d.slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');

  try {
    await c.env.DB.prepare(
      `INSERT INTO products (
         id, slug, style_no, name_bn, color, fabric, regular_price, offer_price,
         sizes, images, category_id, subcategory_id, short_desc, description,
         stock_qty, is_featured, is_active, sort_order
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 10)`
    )
      .bind(
        id,
        cleanSlug,
        d.styleNo,
        d.nameBn,
        d.color,
        d.fabric,
        d.regularPrice,
        d.offerPrice,
        JSON.stringify(d.sizes),
        JSON.stringify(d.images),
        d.categoryId,
        d.subcategoryId ?? null,
        d.shortDesc,
        d.description,
        d.stockQty,
        d.isFeatured ? 1 : 0,
        d.isActive ? 1 : 0
      )
      .run();
    return c.json({ success: true, id, slug: cleanSlug }, 201);
  } catch (err) {
    return c.json({ success: false, message: 'Slug already exists or database error' }, 400);
  }
});

adminRoutes.patch('/products/:id', async (c) => {
  const id = c.req.param('id');
  const raw = await c.req.json().catch(() => ({})) as Record<string, unknown>;
  const existing = await c.env.DB.prepare('SELECT * FROM products WHERE id = ?').bind(id).first();
  if (!existing) return c.json({ success: false, message: 'Product not found' }, 404);

  if (typeof raw.isActive === 'boolean') {
    await c.env.DB.prepare('UPDATE products SET is_active = ? WHERE id = ?')
      .bind(raw.isActive ? 1 : 0, id)
      .run();
    return c.json({ success: true });
  }

  const parsed = productUpsertSchema.partial().safeParse(raw);
  if (!parsed.success) {
    return c.json({ success: false, message: 'Invalid update data' }, 400);
  }
  const d = parsed.data;
  await c.env.DB.prepare(
    `UPDATE products SET
       slug = COALESCE(?, slug),
       style_no = COALESCE(?, style_no),
       color = COALESCE(?, color),
       fabric = COALESCE(?, fabric),
       name_bn = COALESCE(?, name_bn),
       regular_price = COALESCE(?, regular_price),
       offer_price = COALESCE(?, offer_price),
       category_id = COALESCE(?, category_id),
       subcategory_id = ?,
       short_desc = COALESCE(?, short_desc),
       description = COALESCE(?, description),
       stock_qty = COALESCE(?, stock_qty),
       images = COALESCE(?, images)
     WHERE id = ?`
  )
    .bind(
      d.slug ? d.slug.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '') : null,
      d.styleNo ?? null,
      d.color ?? null,
      d.fabric ?? null,
      d.nameBn ?? null,
      d.regularPrice ?? null,
      d.offerPrice ?? null,
      d.categoryId ?? null,
      d.subcategoryId === undefined ? existing.subcategory_id : d.subcategoryId,
      d.shortDesc ?? null,
      d.description ?? null,
      d.stockQty ?? null,
      d.images ? JSON.stringify(d.images) : null,
      id
    )
    .run();

  return c.json({ success: true });
});

adminRoutes.delete('/products/:id', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare('DELETE FROM products WHERE id = ?').bind(id).run();
  return c.json({ success: true });
});

adminRoutes.post('/upload', async (c) => {
  const raw = await c.req.json().catch(() => ({})) as { mimeType?: string; dataBase64?: string };
  const mime = raw.mimeType || 'image/webp';
  const b64 = (raw.dataBase64 || '').replace(/^data:[^;]+;base64,/, '');

  if (!['image/webp', 'image/jpeg', 'image/png', 'image/avif'].includes(mime)) {
    return c.json({ success: false, message: 'Only WebP/JPG/PNG/AVIF images allowed' }, 400);
  }
  if (!b64 || b64.length > 1_400_000) {
    return c.json({ success: false, message: 'Image too large (max ~1MB)' }, 400);
  }

  const id = `img_${Date.now().toString(36)}_${crypto.randomUUID().slice(0, 6)}`;
  await c.env.DB.prepare(
    `INSERT INTO media (id, mime_type, data_base64, size_bytes) VALUES (?, ?, ?, ?)`
  )
    .bind(id, mime, b64, b64.length)
    .run();

  return c.json({ success: true, id, url: `/api/media/${id}` }, 201);
});

// CSV Export
adminRoutes.get('/export.csv', async (c) => {
  const from = c.req.query('from');
  const to = c.req.query('to');
  const where: string[] = [];
  const binds: unknown[] = [];
  if (from) {
    where.push('date(created_at) >= date(?)');
    binds.push(from);
  }
  if (to) {
    where.push('date(created_at) <= date(?)');
    binds.push(to);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const { results } = await c.env.DB.prepare(
    `SELECT order_no, name, phone, address, area, total, status, consignment_id, created_at
     FROM orders ${whereSql} ORDER BY id DESC LIMIT 2000`
  )
    .bind(...binds)
    .all<Record<string, unknown>>();

  const headers = ['order_no', 'name', 'phone', 'address', 'area', 'total', 'status', 'consignment_id', 'created_at'];
  const escapeCsv = (val: unknown) => {
    const s = String(val ?? '').replace(/"/g, '""');
    return `"${s}"`;
  };
  const lines = [
    headers.join(','),
    ...results.map((r) => headers.map((h) => escapeCsv(r[h])).join(',')),
  ];

  return new Response('\uFEFF' + lines.join('\r\n'), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="bini-polo-orders.csv"',
    },
  });
});

