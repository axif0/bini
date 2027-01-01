import { Hono } from 'hono';
import type { Env } from '../types';
import {
  PRODUCTS,
  SITE_CONFIG,
  SIZE_CHART,
  bulkInquirySchema,
  calculateOrderPricing,
  createOrderSchema,
  getProductById,
  leadSchema,
  normalizeBdPhone,
  isValidBdPhone,
  upsellSchema,
} from '../../packages/shared/index';
import { checkRateLimit, hashIp } from '../services/security';
import { sendMetaCapiPurchase } from '../services/metaCapi';
import { sendTelegramOrderAlert } from '../services/telegram';
import { sendEmailOrderAlert } from '../services/emailAlert';

export const publicRoutes = new Hono<{ Bindings: Env }>();

function getClientIp(req: Request): string {
  return (
    req.headers.get('cf-connecting-ip') ||
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    '127.0.0.1'
  );
}

// 1. Public Config
publicRoutes.get('/config', (c) => {
  return c.json({
    success: true,
    products: PRODUCTS,
    sizeChart: SIZE_CHART,
    deliveryFees: SITE_CONFIG.deliveryFees,
    freeDeliveryMinQty: SITE_CONFIG.freeDeliveryMinQty,
    comboPrices: SITE_CONFIG.comboPrices,
    orderBump: SITE_CONFIG.orderBump,
    postPurchaseUpsell: SITE_CONFIG.postPurchaseUpsell,
    hotline: SITE_CONFIG.hotlineDisplay,
    whatsappNumber: SITE_CONFIG.whatsappNumber,
  });
});

// 1b. Dynamic E-Commerce Catalog (Categories + Products)
publicRoutes.get('/catalog', async (c) => {
  const db = c.env.DB;
  const catSlug = (c.req.query('category') || '').trim();
  const subSlug = (c.req.query('subcategory') || '').trim();
  const q = (c.req.query('q') || '').trim();

  const { results: categories } = await db
    .prepare('SELECT id, name_bn, slug, parent_id, sort_order FROM categories WHERE is_active = 1 ORDER BY sort_order ASC, id ASC')
    .all<{ id: number; name_bn: string; slug: string; parent_id: number | null; sort_order: number }>();

  const where: string[] = ['p.is_active = 1'];
  const binds: unknown[] = [];

  if (catSlug) {
    where.push('c.slug = ?');
    binds.push(catSlug);
  }
  if (subSlug) {
    where.push('sc.slug = ?');
    binds.push(subSlug);
  }
  if (q) {
    where.push('(p.name_bn LIKE ? OR p.style_no LIKE ? OR p.short_desc LIKE ?)');
    const like = `%${q}%`;
    binds.push(like, like, like);
  }

  const { results: products } = await db
    .prepare(
      `SELECT p.id, p.slug, p.style_no, p.name_bn, p.color, p.fabric,
              p.regular_price, p.offer_price, p.sizes, p.images,
              p.category_id, p.subcategory_id, p.short_desc, p.description,
              p.stock_qty, p.is_featured,
              c.name_bn as category_name, c.slug as category_slug,
              sc.name_bn as subcategory_name, sc.slug as subcategory_slug
       FROM products p
       LEFT JOIN categories c ON p.category_id = c.id
       LEFT JOIN categories sc ON p.subcategory_id = sc.id
       WHERE ${where.join(' AND ')}
       ORDER BY p.is_featured DESC, p.sort_order ASC, p.created_at DESC`
    )
    .bind(...binds)
    .all<Record<string, unknown>>();

  return c.json({
    success: true,
    categories,
    products: products.map((p) => ({
      ...p,
      sizes: safeJsonParse(String(p.sizes || '[]'), ['S', 'M', 'L', 'XL']),
      images: safeJsonParse(String(p.images || '{}'), {}),
    })),
  });
});

