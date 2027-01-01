import { Hono } from 'hono';
import type { Env } from '../types';

export const webhookRoutes = new Hono<{ Bindings: Env }>();

const STEADFAST_STATUS_MAP: Record<string, string> = {
  delivered: 'DELIVERED',
  partial_delivered: 'DELIVERED',
  cancelled: 'RETURNED',
  in_review: 'SHIPPED',
  pending: 'SHIPPED',
};

webhookRoutes.post('/steadfast', async (c) => {
  const secret = c.env.STEADFAST_WEBHOOK_SECRET;
  const authHeader =
    c.req.header('x-webhook-secret') ||
    (c.req.header('authorization') || '').replace(/^Bearer\s+/i, '');

  if (secret && authHeader !== secret) {
    return c.json({ success: false, message: 'Forbidden' }, 403);
  }

  let body: { invoice?: string; consignment_id?: string | number; status?: string };
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, message: 'Invalid JSON' }, 400);
  }

  const invoice = body.invoice || '';
  const mappedStatus = STEADFAST_STATUS_MAP[(body.status || '').toLowerCase()];
  if (!invoice || !mappedStatus) {
    return c.json({ success: true, ignored: true });
  }

  const db = c.env.DB;
  const order = await db
    .prepare('SELECT id, status, phone FROM orders WHERE order_no = ?')
    .bind(invoice)
    .first<{ id: number; status: string; phone: string }>();

  if (!order || order.status === mappedStatus) {
    return c.json({ success: true });
  }

  await db.batch([
    db
      .prepare("UPDATE orders SET status = ?, updated_at = datetime('now') WHERE id = ?")
      .bind(mappedStatus, order.id),
    db
      .prepare(
        `INSERT INTO order_status_history (order_id, from_status, to_status, changed_by)
         VALUES (?, ?, ?, 'webhook:steadfast')`
      )
      .bind(order.id, order.status, mappedStatus),
  ]);

  if (mappedStatus === 'DELIVERED') {
    await db
      .prepare('UPDATE customers SET delivered_orders = delivered_orders + 1 WHERE phone = ?')
      .bind(order.phone)
      .run();
  } else if (mappedStatus === 'RETURNED') {
    await db
      .prepare('UPDATE customers SET returned_orders = returned_orders + 1 WHERE phone = ?')
      .bind(order.phone)
      .run();
  }

  return c.json({ success: true });
});

