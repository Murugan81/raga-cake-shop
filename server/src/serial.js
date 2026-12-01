import { istParts } from './time.js';
import { shop } from './config.js';

/**
 * Next booking serial: <PREFIX>-YYMMDD-### (shop date, resets daily, unique).
 * PREFIX = booking.serial_prefix in config/shop.config.json.
 * Single atomic statement; call it inside the same transaction as the order
 * insert so a failed insert also rolls back the counter.
 */
export function nextSerial(db, now = new Date()) {
  const p = istParts(now);
  const day = `${p.year.slice(2)}${p.month}${p.day}`;
  const { last } = db
    .prepare(
      `INSERT INTO serial_counters (day, last) VALUES (?, 1)
       ON CONFLICT(day) DO UPDATE SET last = last + 1
       RETURNING last`
    )
    .get(day);
  return `${shop.booking.serial_prefix}-${day}-${String(last).padStart(3, '0')}`;
}
