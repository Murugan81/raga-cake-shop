// Neutral test data shaped like /api/shop and /api/menu.
export const shop = {
  name: 'Test Cake Studio', short_name: 'Test Cakes', owner: 'Test Owner', address: '1 Test Street, Test City',
  phone: '+91 90000 00000', whatsapp: '919000000000', email: '', logo: '', currency_symbol: '₹', language: 'en-IN', utc_offset_minutes: 330,
  occasions: [{ code: 'BIRTHDAY', label: 'Birthday', icon: '🎂' }, { code: 'OTHER', label: 'Other Celebration', needs_text: true }],
  hours: { open_time: '09:30', close_time: '22:00', open_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] },
  policies: { cancel_window_hours: 3, advance_percent: 50, delivery: { near_km: 3, near_threshold: 1000, near_at_or_above: 50, near_below: 150, far: 250 } },
  music: [],
};
const cake = (id, name, type, prices, extra = {}) => ({ id, name, type, description: `${name} description`, included: `${name} included`,
  eggless: false, photo: null, photo_is_stock: true, prices, ...extra });
export const menu = {
  cake_types: [{ code: 'REGULAR', label: 'Regular Cakes', weights: [0.5, 1, 2] }, { code: 'SIGNATURE', label: 'Signature Cakes', weights: [0.5, 1, 1.5] }],
  cakes: [
    cake(1, 'Black Forest', 'REGULAR', [
      { weight_kg: 0.5, price: 450, ready: 'IN_SHOP' }, { weight_kg: 1, price: 900, ready: 'IN_SHOP' }, { weight_kg: 2, price: 1800, ready: 'LONG_PREP' }]),
    cake(2, 'Vanilla', 'REGULAR', [{ weight_kg: 0.5, price: 400, ready: 'IN_SHOP' }], { eggless: true }),
    cake(3, 'Pineapple', 'REGULAR', [{ weight_kg: 0.5, price: 400, ready: 'IN_SHOP' }], { is_new: true }),
    cake(9, 'Wine Cake', 'SIGNATURE', [{ weight_kg: 1, price: 1500, ready: 'LONG_PREP' }]),
    cake(8, 'Red Velvet', 'SIGNATURE', [{ weight_kg: 0.5, price: 650, ready: 'IN_SHOP', in_shop_stock: 2 }, { weight_kg: 1, price: 1300, ready: 'LONG_PREP' }]),
  ],
  custom: { label: 'Customize Cake', price_per_kg: 800, min_kg: 1, max_kg: 10, step_kg: 0.5, max_flavours: 6, max_photos: 3, max_photo_mb: 5 },
  timing: { open_time: '09:30', close_time: '22:00', open_days: [], slot_minutes: 30, in_shop_ready_minutes: 30, long_prep_hours: 8, custom_min_hours: 24 },
};

/** fetch mock answering /api/shop and /api/menu */
export function mockApi(overrides = {}) {
  const routes = { '/api/shop': shop, '/api/menu': menu, ...overrides };
  return async (url) => {
    const path = String(url).split('?')[0];
    if (!(path in routes)) return new Response(JSON.stringify({ error: 'Not found' }), { status: 404 });
    const body = routes[path];
    if (body instanceof Error) throw body;
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };
}
