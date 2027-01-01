import { describe, it, expect } from 'vitest';
import {
  normalizeBdPhone,
  isValidBdPhone,
  phoneSchema,
  calculateOrderPricing,
  toBnDigits,
  formatBdt,
} from '../../packages/shared/index';

describe('Phone normalization & validation', () => {
  it('normalizes +880, 880, spaces, dashes, and Bengali digits', () => {
    expect(phoneSchema.parse('+8801712345678')).toBe('01712345678');
    expect(phoneSchema.parse('880 1712-345678')).toBe('01712345678');
    expect(phoneSchema.parse('০১৭১২৩৪৫৬৭৮')).toBe('01712345678');
    expect(phoneSchema.parse('01812-345 678')).toBe('01812345678');
  });

  it('rejects junk, repeating, and invalid operator prefixes', () => {
    for (const bad of ['01111111111', '01234567890', '12345', '00000000000', '01777777777']) {
      const normalized = normalizeBdPhone(bad);
      expect(isValidBdPhone(normalized)).toBe(false);
    }
  });
});

describe('Pricing engine', () => {
  it('calculates 1 pc inside Dhaka with ৳60 delivery', () => {
    const res = calculateOrderPricing({
      lines: [{ productId: 'bini-polo-olive-brown', size: 'L', qty: 1 }],
      area: 'inside_dhaka',
    });
    expect(res.subtotal).toBe(350);
    expect(res.deliveryFee).toBe(60);
    expect(res.isFreeDelivery).toBe(false);
    expect(res.total).toBe(410);
  });

  it('calculates 1 pc outside Dhaka with ৳120 delivery', () => {
    const res = calculateOrderPricing({
      lines: [{ productId: 'bini-polo-white-melange', size: 'M', qty: 1 }],
      area: 'outside_dhaka',
    });
    expect(res.subtotal).toBe(350);
    expect(res.deliveryFee).toBe(120);
    expect(res.total).toBe(470);
  });

  it('applies 2-pc combo price ৳660 and free delivery', () => {
    const res = calculateOrderPricing({
      lines: [
        { productId: 'bini-polo-olive-brown', size: 'L', qty: 1 },
        { productId: 'bini-polo-off-white', size: 'XL', qty: 1 },
      ],
      area: 'outside_dhaka',
    });
    expect(res.subtotal).toBe(660);
    expect(res.deliveryFee).toBe(0);
    expect(res.isFreeDelivery).toBe(true);
    expect(res.total).toBe(660);
    expect(res.comboSavings).toBe(40);
  });

  it('applies 3-pc combo price ৳950 and free delivery', () => {
    const res = calculateOrderPricing({
      lines: [
        { productId: 'bini-polo-olive-brown', size: 'L', qty: 1 },
        { productId: 'bini-polo-off-white', size: 'L', qty: 1 },
        { productId: 'bini-polo-white-melange', size: 'M', qty: 1 },
      ],
      area: 'outside_dhaka',
    });
    expect(res.subtotal).toBe(950);
    expect(res.deliveryFee).toBe(0);
    expect(res.total).toBe(950);
  });

  it('adds order bump at ৳260 and grants free delivery for 1+bump', () => {
    const res = calculateOrderPricing({
      lines: [{ productId: 'bini-polo-olive-brown', size: 'M', qty: 1 }],
      area: 'outside_dhaka',
      orderBump: true,
    });
    expect(res.totalQty).toBe(2);
    expect(res.subtotal).toBe(350 + 260);
    expect(res.deliveryFee).toBe(0);
    expect(res.total).toBe(610);
  });

  it('applies bulk tiered pricing for 10, 50, and 500 pcs with free delivery', () => {
    const bulk10 = calculateOrderPricing({
      lines: [{ productId: 'bini-polo-olive-brown', size: 'L', qty: 10 }],
      area: 'outside_dhaka',
    });
    expect(bulk10.subtotal).toBe(10 * 290);
    expect(bulk10.deliveryFee).toBe(0);

    const bulk50 = calculateOrderPricing({
      lines: [{ productId: 'bini-polo-off-white', size: 'M', qty: 50 }],
      area: 'outside_dhaka',
    });
    expect(bulk50.subtotal).toBe(50 * 250);
    expect(bulk50.deliveryFee).toBe(0);

    const bulk500 = calculateOrderPricing({
      lines: [
        { productId: 'bini-polo-olive-brown', size: 'L', qty: 250 },
        { productId: 'bini-polo-off-white', size: 'XL', qty: 250 },
      ],
      area: 'outside_dhaka',
    });
    expect(bulk500.subtotal).toBe(500 * 220);
    expect(bulk500.deliveryFee).toBe(0);
    expect(bulk500.appliedBulkLabel).toContain('৩০০+');
  });

  it('formats Bengali digits cleanly', () => {
    expect(toBnDigits(1650)).toBe('১৬৫০');
    expect(formatBdt(1650)).toBe('৳১,৬৫০');
  });
});

