import { describe, expect, test, vi } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router';
import App from '../src/App.jsx';
import { ShopDataProvider } from '../src/context/ShopData.jsx';
import { menu, shop } from './fixtures.js';

const SETTINGS = {
  open_time: '09:30', close_time: '22:00', open_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], slot_minutes: 30, max_advance_days: 30,
  in_shop_ready_minutes: 30, long_prep_hours: 8, custom_min_hours: 24, cancel_window_hours: 3,
  cake_types: { REGULAR: { label: 'Regular Cakes', weights: [0.5, 1, 2], in_shop_weights: [0.5, 1], limited_stock_weights: [] },
    SIGNATURE: { label: 'Signature Cakes', weights: [0.5, 1, 1.5], in_shop_weights: [0.5], limited_stock_weights: [0.5] } },
  limited_stock_default: 0,
  custom_cake: { label: 'Customize Cake', image: '', price_per_kg: 800, min_kg: 1, step_kg: 0.5, max_kg: 10, max_flavours: 6, max_photos: 3, max_photo_mb: 5 },
  delivery: { near_km: 3, near_threshold: 1000, near_at_or_above: 50, near_below: 150, far: 250 }, advance_percent: 50,
};
const ADMIN_MENU = {
  stock_day: '2026-12-01', limited_stock_default: 0,
  cake_types: Object.entries(SETTINGS.cake_types).map(([code, t]) => ({ code, ...t })),
  cakes: [
    { id: 1, name: 'Black Forest', type: 'REGULAR', description: 'd', included: 'i', eggless: false, active: true, photo: null, updated_at: 'a',
      prices: { 0.5: 450, 1: 900, 2: 1800 }, missing_prices: [], stock: {} },
    { id: 8, name: 'Red Velvet', type: 'SIGNATURE', description: 'd', included: 'i', eggless: false, active: true, photo: null, updated_at: 'a',
      prices: { 0.5: 650, 1: 1300 }, missing_prices: [1.5], stock: { 0.5: null } },
  ],
};

function server(extra = {}) {
  const calls = [];
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
    const u = new URL(String(url), 'http://x');
    const call = { path: u.pathname, method: opts.method ?? 'GET', body: opts.body ? JSON.parse(opts.body) : undefined, query: Object.fromEntries(u.searchParams) };
    calls.push(call);
    const k = `${call.method} ${u.pathname}`;
    if (extra[k]) { const [b, s] = extra[k](call); return json(b, s); }
    if (u.pathname === '/api/shop') return json(shop);
    if (u.pathname === '/api/menu') return json(menu);
    if (u.pathname === '/api/admin/me') return json({ user: 'owner' });
    if (u.pathname === '/api/admin/change-requests') return json({ requests: [] });
    if (u.pathname === '/api/admin/menu') return json(ADMIN_MENU);
    if (u.pathname === '/api/admin/settings') return json({ settings: call.method === 'PATCH' ? { ...SETTINGS, ...call.body } : SETTINGS });
    if (u.pathname.startsWith('/api/admin/cakes')) return json({}, call.method === 'POST' ? 201 : 200);
    if (u.pathname === '/api/admin/stock') return json(call.body);
    if (u.pathname === '/api/admin/customers') return json({ total: 1, customers: [{ name: 'Priya', mobile: '9876543210', order_count: 3, active_orders: 2,
      last_booked_at: '2026-12-01T04:30:00.000Z', last_serial: 'TCS-261201-001', delivered_value: 1800 }] });
    return json({ error: 'Not found' }, 404);
  });
  return calls;
}
function open(path) {
  window.history.replaceState({ idx: 0 }, '', path);
  render(<BrowserRouter><ShopDataProvider><App /></ShopDataProvider></BrowserRouter>);
}

