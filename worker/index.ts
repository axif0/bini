import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { Env } from './types';
import { publicRoutes } from './routes/public';
import { adminRoutes } from './routes/admin';
import { webhookRoutes } from './routes/webhooks';

const app = new Hono<{ Bindings: Env }>();

// Security headers on all responses
app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'DENY');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  c.header(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://connect.facebook.net https://www.googletagmanager.com https://analytics.tiktok.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https://www.facebook.com https://www.google-analytics.com https://i.ytimg.com https://vumbnail.com",
      "frame-src https://www.youtube-nocookie.com https://player.vimeo.com",
      "connect-src 'self' https://www.facebook.com https://connect.facebook.net https://www.google-analytics.com",
      "font-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join('; ')
  );
});

// Strict CORS on /api/* (allows configured SITE_ORIGIN, same-origin host including *.workers.dev, and localhost)
app.use('/api/*', async (c, next) => {
  const allowedOrigin = c.env.SITE_ORIGIN || 'https://binipolo.com';
  const reqOrigin = new URL(c.req.url).origin;
  const handler = cors({
    origin: (origin) => {
      if (!origin) return reqOrigin;
      if (origin === allowedOrigin || origin === reqOrigin) return origin;
      if (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')) {
        return origin;
      }
      return '';
    },
    credentials: true,
    allowMethods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    allowHeaders: ['Content-Type'],
  });
  return handler(c, next);
});

app.get('/api/health', (c) => c.json({ ok: true, service: 'bini-polo-api' }));
app.route('/api', publicRoutes);
app.route('/api/admin', adminRoutes);
app.route('/api/webhooks', webhookRoutes);

// Fallback to Astro static assets when running on Workers Assets
app.all('*', async (c) => {
  if (c.env.ASSETS) {
    return c.env.ASSETS.fetch(c.req.raw);
  }
  return c.notFound();
});

export default app;

