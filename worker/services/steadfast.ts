import type { Env } from '../types';

export interface SteadfastOrderParams {
  invoice: string;
  recipientName: string;
  recipientPhone: string;
  recipientAddress: string;
  codAmount: number;
  note?: string;
}

export interface SteadfastResult {
  ok: boolean;
  consignmentId?: string;
  trackingCode?: string;
  error?: string;
}

export async function pushOrderToSteadfast(
  env: Env,
  params: SteadfastOrderParams
): Promise<SteadfastResult> {
  if (!env.STEADFAST_API_KEY || !env.STEADFAST_SECRET) {
    return { ok: false, error: 'Steadfast API credentials not configured' };
  }

  try {
    const res = await fetch('https://portal.steadfast.com.bd/api/v1/create_order', {
      method: 'POST',
      headers: {
        'Api-Key': env.STEADFAST_API_KEY,
        'Secret-Key': env.STEADFAST_SECRET,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        invoice: params.invoice,
        recipient_name: params.recipientName,
        recipient_phone: params.recipientPhone,
        recipient_address: params.recipientAddress,
        cod_amount: params.codAmount,
        note: params.note || 'ডেলিভারি ম্যানের সামনে চেক করে নেওয়ার অনুমতি আছে',
      }),
    });

    const data = (await res.json()) as {
      status?: number;
      message?: string;
      consignment?: { consignment_id?: string | number; tracking_code?: string };
    };

    if (res.ok && data.status === 200 && data.consignment) {
      return {
        ok: true,
        consignmentId: String(data.consignment.consignment_id ?? ''),
        trackingCode: String(data.consignment.tracking_code ?? ''),
      };
    }

    return { ok: false, error: data.message || `Steadfast error (${res.status})` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