describe('menu manager', () => {
  test('change a price and save only that; missing-price warning; switch a cake off', async () => {
    const calls = server();
    const user = userEvent.setup();
    open('/admin/menu');
    const card = await screen.findByRole('article', { name: 'Black Forest' });
    const price = within(card).getByLabelText('Black Forest price 1 kg');
    await user.clear(price);
    await user.type(price, '950');
    await user.click(within(card).getByRole('button', { name: 'Save Black Forest' }));
    expect(await within(card).findByText('Saved.')).toBeTruthy();
    expect(calls.find((c) => c.method === 'PATCH' && c.path === '/api/admin/cakes/1').body).toEqual({ prices: { 1: 950 } });
    const meCalls = calls.filter((c) => c.path === '/api/menu').length;
    expect(meCalls).toBeGreaterThanOrEqual(2); // customer menu reloaded after saving

    const rv = screen.getByRole('article', { name: 'Red Velvet' });
    expect(within(rv).getByText(/Needs a price for 1½ kg/)).toBeTruthy();
    await user.click(within(rv).getByRole('switch', { name: 'Red Velvet on the menu' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/api/admin/cakes/8' && c.body?.active === false)).toBe(true));
    await user.click(within(rv).getByRole('switch', { name: 'Red Velvet is a new arrival' }));
    await waitFor(() => expect(calls.some((c) => c.path === '/api/admin/cakes/8' && c.body?.is_new === true)).toBe(true));
  });

  test("set today's stock for a limited-stock weight", async () => {
    const calls = server();
    const user = userEvent.setup();
    open('/admin/menu');
    const rv = await screen.findByRole('article', { name: 'Red Velvet' });
    await user.type(within(rv).getByLabelText('Red Velvet stock ½ kg'), '3');
    await user.click(within(rv).getByRole('button', { name: 'Set' }));
    expect(await within(rv).findByText('Stock saved.')).toBeTruthy();
    expect(calls.find((c) => c.path === '/api/admin/stock').body).toEqual({ cake_id: 8, weight_kg: 0.5, qty: 3 });
  });

  test('add a cake', async () => {
    const calls = server();
    const user = userEvent.setup();
    open('/admin/menu');
    await screen.findByRole('article', { name: 'Black Forest' });
    await user.click(screen.getAllByRole('button', { name: 'Add cake' })[1]); // Signature
    const form = screen.getByRole('form', { name: 'New Signature Cakes' });
    await user.type(within(form).getByLabelText('Name'), 'Rasmalai Cake');
    await user.type(within(form).getByLabelText('Price ½ kg'), '700');
    await user.type(within(form).getByLabelText('Price 1 kg'), '1400');
    await user.type(within(form).getByLabelText('Price 1½ kg'), '2100');
    await user.click(within(form).getByRole('button', { name: 'Add cake' }));
    await waitFor(() => expect(calls.find((c) => c.method === 'POST' && c.path === '/api/admin/cakes')).toBeTruthy());
    expect(calls.find((c) => c.path === '/api/admin/cakes' && c.method === 'POST').body)
      .toMatchObject({ type: 'SIGNATURE', name: 'Rasmalai Cake', prices: { 0.5: 700, 1: 1400, 1.5: 2100 } });
  });
});

describe('settings', () => {
  test('typing keeps focus; only changed settings are sent; server errors are shown', async () => {
    const calls = server({ 'PATCH /api/admin/settings': (c) => (c.body.advance_percent > 100
      ? [{ error: 'Some settings are not valid', fields: { advance_percent: '0-100' } }, 400]
      : [{ settings: { ...SETTINGS, ...c.body } }, 200]) });
    const user = userEvent.setup();
    open('/admin/settings');
    const rate = await screen.findByLabelText('Price per kg');
    await user.clear(rate);
    await user.type(rate, '850');
    expect(rate.value).toBe('850'); // all three digits landed in the same field
    await user.click(screen.getByLabelText('Sun'));
    await user.click(screen.getByRole('button', { name: 'Save 2 changes' }));
    expect(await screen.findByText(/Settings saved/)).toBeTruthy();
    const sent = calls.find((c) => c.method === 'PATCH').body;
    expect(Object.keys(sent).sort()).toEqual(['custom_cake', 'open_days']);
    expect(sent.custom_cake.price_per_kg).toBe(850);
    expect(sent.open_days).not.toContain('sun');

    const adv = screen.getByLabelText('Advance (%)');
    await user.clear(adv);
    await user.type(adv, '150');
    await user.click(screen.getByRole('button', { name: 'Save 1 change' }));
    expect(await screen.findByText('Some settings are not valid')).toBeTruthy();
    expect(screen.getByText('0-100')).toBeTruthy();
  });
});

describe('customers', () => {
  test('list, search, export link', async () => {
    const calls = server();
    const user = userEvent.setup();
    open('/admin/customers');
    expect(await screen.findByText('Priya')).toBeTruthy();
    expect(screen.getByText('3 (2 active)')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'TCS-261201-001' }).getAttribute('href')).toBe('/admin/orders/TCS-261201-001');
    expect(screen.getByRole('link', { name: 'Export to Excel' }).getAttribute('href')).toBe('/api/admin/customers.xlsx');
    await user.type(screen.getByLabelText('Search customers'), '98765{Enter}');
    await waitFor(() => expect(calls.filter((c) => c.path === '/api/admin/customers').at(-1).query).toEqual({ q: '98765' }));
  });
});
