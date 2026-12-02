// Menu manager (CLAUDE.md section 6): cakes, prices per weight, active flag,
// daily stock for limited-stock weights. Cakes are never deleted (old orders point
// to them) — they are switched off with `active`.
import { getSettings } from '../settings.js';
import { OrderError } from '../orders/common.js';
import { isLimitedStock } from '../booking-rules.js';
import { stockDay } from '../menu.js';
import { isDateStr } from '../time.js';

const bad = (message, fields = {}) => new OrderError(message, fields);
const text = (v, max) => (typeof v === 'string' && v.trim().length <= max ? v.trim() : null);

/** Every cake (also inactive) with all its prices and today's stock for limited-stock weights. */
export function adminMenu(db, now = new Date()) {
  const s = getSettings(db);
  const day = stockDay(now, s);
  const cakes = db.prepare('SELECT * FROM cakes ORDER BY sort_order, name').all();
  const prices = db.prepare('SELECT cake_id, weight_kg, price FROM cake_prices ORDER BY weight_kg').all();
  const stock = db.prepare('SELECT cake_id, weight_kg, qty FROM daily_stock WHERE day = ?').all(day);
  return {
    stock_day: day,
    cake_types: Object.entries(s.cake_types).map(([code, t]) => ({ code, ...t })),
    limited_stock_default: s.limited_stock_default,
    cakes: cakes.map((c) => ({
      ...c,
      eggless: !!c.eggless,
      active: !!c.active,
      is_new: !!c.is_new,
      photo_is_stock: !!c.photo_is_stock,
      prices: Object.fromEntries(prices.filter((p) => p.cake_id === c.id).map((p) => [p.weight_kg, p.price])),
      // weights of the cake's type that have no price yet (e.g. after adding a weight in settings)
      missing_prices: (s.cake_types[c.type]?.weights ?? []).filter((w) => !prices.some((p) => p.cake_id === c.id && p.weight_kg === w)),
      stock: Object.fromEntries((s.cake_types[c.type]?.limited_stock_weights ?? []).map((w) => [w, stock.find((x) => x.cake_id === c.id && x.weight_kg === w)?.qty ?? null])),
    })),
  };
}

function cleanFields(body, s, { creating, type }) {
  const errors = {};
  const out = {};
  for (const [k, max, required] of [['name', 60, true], ['description', 300, false], ['included', 300, false]]) {
    if (!(k in body)) {
      if (creating && required) errors[k] = 'Required';
      continue;
    }
    const v = text(body[k], max);
    if (v === null || (required && v.length < 2)) errors[k] = required ? `2–${max} characters` : `Up to ${max} characters`;
    else out[k] = v;
  }
  for (const k of ['eggless', 'active', 'is_new']) {
    if (k in body) {
      if (typeof body[k] !== 'boolean') errors[k] = 'true or false';
      else out[k] = body[k] ? 1 : 0;
    }
  }
  if ('sort_order' in body) {
    if (!Number.isInteger(body.sort_order) || body.sort_order < 0 || body.sort_order > 9999) errors.sort_order = 'Whole number 0–9999';
    else out.sort_order = body.sort_order;
  }
  let prices = null;
  if ('prices' in body || creating) {
    const p = body.prices && typeof body.prices === 'object' && !Array.isArray(body.prices) ? body.prices : {};
    const weights = s.cake_types[type].weights;
    prices = {};
    for (const [w, price] of Object.entries(p)) {
      const kg = Number(w);
      if (!weights.includes(kg)) errors[`prices.${w}`] = `Weight ${w} kg is not used for this type`;
      else if (!Number.isInteger(price) || price < 0 || price > 1_000_000) errors[`prices.${w}`] = 'Whole amount';
      else prices[kg] = price;
    }
    if (creating) for (const w of weights) if (!(w in prices) && !errors[`prices.${w}`]) errors[`prices.${w}`] = 'Price needed';
  }
  if (Object.keys(errors).length) throw bad('Please check the highlighted fields', errors);
  return { fields: out, prices };
}

