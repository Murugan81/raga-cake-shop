// Server-side validation of a customer's booking form. Never trusts prices or
// totals from the browser: only the customer's choices are read here.
import { shop } from '../config.js';
import { CUSTOM_TYPE } from '../shop-config.js';

// Trim, drop control characters (keep newlines in long text), cap length.
function text(v, max, { multiline = false } = {}) {
  if (v === undefined || v === null) return '';
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const s = String(v)
    .replace(multiline ? /[\u0000-\u0009\u000B-\u001F\u007F]/g : /[\u0000-\u001F\u007F]/g, '')
    .trim();
  return s.length > max ? null : s;
}

/** Indian mobile: accepts "98765 43210", "+91 98765-43210", "098765..." -> "9876543210" */
export function normalizeMobile(v) {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  let d = String(v).replace(/[\s\-()]/g, '');
  if (d.startsWith('+91')) d = d.slice(3);
  else if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
}

const toNumber = (v) => (v === '' || v === null || v === undefined ? NaN : Number(v));

/**
 * Returns { value, errors }. `errors` maps field name -> message (empty when valid).
 * Cake type, slot timing, weight rules and cake existence are checked later against the DB/settings.
 * `occasions` = config occasions; `maxFlavours` = settings.custom_cake.max_flavours.
 */
export function validateOrderInput(body, { occasions = shop.occasions, maxFlavours = 6 } = {}) {
  const errors = {};
  const b = body && typeof body === 'object' ? body : {};
  const v = {};
  const need = (field, val, msg) => {
    if (val === null) errors[field] = 'Too long or invalid';
    else if (val === '') errors[field] = msg;
    return val;
  };

  v.occasion = String(b.occasion ?? '').toUpperCase();
  const occasion = occasions.find((o) => o.code === v.occasion);
  if (!occasion) errors.occasion = 'Choose an occasion';
  v.occasion_other = null;
  if (occasion?.needs_text) v.occasion_other = need('occasion_other', text(b.occasion_other, 60), 'Tell us the occasion');

  v.cake_type = String(b.cake_type ?? '').toUpperCase();
  if (!/^[A-Z][A-Z0-9_]{1,19}$/.test(v.cake_type)) errors.cake_type = 'Choose a cake type';
  v.cake_id = v.cake_type === CUSTOM_TYPE ? null : toNumber(b.cake_id);
  if (v.cake_type !== CUSTOM_TYPE && !Number.isInteger(v.cake_id)) errors.cake_id = 'Choose a cake';
  v.weight_kg = toNumber(b.weight_kg);
  if (!Number.isFinite(v.weight_kg)) errors.weight_kg = 'Choose a weight';

  v.custom = null;
  if (v.cake_type === CUSTOM_TYPE) {
    const c = b.custom && typeof b.custom === 'object' ? b.custom : {};
    const ids = Array.isArray(c.flavour_ids) ? c.flavour_ids.map(Number) : [];
    if (!ids.length || ids.length > maxFlavours || !ids.every(Number.isInteger)) errors['custom.flavour_ids'] = `Choose 1 to ${maxFlavours} flavours`;
    const tiers = toNumber(c.tiers ?? 1);
    if (![1, 2, 3].includes(tiers)) errors['custom.tiers'] = 'Tiers must be 1, 2 or 3';
    const set = (k, val) => { if (val === null) errors[`custom.${k}`] = 'Too long or invalid'; return val; };
    v.custom = {
      flavour_ids: [...new Set(ids)],
      design: need('custom.design', text(c.design, 500, { multiline: true }), 'Describe the design you want'),
      theme: set('theme', text(c.theme, 200)),
      tiers,
      eggless: c.eggless === true || c.eggless === 'true',
      notes: set('notes', text(c.notes, 500, { multiline: true })),
    };
  }

  v.customer_name = need('customer_name', text(b.customer_name, 60), 'Enter your name');
  if (v.customer_name && v.customer_name.length < 2) errors.customer_name = 'Enter your name';
  v.mobile = normalizeMobile(b.mobile);
  if (!v.mobile) errors.mobile = 'Enter a valid 10-digit mobile number';

  v.delivery_date = typeof b.delivery_date === 'string' ? b.delivery_date : '';
  v.delivery_time = typeof b.delivery_time === 'string' ? b.delivery_time : '';
  if (!v.delivery_date) errors.delivery_date = 'Choose a delivery date';
  if (!v.delivery_time) errors.delivery_time = 'Choose a delivery time';

  v.fulfilment = String(b.fulfilment ?? '').toUpperCase();
  if (!['PICKUP', 'DELIVERY'].includes(v.fulfilment)) errors.fulfilment = 'Choose pickup or home delivery';
  v.address = v.landmark = v.distance_band = null;
  if (v.fulfilment === 'DELIVERY') {
    v.address = need('address', text(b.address, 300, { multiline: true }), 'Enter the delivery address');
    v.landmark = text(b.landmark, 100);
    if (v.landmark === null) errors.landmark = 'Too long or invalid';
    v.distance_band = String(b.distance_band ?? '').toUpperCase();
    if (!['NEAR', 'FAR'].includes(v.distance_band)) errors.distance_band = 'Choose the distance';
  }

  v.message_on_cake = text(b.message_on_cake, 80);
  if (v.message_on_cake === null) errors.message_on_cake = 'Keep the message under 80 characters';
  v.remarks = text(b.remarks, 500, { multiline: true });
  if (v.remarks === null) errors.remarks = 'Keep remarks under 500 characters';

  return { value: v, errors };
}
