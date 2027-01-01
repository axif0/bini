import type { Env } from '../types';

export async function sendTelegramOrderAlert(
  env: Env,
  order: {
    orderNo: string;
    name: string;
    phone: string;
    address: string;
    area: string;
    total: number;
    itemsSummary: string;
    hasBump: boolean;
  }
): Promise<void> {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return;

  const areaLabel = order.area === 'inside_dhaka' ? 'ঢাকার ভিতরে' : 'ঢাকার বাইরে';
  const adminUrl = `${env.SITE_ORIGIN || 'https://binipolo.com'}/admin`;

  const text = [
    `🛍️ <b>নতুন অর্ডার! #${escapeHtml(order.orderNo)}</b>`,
    `👤 ${escapeHtml(order.name)}`,
    `📞 ${escapeHtml(order.phone)}`,
    `📍 ${escapeHtml(order.address)} (${areaLabel})`,
    `👕 ${escapeHtml(order.itemsSummary)}${order.hasBump ? ' + অর্ডার বাম্প' : ''}`,
    `💰 মোট: <b>৳${order.total}</b> (COD)`,
    `🔗 <a href="${adminUrl}">অ্যাডমিন প্যানেল দেখুন</a>`,
  ].join('\n');

  try {
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: env.TELEGRAM_CHAT_ID,
        text,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      }),
    });
  } catch {
    // Non-blocking alert
  }
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

