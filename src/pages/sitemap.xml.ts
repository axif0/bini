import type { APIRoute } from 'astro';
import { SITE_CONFIG } from '../../packages/shared/site.config';

export const GET: APIRoute = () => {
  const base = `https://${SITE_CONFIG.domain}`;
  const urls = ['/', '/shop', '/product', '/contact', '/track', '/privacy-policy', '/exchange-policy', '/return-policy', '/terms'];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${base}${u}</loc>
    <changefreq>${u === '/' || u === '/shop' ? 'daily' : 'monthly'}</changefreq>
    <priority>${u === '/' ? '1.0' : u === '/shop' || u === '/product' ? '0.9' : '0.5'}</priority>
  </url>`
  )
  .join('\n')}
</urlset>`;
  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};

