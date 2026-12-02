// Loads and checks the shop's config files (config/shop.config.json, config/menu.seed.json).
// Everything shop-specific comes from here — nothing about a particular shop is
// hard-coded in server/ or client/. SHOP_CONFIG_DIR overrides the folder (tests use a fixture).
// Pure module (only fs/path) so the Vite build can import it too.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const CONFIG_DIR = path.resolve(process.env.SHOP_CONFIG_DIR || path.join(__dirname, '../../config'));

export const CUSTOM_TYPE = 'CUSTOM'; // reserved cake-type code for the custom-cake form
export const PASTEL_KEYS = ['vanilla', 'pista', 'strawberry', 'blueberry', 'mango'];
export const DAY_CODES = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function readJson(dir, file) {
  const full = path.join(dir, file);
  try {
    return JSON.parse(fs.readFileSync(full, 'utf8'));
  } catch (err) {
    throw new Error(`Cannot read ${full}: ${err.message}`);
  }
}

const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v) => typeof v === 'string' && v.trim() !== '';
const isNum = (v, min = 0) => typeof v === 'number' && Number.isFinite(v) && v >= min;
const isInt = (v, min = 0) => Number.isInteger(v) && v >= min;
const isTime = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const isHex = (v) => typeof v === 'string' && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v);
const isCode = (v) => typeof v === 'string' && /^[A-Z][A-Z0-9_]{1,19}$/.test(v);
const toMin = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

export function validateShopConfig(c) {
  const e = [];
  const req = (ok, msg) => { if (!ok) e.push(msg); };

  req(isObj(c.shop), 'shop: missing');
  const shop = c.shop ?? {};
  for (const k of ['name', 'short_name', 'owner', 'address', 'phone', 'domain']) req(isStr(shop[k]), `shop.${k}: required`);
  // Optional: the big animated name on the welcome screen, one entry per line (default: the shop name)
  req(shop.welcome_lines === undefined || (Array.isArray(shop.welcome_lines) && shop.welcome_lines.length >= 1 && shop.welcome_lines.length <= 3
    && shop.welcome_lines.every((l) => isStr(l) && l.length <= 30)), 'shop.welcome_lines: optional, 1-3 lines of up to 30 characters');
  req(typeof shop.whatsapp === 'string' && /^\d{10,15}$/.test(shop.whatsapp), 'shop.whatsapp: digits only with country code, e.g. 919000000000');

  const pay = c.payment ?? {};
  req(pay.upi_id === undefined || pay.upi_id === '' || (typeof pay.upi_id === 'string' && /^[\w.-]{2,64}@[a-zA-Z]{2,64}$/.test(pay.upi_id)), 'payment.upi_id: a UPI ID like shopname@okaxis, or empty');
  req(pay.upi_name === undefined || typeof pay.upi_name === 'string', 'payment.upi_name: text');
  req(pay.demo === undefined || typeof pay.demo === 'boolean', 'payment.demo: true or false');
  // A real-looking ID must never be shown as a demo by mistake, and a demo ID never as real
  req(!pay.upi_id || (pay.demo === true) === /@demo$/i.test(pay.upi_id), 'payment: use an ID ending in @demo together with "demo": true (and a real ID with demo false)');

  const loc = c.locale ?? {};
  req(isStr(loc.currency) && isStr(loc.currency_symbol) && isStr(loc.language) && isStr(loc.timezone), 'locale: currency, currency_symbol, language, timezone required');
  req(typeof loc.phone_country_code === 'string' && /^\d{1,3}$/.test(loc.phone_country_code), 'locale.phone_country_code: digits only, e.g. 91');
  req(typeof shop.whatsapp !== 'string' || shop.whatsapp.startsWith(loc.phone_country_code ?? ''), 'shop.whatsapp: must start with locale.phone_country_code');
  req(isInt(Math.abs(loc.utc_offset_minutes ?? NaN)) && Math.abs(loc.utc_offset_minutes) <= 840, 'locale.utc_offset_minutes: whole minutes, e.g. 330 for India');

  const th = c.theme ?? {};
  for (const k of ['brand', 'brand_dark', 'background', 'ink', 'whatsapp']) req(isHex(th[k]), `theme.${k}: hex colour like #b0305a`);
  // Optional ice-cream pastel colours used for cards, options and backgrounds
  req(th.pastels === undefined || (isObj(th.pastels) && Object.entries(th.pastels).every(([k, v]) => PASTEL_KEYS.includes(k) && isHex(v))),
    `theme.pastels: optional, any of ${PASTEL_KEYS.join(', ')} as hex colours`);
  req(isStr(th.font_sans) && !/[<>{};]/.test(th.font_sans), 'theme.font_sans: CSS font list without < > { } ;');

  const b = c.booking ?? {};
  req(typeof b.serial_prefix === 'string' && /^[A-Z0-9]{1,6}$/.test(b.serial_prefix), 'booking.serial_prefix: 1-6 capital letters/digits, e.g. ABC');
  req(typeof b.excel_filename === 'string' && /^[\w.-]+\.xlsx$/.test(b.excel_filename), 'booking.excel_filename: e.g. shop-orders.xlsx');

  req(Array.isArray(c.occasions) && c.occasions.length > 0, 'occasions: at least one');
  const occ = Array.isArray(c.occasions) ? c.occasions : [];
  occ.forEach((o, i) => req(isCode(o?.code) && isStr(o?.label), `occasions[${i}]: needs code (CAPITALS) and label`));
  occ.forEach((o, i) => req(o?.icon === undefined || (typeof o.icon === 'string' && [...o.icon].length <= 4), `occasions[${i}].icon: optional, an emoji`));
  req(new Set(occ.map((o) => o?.code)).size === occ.length, 'occasions: codes must be unique');

  const s = c.settings ?? {};
  req(isTime(s.open_time) && isTime(s.close_time) && toMin(s.open_time) < toMin(s.close_time), 'settings.open_time/close_time: HH:MM, open before close');
  req(Array.isArray(s.open_days) && s.open_days.length > 0 && s.open_days.every((d) => DAY_CODES.includes(d)), `settings.open_days: some of ${DAY_CODES.join(', ')}`);
  req(isInt(s.slot_minutes, 5), 'settings.slot_minutes: whole minutes >= 5');
  for (const k of ['max_advance_days', 'in_shop_ready_minutes', 'long_prep_hours', 'custom_min_hours', 'cancel_window_hours', 'limited_stock_default']) {
    req(isNum(s[k]), `settings.${k}: number >= 0`);
  }
  req(isNum(s.advance_percent) && s.advance_percent <= 100, 'settings.advance_percent: 0-100');

  req(isObj(s.cake_types) && Object.keys(s.cake_types).length > 0, 'settings.cake_types: at least one type');
  for (const [code, t] of Object.entries(s.cake_types ?? {})) {
    const p = `settings.cake_types.${code}`;
    req(isCode(code) && code !== CUSTOM_TYPE, `${p}: code must be CAPITALS and not ${CUSTOM_TYPE}`);
    req(isStr(t?.label), `${p}.label: required`);
    const w = Array.isArray(t?.weights) ? t.weights : [];
    req(w.length > 0 && w.every((x) => isNum(x) && x > 0), `${p}.weights: list of kg values`);
    req(Array.isArray(t?.in_shop_weights) && t.in_shop_weights.every((x) => w.includes(x)), `${p}.in_shop_weights: subset of weights`);
    req(Array.isArray(t?.limited_stock_weights) && t.limited_stock_weights.every((x) => t.in_shop_weights?.includes(x)), `${p}.limited_stock_weights: subset of in_shop_weights`);
  }

  const cc = s.custom_cake ?? {};
  req(isStr(cc.label), 'settings.custom_cake.label: required');
  req(cc.image === undefined || cc.image === '' || (typeof cc.image === 'string' && /^\/media\/[\w./-]+$/.test(cc.image)), 'settings.custom_cake.image: a path like /media/cakes/hero.svg');
  for (const k of ['price_per_kg', 'min_kg', 'step_kg', 'max_kg', 'max_photo_mb']) req(isNum(cc[k]) && cc[k] > 0, `settings.custom_cake.${k}: number > 0`);
  for (const k of ['max_flavours', 'max_photos']) req(isInt(cc[k], 1), `settings.custom_cake.${k}: whole number >= 1`);
  req(!(cc.min_kg > cc.max_kg), 'settings.custom_cake: min_kg must not exceed max_kg');

  const d = s.delivery ?? {};
  for (const k of ['near_km', 'near_threshold', 'near_at_or_above', 'near_below', 'far']) req(isNum(d[k]), `settings.delivery.${k}: number >= 0`);

  if (e.length) throw new Error(`Invalid shop.config.json:\n  - ${e.join('\n  - ')}`);
  return c;
}

