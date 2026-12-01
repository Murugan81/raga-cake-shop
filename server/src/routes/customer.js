import { Router } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { getSettings } from '../settings.js';
import { OrderError } from '../orders/common.js';
import { getReceipt, requestChange, savePaymentScreenshot, trackOrder } from '../orders/customer.js';

/** Receipt (/api/receipt/:serial?k=token) and Track / Change order (/api/track). */
export function customerRouter(db) {
  const router = Router();
  const limit = (max, message) => rateLimit({ windowMs: 15 * 60 * 1000, limit: max, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: message } });
  // Stops anyone guessing booking numbers + mobiles or receipt tokens.
  const trackLimit = limit(20, 'Too many tries. Please wait 15 minutes or chat with us on WhatsApp.');
  const receiptLimit = limit(120, 'Too many requests. Please wait a few minutes.');

  router.use((_req, res, next) => {
    res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' }); // personal data: never cached or indexed
    next();
  });

  const send = (fn, status = 200) => (req, res, next) => {
    try {
      res.status(status).json(fn(req));
    } catch (err) {
      if (err instanceof OrderError) return res.status(err.status).json({ error: err.message, fields: err.fields, ...err.extra });
      next(err);
    }
  };
  const body = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});

  router.get('/receipt/:serial', receiptLimit, send((req) => getReceipt(db, req.params.serial, req.query.k, new Date(), { track: req.query.preview !== '1' })));
  // Payment screenshot (one image), authorised by the receipt link token
  const uploadLimit = limit(10, 'Too many uploads. Please wait a few minutes or send the screenshot on WhatsApp.');
  router.post('/receipt/:serial/payment', uploadLimit, (req, res, next) => {
    const mb = getSettings(db).custom_cake.max_photo_mb;
    multer({ storage: multer.memoryStorage(), limits: { files: 1, fileSize: mb * 1024 * 1024, fields: 2, parts: 3 } })
      .single('screenshot')(req, res, (err) => {
        if (err instanceof multer.MulterError) {
          const msg = err.code === 'LIMIT_FILE_SIZE' ? `The image must be ${mb} MB or less` : 'Send one image';
          return res.status(400).json({ error: msg, fields: { screenshot: msg } });
        }
        if (err) return next(err);
        next();
      });
  }, send((req) => savePaymentScreenshot(db, req.params.serial, req.query.k, req.file), 201));

  // POST so the mobile number never appears in a URL (CLAUDE.md section 9).
  router.post('/track', trackLimit, send((req) => trackOrder(db, body(req))));
  router.post('/track/request', trackLimit, send((req) => requestChange(db, body(req)), 201));

  return router;
}
