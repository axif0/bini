import type { Env } from '../types';

// High-alert email on every new order. Uses Cloudflare send_email binding
// (wrangler.toml [[send_email]] SEND_EMAIL, destination hello@biniclothing.store
// which forwards via Email Routing to Asif's Gmail).
// Non-blocking: failure never breaks checkout.
export async function sendEmailOrderAlert(
  env: Env,
  order: {
    orderNo: string;
    name: string;
    phone: string;
    address: string;
    area: string;
    total: number;
    itemsSummary: string;
    paymentMethod: string;
    hasBump: boolean;
  }
): Promise<void> {
  if (!env.SEND_EMAIL) return;
  const to = env.ORDER_ALERT_EMAIL || 'hello@biniclothing.store';
  const areaLabel = order.area === 'inside_dhaka' ? 'Dhakar vitore' : 'Dhakar baire';
  const adminUrl = `${env.SITE_ORIGIN || 'https://biniclothing.store'}/admin`;
  const text = [
    `🚨 HIGH ALERT — Notun order! #${order.orderNo}`,
    ``,
    `Naam: ${order.name}`,
    `Phone: ${order.phone}`,
    `Thikana: ${order.address} (${areaLabel})`,
    `Product: ${order.itemsSummary}${order.hasBump ? ' + order bump' : ''}`,
    `Payment: ${order.paymentMethod.toUpperCase()}`,
    `Mot: ৳${order.total}`,
    ``,
    `Admin: ${adminUrl}`,
    `Customer-ke call kore confirm koro.`,
  ].join('\n');
  try {
    await env.SEND_EMAIL.send({
      from: { name: 'Bini Polo Orders', email: 'orders@biniclothing.store' },
      to,
      subject: `🚨 Notun Order #${order.orderNo} — ৳${order.total} — ${order.phone}`,
      text,
      headers: { 'X-Priority': '1', Importance: 'high' },
    });
  } catch {
    // Non-blocking alert; order already saved in D1.
  }
}
