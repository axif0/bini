import type { Env } from '../types';
import { sha256Hex } from './security';

export interface MetaPurchasePayload {
  eventId: string;
  phone: string; // normalized 01XXXXXXXXX
  total: number;
  orderNo: string;
  productIds: string[];
  fbp?: string;
  fbc?: string;
  clientIp?: string;
  userAgent?: string;
  sourceUrl?: string;
}

export async function sendMetaCapiPurchase(
  env: Env,
  data: MetaPurchasePayload
): Promise<void> {
  if (!env.META_PIXEL_ID || !env.META_CAPI_TOKEN) return;

  // Format phone as E.164 without + -> 8801XXXXXXXXX
  const e164Phone = data.phone.startsWith('0') ? `88${data.phone}` : data.phone;
  const hashedPhone = await sha256Hex(e164Phone.trim().toLowerCase());

  const userData: Record<string, unknown> = {
    ph: [hashedPhone],
    country: [await sha256Hex('bd')],
  };
  if (data.fbp) userData.fbp = data.fbp;
  if (data.fbc) userData.fbc = data.fbc;
  if (data.clientIp) userData.client_ip_address = data.clientIp;
  if (data.userAgent) userData.client_user_agent = data.userAgent;

  const body: Record<string, unknown> = {
    data: [
      {
        event_name: 'Purchase',
        event_time: Math.floor(Date.now() / 1000),
        event_id: data.eventId,
        action_source: 'website',
        event_source_url: data.sourceUrl || env.SITE_ORIGIN || 'https://binipolo.com',
        user_data: userData,
        custom_data: {
          currency: 'BDT',
          value: data.total,
          order_id: data.orderNo,
          content_ids: data.productIds,
          content_type: 'product',
        },
      },
    ],
  };

  if (env.META_TEST_EVENT_CODE) {
    body.test_event_code = env.META_TEST_EVENT_CODE;
  }

  try {
    await fetch(
      `https://graph.facebook.com/v20.0/${encodeURIComponent(env.META_PIXEL_ID)}/events?access_token=${encodeURIComponent(env.META_CAPI_TOKEN)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }
    );
  } catch {
    // Non-blocking telemetry
  }
}