// 1c. Single Product by Slug or ID
publicRoutes.get('/catalog/products/:slug', async (c) => {
  const slug = c.req.param('slug');
  const db = c.env.DB;
  const product = await db
    .prepare(
      `SELECT p.*, c.name_bn as category_name, c.slug as category_slug,
              sc.name_bn as subcategory_name, sc.slug as subcategory_slug
       FROM products p
       LEFT JOIN categories c ON p.category_id = c.id
       LEFT JOIN categories sc ON p.subcategory_id = sc.id
       WHERE (p.slug = ? OR p.id = ?) AND p.is_active = 1
       LIMIT 1`
    )
    .bind(slug, slug)
    .first<Record<string, unknown>>();

  if (!product) {
    return c.json({ success: false, message: 'Product not found' }, 404);
  }

  const { results: related } = await db
    .prepare(
      `SELECT id, slug, name_bn, regular_price, offer_price, images
       FROM products
       WHERE is_active = 1 AND id != ?
       ORDER BY sort_order ASC LIMIT 4`
    )
    .bind(product.id)
    .all<Record<string, unknown>>();

  return c.json({
    success: true,
    product: {
      ...product,
      sizes: safeJsonParse(String(product.sizes || '[]'), ['S', 'M', 'L', 'XL']),
      images: safeJsonParse(String(product.images || '{}'), {}),
    },
    related: related.map((r) => ({
      ...r,
      images: safeJsonParse(String(r.images || '{}'), {}),
    })),
  });
});

// 1d. Serve Uploaded Media from D1
publicRoutes.get('/media/:id', async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB.prepare('SELECT mime_type, data_base64 FROM media WHERE id = ?')
    .bind(id)
    .first<{ mime_type: string; data_base64: string }>();

  if (!row) return c.notFound();

  const binStr = atob(row.data_base64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }

  return new Response(bytes, {
    headers: {
      'Content-Type': row.mime_type,
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
});

// 1e. Lightweight Page Visit Tracker (ChatGPT / Facebook / Direct)
publicRoutes.post('/visit', async (c) => {
  let raw: {
    path?: string;
    utm_source?: string;
    utm_medium?: string;
    utm_campaign?: string;
    referrer?: string;
  } = {};
  try {
    raw = await c.req.json();
  } catch {
    return c.json({ success: false }, 400);
  }

  let source = (raw.utm_source || '').trim().toLowerCase().slice(0, 100);
  const ref = (raw.referrer || '').trim().slice(0, 300);
  if (!source && ref) {
    try {
      source = new URL(ref).hostname.replace(/^www\./, '').toLowerCase();
    } catch {}
  }
  if (!source) source = 'direct';

  const ip = getClientIp(c.req.raw);
  const ipHash = await hashIp(ip, c.env.IP_HASH_SALT || 'default-salt');

  await c.env.DB.prepare(
    `INSERT INTO page_visits (path, utm_source, utm_medium, utm_campaign, referrer, ip_hash, visit_date)
     VALUES (?, ?, ?, ?, ?, ?, date('now'))`
  )
    .bind(
      (raw.path || '/').slice(0, 200),
      source,
      (raw.utm_medium || '').slice(0, 100),
      (raw.utm_campaign || '').slice(0, 120),
      ref,
      ipHash
    )
    .run();

  return c.json({ success: true });
});

function safeJsonParse<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

// 2. Incomplete Lead Capture (800ms debounced from frontend)
publicRoutes.post('/leads', async (c) => {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return c.json({ success: false, message: 'Invalid JSON' }, 400);
  }

  const parsed = leadSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json(
      { success: false, errors: parsed.error.flatten().fieldErrors },
      400
    );
  }

  const { name, phone, address, area, lines, utm } = parsed.data;
  const db = c.env.DB;

  await db
    .prepare(
      `INSERT INTO leads (phone, name, address, area, cart, utm, status, lead_date)
       VALUES (?, ?, ?, ?, ?, ?, 'OPEN', date('now'))
       ON CONFLICT(phone, lead_date) DO UPDATE SET
         name = CASE WHEN excluded.name != '' THEN excluded.name ELSE leads.name END,
         address = CASE WHEN excluded.address != '' THEN excluded.address ELSE leads.address END,
         area = excluded.area,
         cart = CASE WHEN excluded.cart != '[]' THEN excluded.cart ELSE leads.cart END,
         utm = CASE WHEN excluded.utm != '{}' THEN excluded.utm ELSE leads.utm END,
         updated_at = datetime('now')`
    )
    .bind(
      phone,
      name,
      address,
      area,
      JSON.stringify(lines),
      JSON.stringify(utm || {})
    )
    .run();

  return c.json({ success: true });
});

