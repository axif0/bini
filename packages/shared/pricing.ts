import { PRODUCTS, SITE_CONFIG, type ProductConfig } from './site.config';
import type { OrderLineInput } from './schemas';

const EN_TO_BN: Record<string, string> = {
  '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪',
  '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯',
};

export function toBnDigits(value: number | string): string {
  return String(value).replace(/\d/g, (d) => EN_TO_BN[d] ?? d);
}

export function formatBdt(amount: number): string {
  const formatted = Math.round(amount).toLocaleString('en-IN');
  return `৳${toBnDigits(formatted)}`;
}

export function getProductById(id: string): ProductConfig | undefined {
  return PRODUCTS.find((p) => p.id === id);
}

export interface PricedLine {
  productId: string;
  nameBn: string;
  size: string;
  qty: number;
  unitRegularPrice: number;
  unitOfferPrice: number;
  lineTotal: number;
  isBump: boolean;
}

export interface OrderPricingResult {
  pricedLines: PricedLine[];
  mainQty: number;
  totalQty: number;
  regularSubtotal: number;
  rawOfferSubtotal: number;
  subtotal: number; // after combo + bump
  comboSavings: number;
  totalSavings: number; // regularSubtotal - subtotal
  appliedBulkLabel: string | null;
  deliveryFee: number;
  isFreeDelivery: boolean;
  total: number;
}

export interface CatalogPriceItem {
  id: string;
  nameBn: string;
  regularPrice: number;
  offerPrice: number;
}

export function calculateOrderPricing(params: {
  lines: OrderLineInput[];
  area: 'inside_dhaka' | 'outside_dhaka';
  orderBump?: boolean;
  bumpLine?: OrderLineInput;
  paymentMethod?: 'cod' | 'bkash';
  catalogMap?: Record<string, CatalogPriceItem>;
}): OrderPricingResult {
  const pricedLines: PricedLine[] = [];
  let mainQty = 0;
  let regularSubtotal = 0;
  let rawOfferSubtotal = 0;

  for (const line of params.lines) {
    const product = params.catalogMap?.[line.productId] ?? getProductById(line.productId);
    if (!product) {
      throw new Error(`Unknown product: ${line.productId}`);
    }
    const lineOffer = product.offerPrice * line.qty;
    const lineRegular = product.regularPrice * line.qty;
    mainQty += line.qty;
    regularSubtotal += lineRegular;
    rawOfferSubtotal += lineOffer;

    pricedLines.push({
      productId: product.id,
      nameBn: product.nameBn,
      size: line.size,
      qty: line.qty,
      unitRegularPrice: product.regularPrice,
      unitOfferPrice: product.offerPrice,
      lineTotal: lineOffer,
      isBump: false,
    });
  }

  // Check bulk tier first (ordered highest minQty -> lowest), then combo override
  const matchedBulk = SITE_CONFIG.bulkTiers.find((t) => mainQty >= t.minQty) ?? null;
  let mainSubtotal = rawOfferSubtotal;
  let appliedBulkLabel: string | null = null;

  if (matchedBulk) {
    const bulkSubtotal = pricedLines.reduce((sum, pl) => {
      const unit = Math.min(matchedBulk.unitPrice, pl.unitOfferPrice);
      pl.unitOfferPrice = unit;
      pl.lineTotal = unit * pl.qty;
      return sum + pl.lineTotal;
    }, 0);
    mainSubtotal = Math.min(bulkSubtotal, rawOfferSubtotal);
    appliedBulkLabel = matchedBulk.labelBn;
  } else {
    const comboOverride = SITE_CONFIG.comboPrices[mainQty];
    if (comboOverride !== undefined) {
      mainSubtotal = Math.min(comboOverride, rawOfferSubtotal);
    }
  }
  const comboSavings = Math.max(0, rawOfferSubtotal - mainSubtotal);

  let bumpTotal = 0;
  let bumpQty = 0;
  if (params.orderBump && SITE_CONFIG.orderBump.enabled) {
    const fallbackProduct =
      params.lines[0]?.productId === 'bini-polo-olive-brown' ? 'bini-polo-off-white' : 'bini-polo-olive-brown';
    const bumpProductId = params.bumpLine?.productId ?? fallbackProduct;
    const bumpSize = params.bumpLine?.size ?? params.lines[0]?.size ?? 'L';
    const bumpProduct = getProductById(bumpProductId) ?? PRODUCTS[0];

    bumpQty = 1;
    bumpTotal = SITE_CONFIG.orderBump.price;
    regularSubtotal += bumpProduct.regularPrice;

    pricedLines.push({
      productId: bumpProduct.id,
      nameBn: `${bumpProduct.nameBn} (অর্ডার বাম্প)`,
      size: bumpSize,
      qty: 1,
      unitRegularPrice: bumpProduct.regularPrice,
      unitOfferPrice: bumpTotal,
      lineTotal: bumpTotal,
      isBump: true,
    });
  }

  const totalQty = mainQty + bumpQty;
  const subtotal = mainSubtotal + bumpTotal;
  const isFreeDelivery = totalQty >= SITE_CONFIG.freeDeliveryMinQty || params.paymentMethod === 'bkash';
  const deliveryFee = isFreeDelivery ? 0 : SITE_CONFIG.deliveryFees[params.area];
  const total = subtotal + deliveryFee;
  const totalSavings = Math.max(0, regularSubtotal - subtotal);

  return {
    pricedLines,
    mainQty,
    totalQty,
    regularSubtotal,
    rawOfferSubtotal,
    subtotal,
    comboSavings,
    totalSavings,
    appliedBulkLabel,
    deliveryFee,
    isFreeDelivery,
    total,
  };
}