export function validateMenuSeed(menu, shopConfig) {
  const e = [];
  const types = shopConfig.settings.cake_types;
  if (!Array.isArray(menu?.cakes)) throw new Error('Invalid menu.seed.json: "cakes" list missing');
  menu.cakes.forEach((cake, i) => {
    const p = `cakes[${i}]${isStr(cake?.name) ? ` (${cake.name})` : ''}`;
    if (!isStr(cake?.name)) e.push(`${p}: name required`);
    const t = types[cake?.type];
    if (!t) return e.push(`${p}: type must be one of ${Object.keys(types).join(', ')}`);
    const prices = isObj(cake.prices) ? cake.prices : {};
    const want = t.weights.map(String).sort().join(',');
    if (Object.keys(prices).map((k) => String(Number(k))).sort().join(',') !== want) e.push(`${p}: prices needed for exactly ${t.weights.join(', ')} kg`);
    if (!Object.values(prices).every((v) => isInt(v))) e.push(`${p}: prices must be whole numbers`);
    if (cake.new !== undefined && typeof cake.new !== 'boolean') e.push(`${p}: "new" must be true or false`);
    if (cake.photo !== undefined && !(typeof cake.photo === 'string' && /^\/media\/[\w./-]+$/.test(cake.photo) && !cake.photo.includes('..'))) {
      e.push(`${p}: photo must be a path like /media/cakes/name.svg`);
    }
  });
  if (e.length) throw new Error(`Invalid menu.seed.json:\n  - ${e.join('\n  - ')}`);
  return menu;
}

export function loadShopConfig(dir = CONFIG_DIR) {
  return validateShopConfig(readJson(dir, 'shop.config.json'));
}

/** config/media.json: { images: [{file, source, licence}], music: [{file, title, source, licence}] } (files under /media). */
export function loadMedia(dir = CONFIG_DIR) {
  const m = readJson(dir, 'media.json');
  const ok = (list) => Array.isArray(list) && list.every((x) => typeof x?.file === 'string' && /^[\w./-]+$/.test(x.file) && !x.file.includes('..'));
  if (!ok(m.images ?? []) || !ok(m.music ?? [])) throw new Error('Invalid media.json: images/music need a "file" name inside /media');
  return { images: m.images ?? [], music: m.music ?? [] };
}

export function loadMenuSeed(shopConfig, dir = CONFIG_DIR) {
  return validateMenuSeed(readJson(dir, 'menu.seed.json'), shopConfig);
}