// 3. Create Order (Public COD Checkout)
publicRoutes.post('/orders', async (c) => {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return c.json({ success: false, message: 'Invalid JSON' }, 400);
  }

  const parsed = createOrderSchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const [k, msgs] of Object.entries(parsed.error.flatten().fieldErrors)) {
      if (msgs && msgs.length > 0) fieldErrors[k] = msgs[0];
    }
    return c.json({ success: false, errors: fieldErrors }, 400);
  }

  const input = parsed.data;

  // 1) Honeypot check: silently fake 201 to bots without saving anything
  if (input.website && input.website.trim() !== '') {
    return c.json(
      {
        success: true,
        orderNo: `BP-26-${String(Math.floor(100000 + Math.random() * 899999))}`,
        subtotal: 350,
        deliveryFee: 60,
        discount: 0,
        total: 950,
        eventId: `evt_hp_${Date.now()}`,
      },
      201
    );
  }

  const db = c.env.DB;
  const ip = getClientIp(c.req.raw);
  const ipHash = await hashIp(ip, c.env.IP_HASH_SALT || 'default-salt');

  // 2) Rate limit: max 5 order attempts per IP per 10 minutes
  const allowed = await checkRateLimit(db, `order_ip:${ipHash}`, 5, 600);
  if (!allowed) {
    return c.json(
      { success: false, message: 'কিছুক্ষণ পর আবার চেষ্টা করুন।' },
      429
    );
  }

  // 3) Blacklist check
  const existingCustomer = await db
    .prepare('SELECT is_blacklisted FROM customers WHERE phone = ?')
    .bind(input.phone)
    .first<{ is_blacklisted: number }>();

  if (existingCustomer?.is_blacklisted === 1) {
    return c.json(
      {
        success: false,
        message: `দুঃখিত, এই নাম্বার থেকে অনলাইন অর্ডার সাময়িকভাবে বন্ধ আছে। অনুগ্রহ করে হটলাইনে (${SITE_CONFIG.hotlineDisplay}) যোগাযোগ করুন।`,
      },
      403
    );
  }

  // 4) Duplicate order guard within 24h (status != CANCELLED)
  const guardHours = SITE_CONFIG.duplicateOrderGuardHours;
  const recentOrder = await db
    .prepare(
      `SELECT order_no FROM orders
       WHERE phone = ?
         AND status != 'CANCELLED'
         AND created_at >= datetime('now', ?)
       LIMIT 1`
    )
    .bind(input.phone, `-${guardHours} hours`)
    .first<{ order_no: string }>();

  if (recentOrder) {
    return c.json(
      {
        success: false,
        order_restriction: true,
        existingOrderNo: recentOrder.order_no,
        hotline: SITE_CONFIG.hotlineDisplay,
        whatsapp: SITE_CONFIG.whatsappNumber,
        message:
          'আপনি আজ ইতিমধ্যে একটি অর্ডার করেছেন। পরিবর্তন বা নতুন অর্ডারের জন্য হটলাইনে কল করুন।',
      },
      409
    );
  }

  // 5) Server-side authoritative pricing calculation (load D1 products first)
  const { results: dbProducts } = await db
    .prepare('SELECT id, name_bn, regular_price, offer_price FROM products WHERE is_active = 1')
    .all<{ id: string; name_bn: string; regular_price: number; offer_price: number }>();

  const catalogMap: Record<string, { id: string; nameBn: string; regularPrice: number; offerPrice: number }> = {};
  for (const dp of dbProducts) {
    catalogMap[dp.id] = {
      id: dp.id,
      nameBn: dp.name_bn,
      regularPrice: dp.regular_price,
      offerPrice: dp.offer_price,
    };
  }

  let pricing;
  try {
    pricing = calculateOrderPricing({
      lines: input.lines,
      area: input.area,
      orderBump: input.orderBump,
      bumpLine: input.bumpLine,
      paymentMethod: input.paymentMethod,
      catalogMap,
    });
  } catch {
    return c.json({ success: false, message: 'অনুগ্রহ করে সঠিক প্রোডাক্ট সিলেক্ট করুন।' }, 400);
  }

  // 6) Generate human-friendly order number BP-YY-NNNNNN
  const seqRow = await db
    .prepare(
      `UPDATE counters SET value = value + 1 WHERE name = 'order_seq' RETURNING value`
    )
    .first<{ value: number }>();
  const seq = seqRow?.value ?? Math.floor(Date.now() / 1000);
  const yy = new Date().getFullYear().toString().slice(-2);
  const orderNo = `BP-${yy}-${String(seq).padStart(6, '0')}`;
  const eventId = `evt_${orderNo}_${crypto.randomUUID().slice(0, 8)}`;
  const ua = (c.req.header('user-agent') || '').slice(0, 250);

  // 7) Upsert customer
  await db
    .prepare(
      `INSERT INTO customers (phone, name, address, area, total_orders, last_order_at)
       VALUES (?, ?, ?, ?, 1, datetime('now'))
       ON CONFLICT(phone) DO UPDATE SET
         name = excluded.name,
         address = excluded.address,
         area = excluded.area,
         total_orders = customers.total_orders + 1,
         last_order_at = datetime('now')`
    )
    .bind(input.phone, input.name, input.address, input.area)
    .run();

  // 8) Insert order
  const paymentMethod = input.paymentMethod === 'bkash' ? 'bkash' : 'cod';
  const bkashNumber =
    paymentMethod === 'bkash' ? normalizeBdPhone(input.bkashNumber || '') : '';
  const bkashTrxId =
    paymentMethod === 'bkash' ? (input.bkashTrxId || '').trim().toUpperCase() : '';

  const orderInsert = await db
    .prepare(
      `INSERT INTO orders (
         order_no, phone, name, address, area, note,
         payment_method, bkash_number, bkash_trx_id,
         subtotal, delivery_fee, discount, total, order_bump,
         status, utm_source, utm_campaign, fbp, fbc, fbclid, landing_slug, landing_url,
         ip_hash, user_agent, event_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING id`
    )
    .bind(
      orderNo,
      input.phone,
      input.name,
      input.address,
      input.area,
      input.note || '',
      paymentMethod,
      bkashNumber,
      bkashTrxId,
      pricing.subtotal,
      pricing.deliveryFee,
      pricing.totalSavings,
      pricing.total,
      input.orderBump ? 1 : 0,
      input.tracking?.utm_source || '',
      input.tracking?.utm_campaign || '',
      input.tracking?.fbp || '',
      input.tracking?.fbc || '',
      input.tracking?.fbclid || '',
      input.tracking?.landing_slug || '',
      input.tracking?.landing_url || '',
      ipHash,
      ua,
      eventId
    )
    .first<{ id: number }>();

  const orderId = orderInsert?.id;

  if (orderId) {
    // 9) Insert order_items + status history + convert open leads
    const itemStatements = pricing.pricedLines.map((line) =>
      db
        .prepare(
          `INSERT INTO order_items (order_id, product_id, size, qty, unit_price, line_total, is_upsell)
           VALUES (?, ?, ?, ?, ?, ?, 0)`
        )
        .bind(
          orderId,
          line.productId,
          line.size,
          line.qty,
          line.unitOfferPrice,
          line.lineTotal
        )
    );

    itemStatements.push(
      db
        .prepare(
          `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by)
           VALUES (?, NULL, 'PENDING', 'customer')`
        )
        .bind(orderId),
      db
        .prepare(
          `UPDATE leads SET status = 'CONVERTED', updated_at = datetime('now')
           WHERE phone = ? AND status = 'OPEN'`
        )
        .bind(input.phone)
    );

    await db.batch(itemStatements);
  }

  // 10) Non-blocking Meta CAPI + Telegram notification
  const itemsSummary = pricing.pricedLines
    .map((l) => `${l.productId} (${l.size}) ×${l.qty}`)
    .join(', ');

  const bgTask = Promise.allSettled([
    sendMetaCapiPurchase(c.env, {
      eventId,
      phone: input.phone,
      total: pricing.total,
      orderNo,
      productIds: pricing.pricedLines.map((l) => l.productId),
      fbp: input.tracking?.fbp,
      fbc: input.tracking?.fbc,
      clientIp: ip,
      userAgent: ua,
      sourceUrl: input.tracking?.landing_url,
    }),
    sendTelegramOrderAlert(c.env, {
      orderNo,
      name: input.name,
      phone: input.phone,
      address: input.address,
      area: input.area,
      total: pricing.total,
      itemsSummary,
      hasBump: Boolean(input.orderBump),
    }),
    sendEmailOrderAlert(c.env, {
      orderNo,
      name: input.name,
      phone: input.phone,
      address: input.address,
      area: input.area,
      total: pricing.total,
      itemsSummary,
      paymentMethod,
      hasBump: Boolean(input.orderBump),
    }),
  ]);

  if (c.executionCtx && typeof c.executionCtx.waitUntil === 'function') {
    c.executionCtx.waitUntil(bgTask);
  }

  return c.json(
    {
      success: true,
      orderNo,
      subtotal: pricing.subtotal,
      deliveryFee: pricing.deliveryFee,
      discount: pricing.totalSavings,
      total: pricing.total,
      eventId,
    },
    201
  );
});

