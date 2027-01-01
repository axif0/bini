export interface ProductConfig {
  id: 'bini-polo-olive-brown' | 'bini-polo-off-white' | 'bini-polo-charcoal' | 'bini-polo-white-melange';
  styleNo: string;
  nameBn: string;
  shortNameBn: string;
  colorNameBn: string;
  colorHex: string;
  fabricBn: string;
  collarCuffBn: string;
  buttonBn: string;
  tier: 'Premium' | 'Affordable-Premium';
  regularPrice: number;
  offerPrice: number;
  sizes: readonly ('S' | 'M' | 'L' | 'XL')[];
}

export const SIZES = ['S', 'M', 'L', 'XL'] as const;
export type PoloSize = (typeof SIZES)[number];

export const SIZE_CHART: readonly {
  size: PoloSize;
  chest: number;
  length: number;
  shoulder: number;
  sleeve: number;
}[] = [
  { size: 'S', chest: 19.0, length: 27.0, shoulder: 16.5, sleeve: 8.0 },
  { size: 'M', chest: 20.0, length: 28.0, shoulder: 17.5, sleeve: 8.5 },
  { size: 'L', chest: 21.0, length: 29.0, shoulder: 18.5, sleeve: 9.0 },
  { size: 'XL', chest: 22.0, length: 30.0, shoulder: 19.5, sleeve: 9.0 },
];

const FABRIC_BN = '১০০% কটন পিকে, ২০০ GSM';
export const PRODUCTS: readonly ProductConfig[] = [
  { id: 'bini-polo-olive-brown', styleNo: 'Bini Polo', nameBn: 'বিনি পোলো — Olive Brown', shortNameBn: 'Olive Brown', colorNameBn: 'Olive Brown', colorHex: '#6B5B3E', fabricBn: FABRIC_BN, collarCuffBn: 'কনট্রাস্ট টিপিং কলার ও কাফ', buttonBn: 'অফ-হোয়াইট / ক্রিম (16L)', tier: 'Premium', regularPrice: 550, offerPrice: 350, sizes: SIZES },
  { id: 'bini-polo-off-white', styleNo: 'Bini Polo', nameBn: 'বিনি পোলো — Off White', shortNameBn: 'Off White', colorNameBn: 'Off White', colorHex: '#F3EFE6', fabricBn: FABRIC_BN, collarCuffBn: 'কনট্রাস্ট টিপিং কলার ও কাফ', buttonBn: 'অফ-হোয়াইট / ক্রিম (16L)', tier: 'Premium', regularPrice: 550, offerPrice: 350, sizes: SIZES },
  { id: 'bini-polo-charcoal', styleNo: 'Bini Polo', nameBn: 'বিনি পোলো — Charcoal', shortNameBn: 'Charcoal', colorNameBn: 'Charcoal', colorHex: '#3A3F44', fabricBn: FABRIC_BN, collarCuffBn: 'কনট্রাস্ট টিপিং কলার ও কাফ', buttonBn: 'অফ-হোয়াইট / ক্রিম (16L)', tier: 'Premium', regularPrice: 550, offerPrice: 350, sizes: SIZES },
  { id: 'bini-polo-white-melange', styleNo: 'Bini Polo', nameBn: 'বিনি পোলো — White Melange', shortNameBn: 'White Melange', colorNameBn: 'White Melange', colorHex: '#D8D8D2', fabricBn: FABRIC_BN, collarCuffBn: 'কনট্রাস্ট টিপিং কলার ও কাফ', buttonBn: 'অফ-হোয়াইট / ক্রিম (16L)', tier: 'Premium', regularPrice: 550, offerPrice: 350, sizes: SIZES },
];

export const SITE_CONFIG = {
  brandName: 'Bini Polo',
  brandNameBn: 'বিনি পোলো',
  domain: 'biniclothing.store',
  hotline: '01715940556',
  hotlineDisplay: '01715-940556',
  bkashNumber: '01762049799',
  whatsappNumber: '8801715940556',
  facebookUrl: 'https://www.facebook.com/profile.php?id=61596467726100',
  addressBn: 'Mouchak, Chittagong Road',
  email: 'hello@biniclothing.store',

  // Real customer count (set to null to hide counter)
  verifiedCustomerCount: null as number | null,

  // Delivery & Combo Configuration
  deliveryFees: {
    inside_dhaka: 60,
    outside_dhaka: 120,
  },
  freeDeliveryMinQty: 2,

  // Total combo price overrides when total qty matches (customer can mix colors/sizes)
  comboPrices: {
    2: 660,
    3: 950,
  } as Record<number, number>,

  // Wholesale / Bulk tiered unit pricing (when total main qty >= minQty)
  // Editable anytime: customer gets the lowest matching tier unit price + free delivery
  bulkTiers: [
    { minQty: 300, unitPrice: 220, labelBn: '৩০০+ ফ্যাক্টরি রেট (৳২২০/পিস)' },
    { minQty: 50, unitPrice: 250, labelBn: '৫০+ বাল্ক রেট (৳২৫০/পিস)' },
    { minQty: 10, unitPrice: 290, labelBn: '১০+ মিনি হোলসেল (৳২৯০/পিস)' },
  ] as readonly { minQty: number; unitPrice: number; labelBn: string }[],

  // In-checkout Order Bump
  orderBump: {
    enabled: true,
    price: 260,
    regularPrice: 550,
    titleBn: 'হ্যাঁ! মাত্র ৳২৬০-তে আরেকটি পোলো যোগ করুন (যেকোনো কালার) — শুধু এই অর্ডারের সাথে',
  },

  // Post-purchase 15-minute upsell
  postPurchaseUpsell: {
    enabled: true,
    price: 260,
    windowMinutes: 15,
  },

  // Duplicate order guard window
  duplicateOrderGuardHours: 24,

  // Tracking IDs (set via env or config; empty string disables)
  tracking: {
    metaPixelId: '' as string, // e.g. '123456789012345'
    gtmId: '' as string, // e.g. 'GTM-XXXXXXX'
    ga4MeasurementId: '' as string, // e.g. 'G-XXXXXXXXXX'
    tiktokPixelId: '' as string,
  },
} as const;

