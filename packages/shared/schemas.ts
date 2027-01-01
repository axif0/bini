import { z } from 'zod';
import { PRODUCTS, SIZES } from './site.config';

const BN_TO_EN: Record<string, string> = {
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
  '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
};

export function toEnDigits(input: string): string {
  return input.replace(/[০-৯]/g, (d) => BN_TO_EN[d] ?? d);
}

export function normalizeBdPhone(raw: string): string {
  let cleaned = toEnDigits(raw).replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('+880')) {
    cleaned = '0' + cleaned.slice(4);
  } else if (cleaned.startsWith('880')) {
    cleaned = '0' + cleaned.slice(3);
  }
  return cleaned;
}

const JUNK_PHONE_PATTERNS = [
  /^0{11}$/,
  /^1{11}$/,
  /(\d)\1{6,}/,
  /^01234567890$/,
  /^01000000000$/,
];

export function isValidBdPhone(normalized: string): boolean {
  if (!/^01[3-9]\d{8}$/.test(normalized)) return false;
  if (JUNK_PHONE_PATTERNS.some((rx) => rx.test(normalized))) return false;
  return true;
}

export const phoneSchema = z
  .string()
  .trim()
  .transform(normalizeBdPhone)
  .refine(isValidBdPhone, {
    message: 'সঠিক বাংলাদেশি মোবাইল নাম্বার দিন (যেমন: 017XXXXXXXX)',
  });

export const orderLineSchema = z.object({
  productId: z.string().trim().min(1, 'সঠিক প্রোডাক্ট সিলেক্ট করুন').max(80),
  size: z.enum(SIZES, {
    errorMap: () => ({ message: 'সঠিক সাইজ সিলেক্ট করুন' }),
  }),
  qty: z.number().int().min(1, 'পরিমাণ কমপক্ষে ১ হতে হবে').max(10000, 'একসাথে সর্বোচ্চ ১০,০০০টি'),
});

export const trackingSchema = z
  .object({
    fbp: z.string().max(200).optional(),
    fbc: z.string().max(200).optional(),
    fbclid: z.string().max(255).optional(),
    utm_source: z.string().max(120).optional(),
    utm_medium: z.string().max(120).optional(),
    utm_campaign: z.string().max(120).optional(),
    landing_url: z.string().max(1024).optional(),
    landing_slug: z.string().max(160).optional(),
  })
  .optional();

export const createOrderSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'আপনার পূর্ণ নাম লিখুন (কমপক্ষে ২ অক্ষর)')
      .max(50, 'নাম সর্বোচ্চ ৫০ অক্ষরের মধ্যে লিখুন'),
    phone: phoneSchema,
    address: z
      .string()
      .trim()
      .min(10, 'ডেলিভারির জন্য সম্পূর্ণ ঠিকানা লিখুন (বাসা/রোড, এলাকা, থানা, জেলা)')
      .max(400, 'ঠিকানা সর্বোচ্চ ৪০০ অক্ষরের মধ্যে লিখুন'),
    area: z.enum(['inside_dhaka', 'outside_dhaka'], {
      errorMap: () => ({ message: 'ডেলিভারি এরিয়া সিলেক্ট করুন' }),
    }),
    paymentMethod: z.enum(['cod', 'bkash']).optional().default('cod'),
    bkashNumber: z.string().trim().max(20).optional().default(''),
    bkashTrxId: z.string().trim().max(40).optional().default(''),
    note: z.string().trim().max(300).optional().default(''),
    lines: z.array(orderLineSchema).min(1, 'কমপক্ষে ১টি পোলো সিলেক্ট করুন').max(10),
    orderBump: z.boolean().optional().default(false),
    bumpLine: orderLineSchema.optional(),
    website: z.string().optional().default(''), // honeypot
    clientTotal: z.number().optional(),
    tracking: trackingSchema,
  })
  .superRefine((data, ctx) => {
    if (data.paymentMethod === 'bkash') {
      const normalized = normalizeBdPhone(data.bkashNumber || '');
      if (!isValidBdPhone(normalized)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['bkashNumber'],
          message: 'যে নম্বর থেকে বিকাশ করেছেন সেই ১১ ডিজিটের নম্বর দিন',
        });
      }
      const trx = (data.bkashTrxId || '').trim();
      if (trx.length < 6) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['bkashTrxId'],
          message: 'বিকাশ Transaction ID (TrxID) লিখুন (কমপক্ষে ৬ অক্ষর)',
        });
      }
    }
  });

export const leadSchema = z.object({
  name: z.string().trim().max(50).optional().default(''),
  phone: phoneSchema,
  address: z.string().trim().max(400).optional().default(''),
  area: z.enum(['inside_dhaka', 'outside_dhaka']).optional().default('inside_dhaka'),
  lines: z.array(orderLineSchema).max(10).optional().default([]),
  utm: trackingSchema,
});

export const upsellSchema = z.object({
  productId: z.string().trim().min(1).max(80),
  size: z.enum(SIZES),
});

export const bulkInquirySchema = z.object({
  company: z.string().trim().min(2, 'কোম্পানি বা প্রতিষ্ঠানের নাম লিখুন').max(100),
  contactName: z.string().trim().min(2, 'আপনার নাম লিখুন').max(60),
  phone: phoneSchema,
  qtyRange: z.enum(['30-200', '200-500', '500-1000', '1000+']),
  colors: z.string().trim().max(150).optional().default(''),
  message: z.string().trim().max(500).optional().default(''),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type OrderLineInput = z.infer<typeof orderLineSchema>;
export type LeadInput = z.infer<typeof leadSchema>;
export type BulkInquiryInput = z.infer<typeof bulkInquirySchema>;
