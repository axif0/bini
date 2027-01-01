#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const target = process.argv.includes('--remote') ? '--remote' : '--local';

const categoriesSql = `
INSERT INTO categories (id, name_bn, slug, parent_id, sort_order, is_active) VALUES
  (1, 'পোলো শার্ট', 'polo-shirts', NULL, 1, 1),
  (2, 'টি-শার্ট', 't-shirts', NULL, 2, 1),
  (3, 'প্রিমিয়াম টিপিং পোলো', 'tipping-polo', 1, 1, 1),
  (4, 'সলিড পোলো', 'solid-polo', 1, 2, 1)
ON CONFLICT(slug) DO UPDATE SET name_bn = excluded.name_bn;
`;

const products = [
  { id: 'bini-polo-olive-brown', slug: 'bini-polo-olive-brown', style_no: 'Bini Polo', name_bn: 'বিনি পোলো — Olive Brown', color: 'Olive Brown', fabric: '100% Cotton Pique, 200 GSM', regular_price: 550, offer_price: 350, category_id: 1, subcategory_id: 3, short_desc: '১০০% কটন পিকে, ২০০ GSM, Olive Brown, সাইজ S/M/L/XL।', description: 'Bini Polo Olive Brown: 100% cotton pique, 200 GSM. Sizes S, M, L, XL. Price 350 BDT, 2 pcs 660 BDT free delivery, COD and bKash, 7-day exchange.', sort_order: 1, is_featured: 1, stock_qty: 350 },
  { id: 'bini-polo-off-white', slug: 'bini-polo-off-white', style_no: 'Bini Polo', name_bn: 'বিনি পোলো — Off White', color: 'Off White', fabric: '100% Cotton Pique, 200 GSM', regular_price: 550, offer_price: 350, category_id: 1, subcategory_id: 3, short_desc: '১০০% কটন পিকে, ২০০ GSM, Off White, সাইজ S/M/L/XL।', description: 'Bini Polo Off White: 100% cotton pique, 200 GSM. Sizes S, M, L, XL. Price 350 BDT, 2 pcs 660 BDT free delivery, COD and bKash, 7-day exchange.', sort_order: 2, is_featured: 1, stock_qty: 300 },
  { id: 'bini-polo-charcoal', slug: 'bini-polo-charcoal', style_no: 'Bini Polo', name_bn: 'বিনি পোলো — Charcoal', color: 'Charcoal', fabric: '100% Cotton Pique, 200 GSM', regular_price: 550, offer_price: 350, category_id: 1, subcategory_id: 3, short_desc: '১০০% কটন পিকে, ২০০ GSM, Charcoal, সাইজ S/M/L/XL।', description: 'Bini Polo Charcoal: 100% cotton pique, 200 GSM. Sizes S, M, L, XL. Price 350 BDT, 2 pcs 660 BDT free delivery, COD and bKash, 7-day exchange.', sort_order: 3, is_featured: 1, stock_qty: 270 },
  { id: 'bini-polo-white-melange', slug: 'bini-polo-white-melange', style_no: 'Bini Polo', name_bn: 'বিনি পোলো — White Melange', color: 'White Melange', fabric: '100% Cotton Pique, 200 GSM', regular_price: 550, offer_price: 350, category_id: 1, subcategory_id: 3, short_desc: '১০০% কটন পিকে, ২০০ GSM, White Melange, সাইজ S/M/L/XL।', description: 'Bini Polo White Melange: 100% cotton pique, 200 GSM. Sizes S, M, L, XL. Price 350 BDT, 2 pcs 660 BDT free delivery, COD and bKash, 7-day exchange.', sort_order: 4, is_featured: 1, stock_qty: 600 }
];

const sizesJson = JSON.stringify(['S', 'M', 'L', 'XL']);
const esc = (s) => s.replace(/'/g, "''");

const productsSql = products
  .map((p) => {
    const imgs = JSON.stringify({
      front: `/img/${p.id}/front-800.webp?v=20270101b`,
      logo: `/img/${p.id}/logo-800.webp?v=20270101b`,
      collar: `/img/${p.id}/collar-800.webp?v=20270101b`,
      fabric: `/img/${p.id}/fabric-800.webp?v=20270101b`,
      back: `/img/${p.id}/back-800.webp?v=20270101b`,
      cuff: `/img/${p.id}/cuff-800.webp?v=20270101b`,
    });
    return `INSERT INTO products (
      id, slug, style_no, name_bn, color, fabric, regular_price, offer_price,
      sizes, images, category_id, subcategory_id, short_desc, description,
      stock_qty, is_featured, is_active, sort_order
    ) VALUES (
      '${esc(p.id)}', '${esc(p.slug)}', '${esc(p.style_no)}', '${esc(p.name_bn)}',
      '${esc(p.color)}', '${esc(p.fabric)}', ${p.regular_price}, ${p.offer_price},
      '${esc(sizesJson)}', '${esc(imgs)}', ${p.category_id}, ${p.subcategory_id},
      '${esc(p.short_desc)}', '${esc(p.description)}', ${p.stock_qty}, ${p.is_featured}, 1, ${p.sort_order}
    )
    ON CONFLICT(id) DO UPDATE SET
      slug = excluded.slug,
      name_bn = excluded.name_bn,
      regular_price = excluded.regular_price,
      offer_price = excluded.offer_price,
      images = excluded.images,
      category_id = excluded.category_id,
      subcategory_id = excluded.subcategory_id,
      short_desc = excluded.short_desc,
      description = excluded.description,
      is_featured = excluded.is_featured,
      is_active = 1;`;
  })
  .join('\n');

const deactivateSql = `UPDATE products SET is_active = 0 WHERE id IN ('ps-006-black','ps-006-navy','ps-001-grey');`;
const tmpSql = path.join(process.cwd(), '.tmp_seed.sql');
fs.writeFileSync(tmpSql, categoriesSql + '\n' + productsSql + '\n' + deactivateSql, 'utf8');
try {
  execSync(`npx wrangler d1 execute bini-polo-db ${target} --yes --file="${tmpSql}"`, { stdio: 'inherit' });
} finally {
  fs.unlinkSync(tmpSql);
}
