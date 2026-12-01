import { config } from './config.js';

// Default business settings. Seeded once; after that the admin panel owns them.
// Money = whole rupees, times = 'HH:MM' IST.
export const DEFAULT_SETTINGS = {
  open_time: '09:30',
  close_time: '22:00',
  slot_minutes: 30,               // hand-over slots run from open_time to close_time - slot_minutes
  max_advance_days: 30,           // how far ahead customers can book

  // Booking time rules (section 4)
  in_shop_ready_minutes: 30,      // Regular 1/2 & 1 kg, Signature 1/2 kg while in stock
  long_prep_hours: 8,             // Regular 2 kg, Signature 1 & 1.5 kg (and 1/2 kg when out of stock)
  custom_min_hours: 24,           // Customize cake
  cancel_window_hours: config.cancelWindowHours,

  // Allowed weights per cake type
  weights: { REGULAR: [0.5, 1, 2], SIGNATURE: [0.5, 1, 1.5] },
  // Which weights count as "available in shop"
  in_shop_weights: { REGULAR: [0.5, 1], SIGNATURE: [0.5] },
  // Stock used for Signature 1/2 kg when admin hasn't set today's count
  signature_half_default_stock: 0,

  // Customize cake
  custom_price_per_kg: 800,
  custom_min_kg: 1,
  custom_step_kg: 0.5,
  custom_max_kg: 10,
  custom_max_photos: 3,
  custom_max_photo_mb: 5,

  // Home delivery charges
  delivery: {
    near_km: 3,
    near_threshold: 1000,          // order value for the cheaper near rate
    near_at_or_above: 50,
    near_below: 150,
    far: 250,
  },

  advance_percent: 50,
};

export function seedSettings(db) {
  const insert = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  db.transaction(() => {
    for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) insert.run(key, JSON.stringify(value));
  })();
}

export function getSettings(db) {
  const out = {};
  for (const { key, value } of db.prepare('SELECT key, value FROM settings').all()) out[key] = JSON.parse(value);
  return out;
}

export function getSetting(db, key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? JSON.parse(row.value) : DEFAULT_SETTINGS[key];
}

export function setSetting(db, key, value) {
  if (!(key in DEFAULT_SETTINGS)) throw new Error(`Unknown setting: ${key}`);
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value,
       updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')`
  ).run(key, JSON.stringify(value));
}
