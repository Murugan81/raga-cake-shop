import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { config } from '../config.js';
import { getSettings } from '../settings.js';
import { CUSTOM_TYPE } from '../shop-config.js';
import { addDays, isDateStr, istMoment } from '../time.js';
import { UPLOAD_ROOT } from '../uploads.js';
import {
  checkLogin, clearSessionCookie, issueToken, requireAdmin, requireAjaxHeader, setSessionCookie,
} from '../auth.js';

export const STATUSES = ['PENDING', 'CONFIRMED', 'READY', 'DELIVERED', 'CANCELLED', 'REBOOKED'];
const CONTENT_TYPES = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

const parseJson = (s) => (s ? JSON.parse(s) : null);

/**
 * /api/admin — everything here needs the admin login, except /login.
 * @param auth   from loadAuthConfig()
 * @param excel  write queue from createExcelSync() (for the download)
 */
export function adminRouter(db, { auth, excel }) {
  const router = Router();

  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store'); // never cache customer data
    next();
  });
  router.use(requireAjaxHeader);
  router.use((req, res, next) => {
    if (auth.enabled) return next();
    res.status(503).json({ error: 'Admin login is not set up on this server (ADMIN_USER / ADMIN_PASSWORD_HASH / JWT_SECRET).' });
  });

  // Brute-force protection: 5 failed logins per 15 min per IP (successful logins don't count).
  const loginLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 5,
    skipSuccessfulRequests: true,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many login attempts. Please wait 15 minutes.' },
  });

  router.post('/login', loginLimit, async (req, res) => {
    const { username, password } = req.body ?? {};
    if (!(await checkLogin(auth, username, password))) return res.status(401).json({ error: 'Wrong username or password' });
    setSessionCookie(res, auth, issueToken(auth));
    res.json({ user: auth.user });
  });

  router.post('/logout', (_req, res) => {
    clearSessionCookie(res, auth);
    res.json({ ok: true });
  });

  // ---- everything below needs a valid session ----
  router.use(requireAdmin(auth));

  router.get('/me', (req, res) => res.json({ user: req.admin.sub, expires_at: new Date(req.admin.exp * 1000).toISOString() }));

  /**
   * Order list. Query (all optional):
   *   status=PENDING,CONFIRMED   type=REGULAR|CUSTOM|...   q=serial/name/mobile text
   *   from=YYYY-MM-DD  to=YYYY-MM-DD  date_field=delivery (default) | booked
   *   page=1  per_page=50 (max 200)
   * `counts` = orders per status for the same filters (ignoring the status filter), for tabs/badges.
   */
  router.get('/orders', (req, res) => {
    const q = req.query;
    const s = getSettings(db);
    const where = [];
    const params = {};
    const bad = (msg) => res.status(400).json({ error: msg });

    const one = (v) => (typeof v === 'string' ? v : undefined);
    const dateField = one(q.date_field) ?? 'delivery';
    if (!['delivery', 'booked'].includes(dateField)) return bad('date_field must be delivery or booked');
    for (const k of ['from', 'to']) {
      const v = one(q[k]);
      if (v === undefined || v === '') continue;
      if (!isDateStr(v)) return bad(`${k} must be YYYY-MM-DD`);
      if (dateField === 'delivery') {
        where.push(k === 'from' ? 'delivery_date >= @from' : 'delivery_date <= @to');
        params[k] = v;
      } else {
        // booked_at is UTC: convert the shop-time day boundaries
        where.push(k === 'from' ? 'booked_at >= @from' : 'booked_at < @to');
        params[k] = (k === 'from' ? istMoment(v, 0) : istMoment(addDays(v, 1), 0)).toISOString();
      }
    }

    const type = one(q.type);
    if (type) {
      if (type !== CUSTOM_TYPE && !s.cake_types[type]) return bad('Unknown type');
      where.push('cake_type = @type');
      params.type = type;
    }

    const text = one(q.q)?.trim();
    if (text) {
      if (text.length > 60) return bad('Search text too long');
      const digits = text.replace(/\D/g, '');
      const like = `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      where.push(`(serial LIKE @like ESCAPE '\\' OR customer_name LIKE @like ESCAPE '\\'${digits.length >= 4 ? " OR mobile LIKE @digits" : ''})`);
      params.like = like;
      if (digits.length >= 4) params.digits = `%${digits}%`;
    }

    const statusWhere = [...where];
    const statusList = one(q.status) ? q.status.split(',').map((x) => x.trim().toUpperCase()).filter(Boolean) : [];
    if (statusList.some((x) => !STATUSES.includes(x))) return bad(`status must be one of ${STATUSES.join(', ')}`);
    if (statusList.length) statusWhere.push(`status IN (${statusList.map((_, i) => `@s${i}`).join(', ')})`);
    statusList.forEach((x, i) => { params[`s${i}`] = x; });

    const page = Math.max(1, Number.parseInt(one(q.page) ?? '1', 10) || 1);
    const perPage = Math.min(200, Math.max(1, Number.parseInt(one(q.per_page) ?? '50', 10) || 50));
    const sql = (w) => (w.length ? `WHERE ${w.join(' AND ')}` : '');
    const order = dateField === 'delivery' ? 'delivery_date, delivery_time, id' : 'booked_at DESC, id DESC';

    const statusParams = Object.fromEntries(Object.entries(params).filter(([k]) => !/^s\d+$/.test(k)));
    const total = db.prepare(`SELECT COUNT(*) AS n FROM orders ${sql(statusWhere)}`).get(params).n;
    const rows = db
      .prepare(
        `SELECT serial, status, booked_at, occasion, occasion_other, cake_type, cake_name, weight_kg, customer_name, mobile,
                delivery_date, delivery_time, fulfilment, distance_band, est_total, final_total, advance_amount, advance_paid
         FROM orders ${sql(statusWhere)} ORDER BY ${order} LIMIT @limit OFFSET @offset`
      )
      .all({ ...params, limit: perPage, offset: (page - 1) * perPage });
    const counts = Object.fromEntries(STATUSES.map((x) => [x, 0]));
    for (const r of db.prepare(`SELECT status, COUNT(*) AS n FROM orders ${sql(where)} GROUP BY status`).all(statusParams)) counts[r.status] = r.n;

    res.json({
      orders: rows.map((r) => ({ ...r, advance_paid: !!r.advance_paid })),
      total, page, per_page: perPage, counts,
    });
  });

  const findOrder = (serial) => (typeof serial === 'string' ? db.prepare('SELECT * FROM orders WHERE serial = ?').get(serial) : undefined);

  /** Full order with history, change requests, receipt link and photo links. */
  router.get('/orders/:serial', (req, res) => {
    const o = findOrder(req.params.serial);
    if (!o) return res.status(404).json({ error: 'Order not found' });
    const custom = parseJson(o.custom_details);
    const { receipt_token: token, custom_details: _c, id, ...rest } = o;
    res.json({
      ...rest,
      from_shop_stock: !!o.from_shop_stock,
      advance_paid: !!o.advance_paid,
      receipt_url: `/receipt/${o.serial}?k=${token}`,
      custom: custom && {
        ...custom,
        photos: undefined,
        photo_urls: (custom.photos ?? []).map((_, i) => `/api/admin/orders/${o.serial}/photos/${i}`),
      },
      history: db
        .prepare('SELECT at, actor, action, changes FROM order_history WHERE order_id = ? ORDER BY id')
        .all(id)
        .map((h) => ({ ...h, changes: parseJson(h.changes) })),
      change_requests: db
        .prepare('SELECT id, kind, details, status, created_at, resolved_at FROM change_requests WHERE order_id = ? ORDER BY id')
        .all(id)
        .map((c) => ({ ...c, details: parseJson(c.details) })),
    });
  });

  /** Custom-cake reference photo (admin only — customer uploads are never public). */
  router.get('/orders/:serial/photos/:index', (req, res) => {
    const o = findOrder(req.params.serial);
    const photos = parseJson(o?.custom_details)?.photos ?? [];
    const rel = photos[Number(req.params.index)];
    if (!/^\d+$/.test(req.params.index) || !rel) return res.status(404).json({ error: 'Photo not found' });
    const file = path.resolve(config.dataDir, rel);
    if (!file.startsWith(UPLOAD_ROOT + path.sep) || !fs.existsSync(file)) return res.status(404).json({ error: 'Photo not found' });
    res.type(CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream');
    res.set('Content-Disposition', 'inline');
    res.sendFile(file);
  });

  /** Download the Excel workbook (brought up to date first). */
  router.get('/excel', async (_req, res, next) => {
    try {
      if (!excel) return res.status(503).json({ error: 'Excel is not available' });
      await excel.flush();
      if (!fs.existsSync(excel.file) || excel.lastError) await excel.schedule();
      if (!fs.existsSync(excel.file)) return res.status(503).json({ error: 'Excel file could not be created. Please try again.' });
      res.download(excel.file, path.basename(excel.file));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
