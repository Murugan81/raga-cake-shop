import { Router } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import { getSettings } from '../settings.js';
import { orderUpload } from '../uploads.js';
import { OrderError, createOrder } from '../orders/create.js';

export function ordersRouter(db, { onChange = () => {} } = {}) {
  const router = Router();

  // Bookings are per person; this stops floods without bothering real customers.
  const bookingLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many bookings from this device. Please wait a few minutes or chat with us on WhatsApp.' },
  });

  // Accepts JSON, or multipart/form-data with field "order" (JSON) + "photos" (custom cake reference images).
  router.post('/', bookingLimit, (req, res, next) => {
    if (!req.is('multipart/form-data')) return next();
    const s = getSettings(db);
    const { max_photos: maxPhotos, max_photo_mb: maxPhotoMb } = s.custom_cake;
    orderUpload({ maxPhotos, maxPhotoMb })(req, res, (err) => {
      if (err instanceof multer.MulterError) {
        const msg = {
          LIMIT_FILE_SIZE: `Each photo must be ${maxPhotoMb} MB or less`,
          LIMIT_FILE_COUNT: `Up to ${maxPhotos} photos`,
          LIMIT_UNEXPECTED_FILE: `Up to ${maxPhotos} photos`,
        }[err.code] ?? 'Upload failed';
        return res.status(400).json({ error: msg, fields: { photos: msg } });
      }
      if (err) return next(err);
      try {
        req.body = JSON.parse(req.body?.order ?? '');
      } catch {
        return res.status(400).json({ error: 'Invalid order data' });
      }
      next();
    });
  }, (req, res, next) => {
    try {
      const order = createOrder(db, req.body, req.files ?? []);
      onChange(); // e.g. Excel sync — runs in the background, never delays the customer
      res.status(201).json(order);
    } catch (err) {
      if (err instanceof OrderError) return res.status(400).json({ error: err.message, fields: err.fields, ...err.extra });
      next(err);
    }
  });

  return router;
}