// 4. Post-Purchase 15-minute Upsell
publicRoutes.patch('/orders/:orderNo/items', async (c) => {
  const orderNo = c.req.param('orderNo');
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return c.json({ success: false, message: 'Invalid JSON' }, 400);
  }

  const parsed = upsellSchema.safeParse(raw);
  if (!parsed.success) {
    return c.json({ success: false, message: 'সঠিক প্রোডাক্ট ও সাইজ সিলেক্ট করুন' }, 400);
  }

  const db = c.env.DB;
  const order = await db
    .prepare(
      `SELECT id, status, subtotal, delivery_fee, total, created_at
       FROM orders WHERE order_no = ?`
    )
    .bind(orderNo)
    .first<{
      id: number;
      status: string;
      subtotal: number;
      delivery_fee: number;
      total: number;
      created_at: string;
    }>();

  if (!order) {
    return c.json({ success: false, message: 'অর্ডারটি পাওয়া যায়নি' }, 404);
  }

  if (order.status !== 'PENDING') {
    return c.json(
      { success: false, message: 'এই অর্ডারটি ইতিমধ্যে কনফার্ম বা প্রসেস হয়ে গেছে' },
      400
    );
  }

  // Enforce 15-minute upsell window
  const createdMs = Date.parse(order.created_at.replace(' ', 'T') + 'Z');
  const windowMs = SITE_CONFIG.postPurchaseUpsell.windowMinutes * 60 * 1000;
  if (Number.isFinite(createdMs) && Date.now() - createdMs > windowMs) {
    return c.json(
      { success: false, message: 'অফারটির ১৫ মিনিট সময় শেষ হয়ে গেছে' },
      400
    );
  }

  const upsellPrice = SITE_CONFIG.postPurchaseUpsell.price;
  const newSubtotal = order.subtotal + upsellPrice;
  // Adding a 2nd+ item also qualifies for free delivery!
  const newDeliveryFee = 0;
  const newTotal = newSubtotal + newDeliveryFee;

  await db.batch([
    db
      .prepare(
        `INSERT INTO order_items (order_id, product_id, size, qty, unit_price, line_total, is_upsell)
         VALUES (?, ?, ?, 1, ?, ?, 1)`
      )
      .bind(order.id, parsed.data.productId, parsed.data.size, upsellPrice, upsellPrice),
    db
      .prepare(
        `UPDATE orders SET subtotal = ?, delivery_fee = ?, total = ?, updated_at = datetime('now')
         WHERE id = ?`
      )
      .bind(newSubtotal, newDeliveryFee, newTotal, order.id),
  ]);

  return c.json({
    success: true,
    message: 'পোলোটি আপনার অর্ডারে যুক্ত হয়েছে!',
    orderNo,
    subtotal: newSubtotal,
    deliveryFee: newDeliveryFee,
    total: newTotal,
  });
});

