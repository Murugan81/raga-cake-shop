import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { shop } from './config.js';
import { MEDIA_DIR, activeMusic, activeVideo } from './admin/media-admin.js';
import { getSettings } from './settings.js';
import { getPublicMenu } from './menu.js';
import { getAvailability } from './availability.js';
import { ordersRouter } from './routes/orders.js';
import { adminRouter } from './routes/admin.js';
import { customerRouter } from './routes/customer.js';
import { loadAuthConfig } from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(__dirname, '../../client/dist');

/**
 * @param db       better-sqlite3 database
 * @param options.excel  write queue from createExcelSync(); rebuilt after every order change
 * @param options.auth   admin login config from loadAuthConfig() (defaults to env vars)
 */
export function createApp(db, { excel, auth = loadAuthConfig() } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Coolify's proxy: real client IP for rate limits
  app.use(express.json({ limit: '100kb' }));

  // Basic security headers (HTTPS itself is handled by Coolify's proxy).
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer', // receipt links carry a secret token
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    if (auth.secureCookie) res.set('Strict-Transport-Security', 'max-age=31536000');
    next();
  });

  // ---- API ----
  app.get('/api/health', (_req, res) => {
    const { ok } = db.prepare('SELECT 1 AS ok').get();
    res.json({ status: 'ok', db: ok === 1, time: new Date().toISOString() });
  });

  // Public shop details for the app (header, footer, contact page, WhatsApp/Call buttons)
  // Always fresh (menu, prices, video can change any time from the admin panel)
  app.use(['/api/shop', '/api/menu'], (_req, res, next) => { res.set('Cache-Control', 'no-cache'); next(); });

  app.get('/api/shop', (_req, res) => {
    const s = getSettings(db);
    const { name, short_name, owner, address, phone, whatsapp, email, logo } = shop.shop;
    res.json({
      name, short_name, owner, address, phone, whatsapp, email, logo,
      welcome_lines: shop.shop.welcome_lines ?? [name],
      currency_symbol: shop.locale.currency_symbol,
      language: shop.locale.language,
      utc_offset_minutes: shop.locale.utc_offset_minutes,
      occasions: shop.occasions,
      hours: { open_time: s.open_time, close_time: s.close_time, open_days: s.open_days },
      policies: { cancel_window_hours: s.cancel_window_hours, advance_percent: s.advance_percent, delivery: s.delivery },
      // UPI QR for the advance (optional; hidden when no UPI ID is set)
      payment: shop.payment?.upi_id
        ? { upi_id: shop.payment.upi_id, upi_name: shop.payment.upi_name || name, currency: shop.locale.currency, demo: !!shop.payment.demo }
        : null,
      music: activeMusic(db),
      video: activeVideo(db) && { src: activeVideo(db).src, title: activeVideo(db).title },
    });
  });

  app.get('/api/menu', (_req, res) => res.json(getPublicMenu(db)));

  // Valid delivery slots for a cake + weight, e.g. /api/availability?type=REGULAR&cake_id=1&weight=2
  app.get('/api/availability', (req, res) => {
    const { type, cake_id, weight } = req.query;
    const result = getAvailability(db, {
      type: typeof type === 'string' ? type.toUpperCase() : undefined,
      cakeId: cake_id === undefined ? undefined : Number(cake_id),
      weightKg: weight === undefined ? undefined : Number(weight),
    });
    if (result.error) return res.status(400).json(result);
    res.json(result);
  });

  app.use('/api/orders', ordersRouter(db, { onChange: () => excel?.schedule() }));
  app.use('/api/admin', adminRouter(db, { auth, excel }));
  app.use('/api', customerRouter(db));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  // ---- Owner uploads (admin Media tab), kept in the data volume ----
  app.use('/media/uploads', express.static(path.join(MEDIA_DIR, 'uploads'), { dotfiles: 'deny', index: false, fallthrough: false, maxAge: '7d', immutable: true }));

  // ---- Frontend (built React app) ----
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  // ---- Errors: never leak internals to customers ----
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request data' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large' });
    const status = err.status ?? err.statusCode;
    if (status >= 400 && status < 500) return res.status(status).json({ error: status === 404 ? 'Not found' : 'Bad request' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong. Please try again or chat with us on WhatsApp.' });
  });

  return app;
}
