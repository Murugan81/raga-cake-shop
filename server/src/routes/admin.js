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
import { OrderError } from '../orders/common.js';
import { adminMenu, createCake, setStock, updateCake } from '../admin/menu-admin.js';
import { adminSettings, updateSettings } from '../admin/settings-admin.js';
import { customersWorkbook, listCustomers } from '../admin/customers.js';
import multer from 'multer';
import { shop } from '../config.js';
import {
  MAX_IMAGE_MB, MAX_MUSIC_MB, MAX_VIDEO_MB, addMusic, creditsMarkdown, mediaOverview, removeMusic, removeWelcomeVideo, replaceCakePhoto,
  replaceCustomHero, setWelcomeVideo,
} from '../admin/media-admin.js';
import {
  STATUSES, approveChangeRequest, cancelOrder, confirmOrder, editOrder, getAdminOrder, listChangeRequests,
  markReceipt, rebookOrder, receiptState, rejectChangeRequest, setStatus,
} from '../orders/admin-actions.js';

export { STATUSES };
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
                delivery_date, delivery_time, fulfilment, distance_band, est_total, final_total, advance_amount, advance_paid,
                receipt_sent_at, receipt_viewed_at, receipt_received_at
         FROM orders ${sql(statusWhere)} ORDER BY ${order} LIMIT @limit OFFSET @offset`
      )
      .all({ ...params, limit: perPage, offset: (page - 1) * perPage });
    const counts = Object.fromEntries(STATUSES.map((x) => [x, 0]));
    for (const r of db.prepare(`SELECT status, COUNT(*) AS n FROM orders ${sql(where)} GROUP BY status`).all(statusParams)) counts[r.status] = r.n;

    res.json({
      orders: rows.map((r) => {
        const { receipt_sent_at: _s, receipt_viewed_at: _v, receipt_received_at: _r, ...rest } = r;
        return { ...rest, advance_paid: !!r.advance_paid, receipt_state: receiptState(r) };
      }),
      total, page, per_page: perPage, counts,
    });
  });

  const findOrder = (serial) => (typeof serial === 'string' ? db.prepare('SELECT * FROM orders WHERE serial = ?').get(serial) : undefined);

  /**
   * Run an action; on success re-sync Excel and return its result. OrderError -> 400/404/409
   * with field messages; anything else goes to the generic 500 handler.
   */
  const act = (fn, status = 200) => (req, res, next) => {
    try {
      const out = fn(req);
      excel?.schedule();
      res.status(status).json(out);
    } catch (err) {
      if (err instanceof OrderError) return res.status(err.status).json({ error: err.message, fields: err.fields, ...err.extra });
      next(err);
    }
  };
  const body = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});
  const reqId = (req) => (/^\d+$/.test(req.params.id) ? Number(req.params.id) : NaN);

  /** Full order with history, change requests, receipt link and photo links. */
  router.get('/orders/:serial', (req, res, next) => {
    try {
      res.json(getAdminOrder(db, req.params.serial));
    } catch (err) {
      if (err instanceof OrderError) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });

  // ---- order actions (all logged in order_history, Excel re-synced) ----
  router.patch('/orders/:serial', act((req) => editOrder(db, req.params.serial, body(req))));
  router.post('/orders/:serial/confirm', act((req) => confirmOrder(db, req.params.serial, body(req))));
  router.post('/orders/:serial/status', act((req) => setStatus(db, req.params.serial, String(body(req).status ?? '').toUpperCase())));
  router.post('/orders/:serial/cancel', act((req) => cancelOrder(db, req.params.serial, body(req))));
  router.post('/orders/:serial/receipt', act((req) => markReceipt(db, req.params.serial, String(body(req).mark ?? '').toUpperCase())));
  router.post('/orders/:serial/rebook', act((req) => rebookOrder(db, req.params.serial, body(req).changes ?? {}), 201));

  // ---- customer change requests ----
  router.get('/change-requests', (req, res, next) => {
    try {
      res.json({ requests: listChangeRequests(db, String(req.query.status ?? 'PENDING').toUpperCase()) });
    } catch (err) {
      if (err instanceof OrderError) return res.status(err.status).json({ error: err.message });
      next(err);
    }
  });
  router.post('/change-requests/:id/approve', act((req) => approveChangeRequest(db, reqId(req), body(req))));
  router.post('/change-requests/:id/reject', act((req) => rejectChangeRequest(db, reqId(req), body(req))));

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

  /** Payment screenshot the customer attached (admin only). */
  router.get('/orders/:serial/payment-screenshot', (req, res) => {
    const rel = findOrder(req.params.serial)?.payment_screenshot;
    const file = rel ? path.resolve(config.dataDir, rel) : null;
    if (!file || !file.startsWith(UPLOAD_ROOT + path.sep) || !fs.existsSync(file)) return res.status(404).json({ error: 'No screenshot' });
    res.type(CONTENT_TYPES[path.extname(file)] ?? 'application/octet-stream');
    res.set('Content-Disposition', 'inline');
    res.sendFile(file);
  });

  // ---- menu manager, settings, customers (no Excel re-sync needed) ----
  const plain = (fn, status = 200) => (req, res, next) => {
    try {
      res.status(status).json(fn(req));
    } catch (err) {
      if (err instanceof OrderError) return res.status(err.status).json({ error: err.message, fields: err.fields, ...err.extra });
      next(err);
    }
  };
  const idParam = (req) => (/^\d+$/.test(req.params.id) ? Number(req.params.id) : NaN);
  router.get('/menu', plain(() => adminMenu(db)));
  router.post('/cakes', plain((req) => createCake(db, body(req)), 201));
  router.patch('/cakes/:id', plain((req) => updateCake(db, idParam(req), body(req))));
  router.put('/stock', plain((req) => setStock(db, body(req))));
  router.get('/settings', plain(() => adminSettings(db)));
  router.patch('/settings', plain((req) => updateSettings(db, body(req))));
  router.get('/customers', plain((req) => listCustomers(db, { q: req.query.q })));
  // ---- Media tab ----
  const oneFile = (mb) => (req, res, next) =>
    multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: mb * 1024 * 1024, fields: 5, fieldSize: 1024, parts: 7 } })
      .single('file')(req, res, (err) => {
        if (err instanceof multer.MulterError) {
          const msg = err.code === 'LIMIT_FILE_SIZE' ? `The file must be ${mb} MB or less` : 'Send one file';
          return res.status(400).json({ error: msg, fields: { file: msg } });
        }
        next(err);
      });
  router.get('/media', plain(() => mediaOverview(db)));
  router.post('/media/cakes/:id', oneFile(MAX_IMAGE_MB), plain((req) => replaceCakePhoto(db, idParam(req), req.file, req.body)));
  router.post('/media/custom-hero', oneFile(MAX_IMAGE_MB), plain((req) => replaceCustomHero(db, req.file, req.body)));
  router.post('/media/music', oneFile(MAX_MUSIC_MB), plain((req) => addMusic(db, req.file, req.body), 201));
  router.delete('/media/music/:id', plain((req) => removeMusic(db, idParam(req))));
  router.post('/media/video', oneFile(MAX_VIDEO_MB), plain((req) => setWelcomeVideo(db, req.file, req.body)));
  router.delete('/media/video', plain(() => removeWelcomeVideo(db)));
  router.get('/media/credits.md', (_req, res) => {
    res.type('text/markdown; charset=utf-8');
    res.attachment('MEDIA_CREDITS.md');
    res.send(creditsMarkdown(db, shop.shop.name));
  });

  router.get('/customers.xlsx', async (_req, res, next) => {
    try {
      const buf = await customersWorkbook(db);
      res.type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.attachment('customers.xlsx');
      res.send(Buffer.from(buf));
    } catch (err) {
      next(err);
    }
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