// 5. Public Order Lookup (Safe: no full address or PII returned)
publicRoutes.get('/orders/track', async (c) => {
  const orderNo = (c.req.query('order') || '').trim();
  const rawPhone = (c.req.query('phone') || '').trim();
  const phone = normalizeBdPhone(rawPhone);

  if (!orderNo || !isValidBdPhone(phone)) {
    return c.json(
      { success: false, message: 'সঠিক অর্ডার নম্বর ও মোবাইল নাম্বার দিন' },
      400
    );
  }

  const db = c.env.DB;
  const order = await db
    .prepare(
      `SELECT id, order_no, area, subtotal, delivery_fee, discount, total, status,
              courier, tracking_code, created_at
       FROM orders WHERE order_no = ? AND phone = ?`
    )
    .bind(orderNo, phone)
    .first<{
      id: number;
      order_no: string;
      area: string;
      subtotal: number;
      delivery_fee: number;
      discount: number;
      total: number;
      status: string;
      courier: string | null;
      tracking_code: string | null;
      created_at: string;
    }>();

  if (!order) {
    return c.json(
      { success: false, message: 'এই তথ্য দিয়ে কোনো অর্ডার পাওয়া যায়নি' },
      404
    );
  }

  const { results: items } = await db
    .prepare('SELECT product_id, size, qty, unit_price, line_total FROM order_items WHERE order_id = ?')
    .bind(order.id)
    .all<{
      product_id: string;
      size: string;
      qty: number;
      unit_price: number;
      line_total: number;
    }>();

  return c.json({
    success: true,
    order: {
      orderNo: order.order_no,
      area: order.area,
      subtotal: order.subtotal,
      deliveryFee: order.delivery_fee,
      discount: order.discount,
      total: order.total,
      status: order.status,
      courier: order.courier,
      trackingCode: order.tracking_code,
      createdAt: order.created_at,
      items: items.map((it) => ({
        ...it,
        nameBn: getProductById(it.product_id)?.nameBn ?? it.product_id,
      })),
    },
  });
});

// 6. Corporate / Bulk Inquiries
publicRoutes.post('/bulk-inquiries', async (c) => {
  let raw: unknown;
  try {
    raw = await c.req.json();
  } catch {
    return c.json({ success: false, message: 'Invalid JSON' }, 400);
  }

  const parsed = bulkInquirySchema.safeParse(raw);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const [k, msgs] of Object.entries(parsed.error.flatten().fieldErrors)) {
      if (msgs && msgs.length > 0) fieldErrors[k] = msgs[0];
    }
    return c.json({ success: false, errors: fieldErrors }, 400);
  }

  const d = parsed.data;
  await c.env.DB.prepare(
    `INSERT INTO bulk_inquiries (company, contact_name, phone, qty_range, colors, message)
     VALUES (?, ?, ?, ?, ?, ?)`
  )
    .bind(d.company, d.contactName, d.phone, d.qtyRange, d.colors, d.message)
    .run();

  return c.json({
    success: true,
    message: 'আপনার কর্পোরেট ইনকোয়ারি গ্রহণ করা হয়েছে! আমাদের টিম শীঘ্রই যোগাযোগ করবে।',
  }, 201);
});

