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
  {
    id: 'ps-006-black',
    slug: 'bini-polo-black-white-tipping',
    style_no: 'PS-006',
    name_bn: 'বিনি পোলো — ব্ল্যাক (হোয়াইট টিপিং)',
    color: 'Black',
    fabric: '100% Cotton Pique (200-220 GSM)',
    regular_price: 1250,
    offer_price: 890,
    category_id: 1,
    subcategory_id: 3,
    short_desc: '১০০% কটন পিকে, ২০০–২২০ GSM, ডাবল হোয়াইট টিপিং কলার ও কাফ।',
    description: 'বিনি পোলো PS-006 ব্ল্যাক সংস্করণটি তৈরি হয়েছে ১০০% খাঁটি কটন পিকে (২০০–২২০ GSM) ফেব্রিক দিয়ে। কলার ও হাতার কাফে রয়েছে আকর্ষণীয় ডাবল হোয়াইট টিপিং। ৩-বাটন ক্লিন প্ল্যাকেট ও ১৬L অফ-হোয়াইট বাটন এটিকে অফিস, আড্ডা ও ক্যাজুয়াল সব পরিবেশের জন্য পারফেক্ট করে তোলে।',
    sort_order: 1,
    is_featured: 1,
  },
  {
    id: 'ps-006-navy',
    slug: 'bini-polo-navy-white-tipping',
    style_no: 'PS-006',
    name_bn: 'বিনি পোলো — নেভি (হোয়াইট টিপিং)',
    color: 'Navy',
    fabric: '100% Cotton Pique (200-220 GSM)',
    regular_price: 1250,
    offer_price: 890,
    category_id: 1,
    subcategory_id: 3,
    short_desc: '১০০% কটন পিকে, নেভি ব্লু বডি ও হোয়াইট ডাবল টিপিং।',
    description: 'প্রিমিয়াম নেভি ব্লু কালারে ১০০% কটন পিকে ফেব্রিক (২০০–২২০ GSM)। কালার-ফাস্ট ডাইং হওয়ায় বারবার ধোয়ার পরও রং নতুনের মতো উজ্জ্বল থাকে। ফ্ল্যাট-নিট রিব কলার ধোয়ার পরও বাঁকা হয় না।',
    sort_order: 2,
    is_featured: 1,
  },
  {
    id: 'ps-001-grey',
    slug: 'bini-polo-grey-mellange-red-navy-tipping',
    style_no: 'PS-001',
    name_bn: 'বিনি পোলো — গ্রে মেলাঞ্জ (রেড-নেভি টিপিং)',
    color: 'Grey Mellange',
    fabric: '60% Cotton / 40% Polyester CVC Pique (200-220 GSM)',
    regular_price: 1150,
    offer_price: 790,
    category_id: 1,
    subcategory_id: 3,
    short_desc: '৬০/৪০ CVC পিকে, গ্রে মেলাঞ্জ বডি ও রেড-নেভি টিপিং।',
    description: 'স্টাইলিশ গ্রে মেলাঞ্জ কালারের সাথে রেড ও নেভি ডাবল টিপিং কলার ও কাফ। ৬০% কটন ও ৪০% পলিয়েস্টার CVC পিকে ফেব্রিক হওয়ায় এটি কম ভাঁজ পড়ে এবং সারাদিন পরতে ভীষণ আরামদায়ক।',
    sort_order: 3,
    is_featured: 1,
  },
];

const sizesJson = JSON.stringify(['S', 'M', 'L', 'XL', 'XXL', '3XL']);
const esc = (s) => s.replace(/'/g, "''");

const productsSql = products
  .map((p) => {
    const imgs = JSON.stringify({
      front: `/img/${p.id}/front-800.webp`,
      back: `/img/${p.id}/back-800.webp`,
      collar: `/img/${p.id}/collar-800.webp`,
      cuff: `/img/${p.id}/cuff-800.webp`,
      fabric: `/img/${p.id}/fabric-800.webp`,
    });
    return `INSERT INTO products (
      id, slug, style_no, name_bn, color, fabric, regular_price, offer_price,
      sizes, images, category_id, subcategory_id, short_desc, description,
      stock_qty, is_featured, is_active, sort_order
    ) VALUES (
      '${esc(p.id)}', '${esc(p.slug)}', '${esc(p.style_no)}', '${esc(p.name_bn)}',
      '${esc(p.color)}', '${esc(p.fabric)}', ${p.regular_price}, ${p.offer_price},
      '${esc(sizesJson)}', '${esc(imgs)}', ${p.category_id}, ${p.subcategory_id},
      '${esc(p.short_desc)}', '${esc(p.description)}', 100, ${p.is_featured}, 1, ${p.sort_order}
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

const tmpSql = path.join(process.cwd(), '.tmp_seed.sql');
fs.writeFileSync(tmpSql, categoriesSql + '\n' + productsSql, 'utf8');
try {
  execSync(`npx wrangler d1 execute bini-polo-db ${target} --yes --file="${tmpSql}"`, { stdio: 'inherit' });
} finally {
  fs.unlinkSync(tmpSql);
}
