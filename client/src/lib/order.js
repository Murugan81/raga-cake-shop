// Booking-flow logic shared by the order steps: the draft (kept in sessionStorage
// so a refresh doesn't lose it), which steps are complete, and the price estimate.
// The server re-checks everything and computes the real price.
export const CUSTOM = 'CUSTOM';
export const STEPS = [
  { id: 'occasion', title: 'Occasion' },
  { id: 'type', title: 'Cake type' },
  { id: 'cake', title: 'Cake' },
  { id: 'size', title: 'Size' },
  { id: 'details', title: 'Details' },
  { id: 'review', title: 'Review' },
];
const DRAFT_KEY = 'order-draft';
const LAST_KEY = 'last-order';

export const emptyDraft = () => ({
  occasion: '', occasion_other: '',
  cake_type: '', cake_id: null, weight_kg: null,
  custom: { flavour_ids: [], design: '', theme: '', tiers: 1, eggless: false, notes: '' },
  customer_name: '', mobile: '',
  delivery_date: '', delivery_time: '',
  fulfilment: 'PICKUP', address: '', landmark: '', distance_band: '',
  message_on_cake: '', remarks: '',
});

const store = {
  get(key) {
    try {
      return JSON.parse(sessionStorage.getItem(key) ?? 'null');
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      if (value === null) sessionStorage.removeItem(key);
      else sessionStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* private mode: draft just isn't kept across refreshes */
    }
  },
};
export const loadDraft = () => ({ ...emptyDraft(), ...(store.get(DRAFT_KEY) ?? {}) });
export const saveDraft = (d) => store.set(DRAFT_KEY, d);
export const clearDraft = () => store.set(DRAFT_KEY, null);
export const loadLastOrder = () => store.get(LAST_KEY);
export const saveLastOrder = (o) => store.set(LAST_KEY, o);

export const MOBILE_RE = /^(?:\+?91[\s-]?|0)?[6-9]\d{4}[\s-]?\d{5}$/;

export function selectedCake(d, menu) {
  return d.cake_type === CUSTOM ? null : menu.cakes.find((c) => c.id === d.cake_id && c.type === d.cake_type) ?? null;
}

function customWeightOk(w, c) {
  if (typeof w !== 'number' || w < c.min_kg || w > c.max_kg) return false;
  const steps = w / c.step_kg;
  return Math.abs(steps - Math.round(steps)) < 1e-9;
}

/** Field errors for one step (empty object = complete). */
export function stepErrors(step, d, { shop, menu }) {
  const e = {};
  if (step === 'occasion') {
    const occ = shop.occasions.find((o) => o.code === d.occasion);
    if (!occ) e.occasion = 'Choose an occasion';
    else if (occ.needs_text && !d.occasion_other.trim()) e.occasion_other = 'Tell us the occasion';
  } else if (step === 'type') {
    if (d.cake_type !== CUSTOM && !menu.cake_types.some((t) => t.code === d.cake_type)) e.cake_type = 'Choose a cake type';
  } else if (step === 'cake') {
    if (d.cake_type !== CUSTOM && !selectedCake(d, menu)) e.cake_id = 'Choose a cake';
  } else if (step === 'size') {
    if (d.cake_type === CUSTOM) {
      if (!customWeightOk(d.weight_kg, menu.custom)) e.weight_kg = `Choose ${menu.custom.min_kg}–${menu.custom.max_kg} kg`;
      if (!d.custom.flavour_ids.length) e['custom.flavour_ids'] = 'Choose at least one flavour';
      if (!d.custom.design.trim()) e['custom.design'] = 'Describe the design you want';
    } else if (!selectedCake(d, menu)?.prices.some((p) => p.weight_kg === d.weight_kg)) {
      e.weight_kg = 'Choose a size';
    }
  } else if (step === 'details') {
    if (d.customer_name.trim().length < 2) e.customer_name = 'Enter your name';
    if (!MOBILE_RE.test(d.mobile.trim())) e.mobile = 'Enter a valid 10-digit mobile number';
    if (!d.delivery_date) e.delivery_date = 'Choose a date';
    if (!d.delivery_time) e.delivery_time = 'Choose a time';
    if (d.fulfilment === 'DELIVERY') {
      if (!d.address.trim()) e.address = 'Enter the delivery address';
      if (!['NEAR', 'FAR'].includes(d.distance_band)) e.distance_band = 'Choose the distance';
    }
  }
  return e;
}

/** Steps that apply to this draft (custom cakes skip "cake"). */
export const activeSteps = (d) => STEPS.filter((s) => !(s.id === 'cake' && d.cake_type === CUSTOM));

export function firstIncomplete(d, ctx) {
  return activeSteps(d).find((s) => s.id !== 'review' && Object.keys(stepErrors(s.id, d, ctx)).length)?.id ?? 'review';
}

/** Which step shows a server field error. */
export function stepForField(field) {
  if (['occasion', 'occasion_other'].includes(field)) return 'occasion';
  if (field === 'cake_type') return 'type';
  if (field === 'cake_id') return 'cake';
  if (field === 'weight_kg' || field === 'photos' || field.startsWith('custom.')) return 'size';
  return 'details';
}

/** Estimated prices (same rules as the server). */
export function estimate(d, { shop, menu }) {
  const cake = selectedCake(d, menu);
  const cakePrice = d.cake_type === CUSTOM
    ? (typeof d.weight_kg === 'number' ? Math.round(d.weight_kg * menu.custom.price_per_kg) : 0)
    : cake?.prices.find((p) => p.weight_kg === d.weight_kg)?.price ?? 0;
  const dl = shop.policies.delivery;
  const delivery = d.fulfilment !== 'DELIVERY' || !d.distance_band ? 0
    : d.distance_band === 'FAR' ? dl.far : cakePrice >= dl.near_threshold ? dl.near_at_or_above : dl.near_below;
  const total = cakePrice + delivery;
  return { cakePrice, delivery, total, advance: Math.ceil((total * shop.policies.advance_percent) / 100) };
}

/** The draft as the API expects it. */
export function toPayload(d) {
  const p = { ...d, mobile: d.mobile.trim() };
  if (d.cake_type === CUSTOM) delete p.cake_id;
  else delete p.custom;
  if (d.fulfilment === 'PICKUP') {
    delete p.address;
    delete p.landmark;
    delete p.distance_band;
  }
  return p;
}