function savePrices(db, cakeId, prices) {
  const up = db.prepare(`INSERT INTO cake_prices (cake_id, weight_kg, price) VALUES (?, ?, ?)
    ON CONFLICT(cake_id, weight_kg) DO UPDATE SET price = excluded.price`);
  for (const [w, p] of Object.entries(prices ?? {})) up.run(cakeId, Number(w), p);
}

export function createCake(db, body = {}) {
  return db.transaction(() => {
    const s = getSettings(db);
    if (!s.cake_types[body.type]) throw bad('Choose a cake type', { type: `One of ${Object.keys(s.cake_types).join(', ')}` });
    const { fields, prices } = cleanFields(body, s, { creating: true, type: body.type });
    const max = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM cakes').get().m;
    const row = { description: '', included: '', eggless: 0, active: 1, sort_order: max + 1, ...fields, type: body.type };
    const cols = Object.keys(row);
    const { lastInsertRowid: id } = db.prepare(`INSERT INTO cakes (${cols.join(', ')}) VALUES (${cols.map((c) => '@' + c).join(', ')})`).run(row);
    savePrices(db, id, prices);
    return adminMenu(db).cakes.find((c) => c.id === Number(id));
  })();
}

/** Change a cake. Its type can't change (prices depend on the type's weights) — add a new cake instead. */
export function updateCake(db, id, body = {}) {
  return db.transaction(() => {
    const s = getSettings(db);
    const cake = Number.isInteger(id) ? db.prepare('SELECT * FROM cakes WHERE id = ?').get(id) : null;
    if (!cake) throw new OrderError('Cake not found', {}, {}, 404);
    if ('type' in body && body.type !== cake.type) throw bad('The cake type cannot be changed. Add a new cake instead.', { type: 'Cannot change' });
    const allowed = ['name', 'description', 'included', 'eggless', 'active', 'is_new', 'sort_order', 'prices', 'type'];
    const unknown = Object.keys(body).filter((k) => !allowed.includes(k));
    if (unknown.length) throw bad(`These cannot be changed here: ${unknown.join(', ')}`);
    const { fields, prices } = cleanFields(body, s, { creating: false, type: cake.type });
    const cols = Object.keys(fields);
    if (cols.length) {
      db.prepare(`UPDATE cakes SET ${cols.map((c) => `${c} = @${c}`).join(', ')}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = @id`)
        .run({ ...fields, id });
    }
    savePrices(db, id, prices);
    return adminMenu(db).cakes.find((c) => c.id === id);
  })();
}

/** Set how many ready pieces are in the shop (limited-stock weights only). Default day = today's shop day. */
export function setStock(db, { cake_id: cakeId, weight_kg: weight, qty, day } = {}, now = new Date()) {
  const s = getSettings(db);
  const cake = Number.isInteger(cakeId) ? db.prepare('SELECT id, type FROM cakes WHERE id = ?').get(cakeId) : null;
  if (!cake) throw new OrderError('Cake not found', {}, {}, 404);
  if (!isLimitedStock(cake.type, weight, s)) throw bad('Stock is only counted for limited-stock weights', { weight_kg: 'Not a limited-stock weight' });
  if (!Number.isInteger(qty) || qty < 0 || qty > 999) throw bad('Enter a whole number 0–999', { qty: '0–999' });
  const d = day ?? stockDay(now, s);
  if (!isDateStr(d)) throw bad('Day must be YYYY-MM-DD', { day: 'YYYY-MM-DD' });
  db.prepare(`INSERT INTO daily_stock (cake_id, weight_kg, day, qty) VALUES (?, ?, ?, ?)
    ON CONFLICT(cake_id, weight_kg, day) DO UPDATE SET qty = excluded.qty`).run(cake.id, weight, d, qty);
  return { cake_id: cake.id, weight_kg: weight, day: d, qty };
}
