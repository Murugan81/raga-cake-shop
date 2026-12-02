import { describe, expect, test, vi } from 'vitest';
import { render, screen, within, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router';
import App from '../src/App.jsx';
import { ShopDataProvider } from '../src/context/ShopData.jsx';
import { menu, shop } from './fixtures.js';

const ORDER = {
  serial: 'TCS-261201-001', status: 'PENDING', booked_at: '2026-12-01T04:30:00.000Z', occasion: 'BIRTHDAY', occasion_other: null,
  cake_type: 'REGULAR', cake_id: 1, cake_name: 'Black Forest', weight_kg: 1, from_shop_stock: false, custom: null,
  customer_name: 'Priya', mobile: '9876543210', delivery_date: '2026-12-02', delivery_time: '18:00', fulfilment: 'DELIVERY',
  address: '12 Anna Nagar', landmark: null, distance_band: 'NEAR', message_on_cake: 'Happy Birthday', remarks: null,
  cake_price: 900, delivery_charge: 150, est_total: 1050, final_total: null, advance_amount: null, advance_paid: false, balance: null,
  admin_notes: null, refund_amount: null, cancel_reason: null, rebooked_from: null, rebooked_to: null,
  receipt_url: '/receipt/TCS-261201-001?k=secret', receipt_link: 'https://test.example.com/receipt/TCS-261201-001?k=secret',
  whatsapp_receipt_url: 'https://wa.me/919876543210?text=receipt', payment_screenshot_url: null,
  history: [{ at: '2026-12-01T04:30:00.000Z', actor: 'CUSTOMER', action: 'CREATED', changes: { status: [null, 'PENDING'] } }],
  change_requests: [],
};
const LIST = {
  orders: [{ serial: 'TCS-261201-001', status: 'PENDING', customer_name: 'Priya', mobile: '9876543210', cake_name: 'Black Forest', weight_kg: 1,
    delivery_date: '2026-12-02', delivery_time: '18:00', fulfilment: 'DELIVERY', est_total: 1050, final_total: null, advance_paid: false }],
  total: 1, page: 1, per_page: 50, counts: { PENDING: 1, CONFIRMED: 4, READY: 0, DELIVERED: 2, CANCELLED: 0, REBOOKED: 0 },
};

function server({ loggedIn = true, order = ORDER, requests = [], extra = {} } = {}) {
  const calls = [];
  let session = loggedIn;
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
    const u = new URL(String(url), 'http://x');
    const body = opts.body ? JSON.parse(opts.body) : undefined;
    const call = { path: u.pathname, query: Object.fromEntries(u.searchParams), method: opts.method ?? 'GET', body, headers: opts.headers ?? {} };
    calls.push(call);
    const key = `${call.method} ${u.pathname}`;
    if (extra[key]) { const [b, s] = extra[key](call); return json(b, s); }
    if (u.pathname === '/api/shop') return json(shop);
    if (u.pathname === '/api/menu') return json(menu);
    if (u.pathname === '/api/admin/login') {
      if (body.password !== 'right-password') return json({ error: 'Wrong username or password' }, 401);
      session = true;
      return json({ user: body.username });
    }
    if (u.pathname === '/api/admin/logout') { session = false; return json({ ok: true }); }
    if (!session && u.pathname.startsWith('/api/admin')) return json({ error: 'Please log in' }, 401);
    if (u.pathname === '/api/admin/me') return json({ user: 'owner', expires_at: '2026-12-02T00:00:00Z' });
    if (u.pathname === '/api/admin/orders') return json(LIST);
    if (u.pathname === '/api/admin/change-requests') return json({ requests });
    if (u.pathname === `/api/admin/orders/${order.serial}`) {
      if (call.method === 'PATCH') return json({ ...order, ...body });
      return json(order);
    }
    if (u.pathname.endsWith('/confirm')) return json({ ...order, status: 'CONFIRMED', final_total: body.final_total, advance_amount: body.advance_amount ?? 525, advance_paid: body.advance_paid });
    if (u.pathname.endsWith('/status')) return json({ ...order, status: body.status });
    if (u.pathname.endsWith('/receipt')) return json({ ...order, receipt_state: { SENT: 'SENT', RECEIVED: 'RECEIVED', NOT_RECEIVED: 'OPENED' }[body.mark] });
    if (u.pathname.endsWith('/cancel')) return json({ ...order, status: 'CANCELLED', cancel_reason: body.reason ?? null });
    if (u.pathname.endsWith('/rebook')) return json({ ...order, serial: 'TCS-261201-002', rebooked_from: order.serial }, 201);
    return json({ error: 'Not found' }, 404);
  });
  return calls;
}
function open(path) {
  window.history.replaceState({ idx: 0 }, '', path);
  render(<BrowserRouter><ShopDataProvider><App /></ShopDataProvider></BrowserRouter>);
}

describe('admin login', () => {
  test('not logged in -> login page; wrong password message; then back to where the admin was going', async () => {
    const calls = server({ loggedIn: false });
    const user = userEvent.setup();
    open('/admin/requests');
    await screen.findByRole('button', { name: 'Sign in' });
    expect(window.location.pathname).toBe('/admin/login');
    expect(new URLSearchParams(window.location.search).get('next')).toBe('/admin/requests');
    await user.type(screen.getByLabelText('Username'), 'owner');
    await user.type(screen.getByLabelText('Password'), 'nope');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Wrong username or password')).toBeTruthy();
    expect(screen.getByLabelText('Password').value).toBe('');
    await user.type(screen.getByLabelText('Password'), 'right-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('heading', { name: 'Change requests' })).toBeTruthy();
    const login = calls.find((c) => c.path === '/api/admin/login');
    expect(login.headers['X-Requested-With']).toBe('shop-admin');
  });

  test('a ?next= outside the admin area is ignored', async () => {
    server({ loggedIn: false });
    const user = userEvent.setup();
    open('/admin/login?next=https://evil.example');
    await user.type(await screen.findByLabelText('Username'), 'owner');
    await user.type(screen.getByLabelText('Password'), 'right-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    await screen.findByRole('heading', { name: 'Orders' });
    expect(window.location.pathname).toBe('/admin');
  });

  test('the footer of the shop links to the admin sign-in page', async () => {
    server({ loggedIn: false });
    const user = userEvent.setup();
    open('/');
    await user.click(await screen.findByRole('link', { name: 'Shop admin sign in' }));
    expect(await screen.findByText('Admin sign in')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeTruthy();
    expect(screen.getByRole('link', { name: '← Back to the shop' }).getAttribute('href')).toBe('/');
  });

  test('forgot password shows how to reset it', async () => {
    server({ loggedIn: false });
    const user = userEvent.setup();
    open('/admin/login');
    const link = await screen.findByRole('button', { name: 'Forgot password?' });
    expect(screen.queryByText('Reset the admin password')).toBeNull();
    await user.click(link);
    expect(link.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Reset the admin password')).toBeTruthy();
    expect(screen.getByText('npm run hash-password')).toBeTruthy();
  });

  test('log out', async () => {
    server();
    const user = userEvent.setup();
    open('/admin');
    await user.click(await screen.findByRole('button', { name: 'Log out' }));
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeTruthy();
  });
});

describe('order list', () => {
  test('rows, status counts, filters in the URL, Excel download', async () => {
    const calls = server({ requests: [{ id: 1 }] });
    const user = userEvent.setup();
    open('/admin');
    const row = await screen.findByRole('link', { name: /TCS-261201-001/ });
    expect(within(row).getByText(/₹1,050 \(est\.\)/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'All (7)' })).toBeTruthy();
    expect(screen.getByLabelText('1 waiting')).toBeTruthy(); // pending change requests badge
    expect(screen.getByRole('link', { name: 'Download Excel' }).getAttribute('href')).toBe('/api/admin/excel');

    await user.click(screen.getByRole('button', { name: /Confirmed \(4\)/ }));
    await waitFor(() => expect(calls.at(-1).query).toEqual({ status: 'CONFIRMED' }));
    await user.click(screen.getByRole('button', { name: 'Tomorrow' }));
    await waitFor(() => expect(calls.filter((c) => c.path === '/api/admin/orders').at(-1).query.status).toBe('CONFIRMED'));
    const q = calls.filter((c) => c.path === '/api/admin/orders').at(-1).query;
    expect(q.from).toBe(q.to);
    await user.type(screen.getByLabelText('Search'), 'Priya{Enter}');
    await waitFor(() => expect(calls.filter((c) => c.path === '/api/admin/orders').at(-1).query.q).toBe('Priya'));
  });
});

describe('order details', () => {
  test('confirm: final = cake + delivery, advance 50% by default, paid checkbox', async () => {
    const calls = server();
    const user = userEvent.setup();
    open('/admin/orders/TCS-261201-001');
    await user.click(await screen.findByRole('button', { name: 'Confirm order' }));
    const form = screen.getByRole('heading', { name: 'Confirm order' }).closest('form');
    expect(within(form).getByLabelText(/Final total/).value).toBe('1050');
    expect(within(form).getByLabelText(/Advance \(default 50%\)/).getAttribute('placeholder')).toBe('525');
    await user.selectOptions(within(form).getByLabelText(/Distance/), 'FAR'); // admin corrects the band
    expect(within(form).getByLabelText(/Final total/).value).toBe('1150');
    await user.click(within(form).getByLabelText('Advance received'));
    await user.click(within(form).getByRole('button', { name: 'Confirm' }));
    expect(await screen.findByText(/Order confirmed. Now send the receipt/)).toBeTruthy();
    const post = calls.find((c) => c.path.endsWith('/confirm'));
    expect(post.body).toEqual({ final_total: 1150, advance_paid: true, distance_band: 'FAR' });
    expect(post.headers['X-Requested-With']).toBe('shop-admin');
  });

  test('send receipt on WhatsApp; history; status buttons follow the status', async () => {
    const calls = server({ order: { ...ORDER, status: 'CONFIRMED', final_total: 1050, advance_amount: 525, advance_paid: true, balance: 525 } });
    const user = userEvent.setup();
    open('/admin/orders/TCS-261201-001');
    expect((await screen.findByRole('link', { name: /Send receipt on WhatsApp/ })).getAttribute('href')).toBe('https://wa.me/919876543210?text=receipt');
    expect(within(screen.getByRole('heading', { name: 'History' }).parentElement).getByText('Booked')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Confirm order' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Mark ready' }));
    expect(await screen.findByText('Marked as ready.')).toBeTruthy();
    expect(calls.find((c) => c.path.endsWith('/status')).body).toEqual({ status: 'READY' });
  });

  test('receipt: sending marks it sent; green when opened; shop marks received; preview link', async () => {
    const calls = server({ order: { ...ORDER, status: 'CONFIRMED', receipt_state: 'NOT_SENT' } });
    const user = userEvent.setup();
    open('/admin/orders/TCS-261201-001');
    const send = await screen.findByRole('link', { name: /Send receipt on WhatsApp/ });
    expect(screen.getAllByText('Receipt not sent').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'Open receipt' }).getAttribute('href')).toBe('/receipt/TCS-261201-001?k=secret&preview=1');
    send.addEventListener('click', (e) => e.preventDefault()); // jsdom can't open WhatsApp
    await user.click(send);
    expect(await screen.findByText(/Receipt marked as sent/)).toBeTruthy();
    expect(screen.getAllByText('Receipt sent').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: '✓ Customer received it' }));
    expect(await screen.findByText('Marked: customer received the receipt.')).toBeTruthy();
    expect(screen.getAllByText('✓✓ Customer received').length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Undo "customer received"' }));
    expect((await screen.findAllByText('✓ Customer opened receipt')).length).toBeGreaterThan(0);
    expect(calls.filter((c) => c.path.endsWith('/receipt')).map((c) => c.body.mark)).toEqual(['SENT', 'RECEIVED', 'NOT_RECEIVED']);
  });

  test('order list shows the receipt badge once sent', async () => {
    server();
    LIST.orders[0].receipt_state = 'OPENED';
    try {
      open('/admin');
      const row = await screen.findByRole('link', { name: /TCS-261201-001/ });
      expect(within(row).getByText('✓ Customer opened receipt')).toBeTruthy();
    } finally {
      delete LIST.orders[0].receipt_state;
    }
  });

  test('edit sends only changed fields', async () => {
    const calls = server();
    const user = userEvent.setup();
    open('/admin/orders/TCS-261201-001');
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    const form = screen.getByRole('heading', { name: 'Edit order' }).closest('form');
    await user.click(within(form).getByRole('button', { name: 'Save changes' }));
    expect(await within(form).findByText('Nothing has changed')).toBeTruthy();
    await user.clear(within(form).getByLabelText('Message on cake'));
    await user.type(within(form).getByLabelText('Message on cake'), 'Happy 5th Birthday');
    await user.selectOptions(within(form).getByLabelText('Delivery time'), '19:30');
    await user.click(within(form).getByRole('button', { name: 'Save changes' }));
    expect(await screen.findByText('Changes saved.')).toBeTruthy();
    expect(calls.find((c) => c.method === 'PATCH').body).toEqual({ delivery_time: '19:30', message_on_cake: 'Happy 5th Birthday' });
  });

  test('cancel with reason; rebook goes to the new order', async () => {
    const calls = server();
    const user = userEvent.setup();
    open('/admin/orders/TCS-261201-001');
    await user.click(await screen.findByRole('button', { name: 'Cancel order' }));
    const form = screen.getByRole('heading', { name: 'Cancel order' }).closest('form');
    await user.type(within(form).getByLabelText('Reason'), 'Customer called');
    await user.click(within(form).getByRole('button', { name: 'Cancel order' }));
    expect(await screen.findByText('Order cancelled.')).toBeTruthy();
    expect(calls.find((c) => c.path.endsWith('/cancel')).body).toEqual({ reason: 'Customer called' });
  });

  test('rebook', async () => {
    const calls = server();
    const user = userEvent.setup();
    open('/admin/orders/TCS-261201-001');
    await user.click(await screen.findByRole('button', { name: 'Rebook' }));
    const form = screen.getByRole('heading', { name: 'Rebook as a new order' }).closest('form');
    await user.selectOptions(within(form).getByLabelText('Cake'), '3');
    await user.click(within(form).getByRole('button', { name: 'Create new booking' }));
    await waitFor(() => expect(window.location.pathname).toBe('/admin/orders/TCS-261201-002'));
    expect(calls.find((c) => c.path.endsWith('/rebook')).body).toEqual({ changes: { cake_type: 'REGULAR', cake_id: 3, weight_kg: 0.5 } });
  });
});

describe('change requests', () => {
  test('approve opens the order', async () => {
    const req = { id: 7, kind: 'CHANGE', status: 'PENDING', created_at: '2026-12-01T05:00:00.000Z', serial: 'TCS-261201-001', customer_name: 'Priya',
      details: { reason: null, changes: { delivery_time: '19:30', message_on_cake: 'Happy Birthday Amma' } } };
    const calls = server({ requests: [req], extra: { 'POST /api/admin/change-requests/7/approve': () => [{ ...ORDER, delivery_time: '19:30' }, 200] } });
    const user = userEvent.setup();
    open('/admin/requests');
    expect(await screen.findByText('Change request')).toBeTruthy();
    expect(screen.getByText('7:30 PM')).toBeTruthy();
    expect(screen.getByText('Happy Birthday Amma')).toBeTruthy();
    await user.type(screen.getByLabelText(/Note to the customer/), 'OK, done');
    await user.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(window.location.pathname).toBe('/admin/orders/TCS-261201-001'));
    expect(calls.find((c) => c.path.endsWith('/approve')).body).toEqual({ note: 'OK, done' });
  });
});
