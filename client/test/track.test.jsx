import { describe, expect, test, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BrowserRouter } from 'react-router';
import App from '../src/App.jsx';
import { ShopDataProvider } from '../src/context/ShopData.jsx';
import { menu, shop } from './fixtures.js';

vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn(async (text) => `data:image/png;qr,${encodeURIComponent(text)}`) } }));

const SHOP = { ...shop, payment: { upi_id: 'testcakes@upi', upi_name: 'Test Cake Studio', currency: 'INR' } };
const AVAIL = { earliest: { readiness: 'IN_SHOP', date: '2026-12-02', time: '10:00' }, days: [{ date: '2026-12-02', slots: ['10:00', '18:00', '19:30'] }] };
const TRACKED = {
  serial: 'TCS-261201-001', status: 'CONFIRMED', booked_at: '2026-12-01T04:30:00.000Z', customer_name: 'Priya',
  occasion_code: 'BIRTHDAY', cake_type_code: 'REGULAR', cake_id: 1, remarks: null, fulfilment: 'PICKUP', payment_screenshot: false,
  occasion: 'Birthday', cake_name: 'Black Forest', cake_type: 'Regular Cakes', weight_kg: 1, delivery_date: '2026-12-02', delivery_time: '18:00',
  fulfilment_label: 'Pickup from shop', message_on_cake: 'Happy Birthday',
  price: { cake_price: 900, delivery_charge: 0, total: 900, total_is_final: true, advance: 450, advance_paid: true, balance: 450, refund_amount: null },
  rules: { cancel_window_hours: 3, cancel_until: '2026-12-01T07:30:00.000Z', within_window: true },
  can_request_change: true, pending_request: null, last_request: null,
  receipt_url: '/receipt/TCS-261201-001?k=secret', rebooked_to: null, whatsapp_url: 'https://wa.me/919000000000?text=Hello',
};

function server(handlers = {}) {
  const calls = [];
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, opts = {}) => {
    const u = new URL(String(url), 'http://x');
    const call = { path: u.pathname, query: Object.fromEntries(u.searchParams), method: opts.method ?? 'GET', body: opts.body };
    calls.push(call);
    if (handlers[u.pathname]) {
      const [b, s] = handlers[u.pathname](call);
      return json(b, s);
    }
    if (u.pathname === '/api/shop') return json(SHOP);
    if (u.pathname === '/api/menu') return json(menu);
    if (u.pathname === '/api/availability') return json(AVAIL);
    return json({ error: 'Not found' }, 404);
  });
  return calls;
}
function open(path) {
  window.history.replaceState({ idx: 0 }, '', path);
  render(<BrowserRouter><ShopDataProvider><App /></ShopDataProvider></BrowserRouter>);
}
async function find(user, serial = 'tcs-261201-001', mobile = '9876543210') {
  await user.type(await screen.findByLabelText('Booking number'), serial);
  await user.type(screen.getByLabelText('Mobile number'), mobile);
  await user.click(screen.getByRole('button', { name: 'Find my booking' }));
}

describe('track / change order', () => {
  test('checks the form, then shows the booking with status, payment and receipt link', async () => {
    const calls = server({ '/api/track': () => [TRACKED, 200] });
    const user = userEvent.setup();
    open('/track');
    await user.click(await screen.findByRole('button', { name: 'Find my booking' }));
    expect(screen.getByText('Enter your booking number')).toBeTruthy();
    await find(user);
    expect(await screen.findByRole('heading', { name: 'TCS-261201-001' })).toBeTruthy();
    expect(screen.getAllByText('Confirmed').length).toBe(2); // badge + progress step
    expect(screen.getByText('₹450 (paid ✓)')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'View receipt' }).getAttribute('href')).toBe('/receipt/TCS-261201-001?k=secret');
    const post = calls.find((c) => c.path === '/api/track');
    expect(post.method).toBe('POST');
    expect(JSON.parse(post.body)).toEqual({ serial: 'tcs-261201-001', mobile: '9876543210' }); // never in the URL
    expect(post.query).toEqual({});
  });

  test('not found -> message', async () => {
    server({ '/api/track': () => [{ error: 'No booking found with this booking number and mobile number' }, 404] });
    const user = userEvent.setup();
    open('/track');
    await find(user);
    expect(await screen.findByText('No booking found with this booking number and mobile number')).toBeTruthy();
  });

  test('cancel request inside the window', async () => {
    let tracked = TRACKED;
    const calls = server({
      '/api/track': () => [tracked, 200],
      '/api/track/request': () => {
        tracked = { ...TRACKED, can_request_change: false, pending_request: { id: 1, kind: 'CANCEL' } };
        return [{ message: 'Your request has been sent to the shop. We will confirm on WhatsApp shortly.' }, 201];
      },
    });
    const user = userEvent.setup();
    open('/track');
    await find(user);
    await user.click(await screen.findByRole('button', { name: 'Cancel booking' }));
    await user.type(screen.getByLabelText(/Reason/), 'Plans changed');
    await user.click(screen.getByRole('button', { name: 'Request cancellation' }));
    expect(await screen.findByText(/Your request has been sent to the shop/)).toBeTruthy();
    expect(screen.getByText(/Your cancellation request is waiting for the shop/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel booking' })).toBeNull();
    expect(JSON.parse(calls.find((c) => c.path === '/api/track/request').body))
      .toEqual({ serial: 'TCS-261201-001', mobile: '9876543210', kind: 'CANCEL', reason: 'Plans changed' });
  });

  test('change request: only changed fields are sent; slots come from the booking rules', async () => {
    const calls = server({ '/api/track': () => [TRACKED, 200], '/api/track/request': () => [{ message: 'Sent!' }, 201] });
    const user = userEvent.setup();
    open('/track');
    await find(user);
    await user.click(await screen.findByRole('button', { name: 'Change booking' }));
    await user.click(screen.getByRole('button', { name: 'Send change request' }));
    expect(screen.getByText('Nothing has changed yet')).toBeTruthy();
    await user.selectOptions(screen.getByLabelText('Cake'), '3'); // Pineapple, only ½ kg -> weight follows
    expect(screen.getByLabelText('Weight').value).toBe('0.5');
    await user.click(await screen.findByRole('button', { name: 'Delivery time: 6:00 PM' })); // time box -> clock (PM)
    await user.click(screen.getByRole('button', { name: '7 PM' }));                            // only 7:30 that hour
    await user.click(screen.getByRole('button', { name: 'Send change request' }));
    expect(await screen.findByText('Sent!')).toBeTruthy();
    expect(JSON.parse(calls.find((c) => c.path === '/api/track/request').body).changes)
      .toEqual({ cake_type: 'REGULAR', cake_id: 3, weight_kg: 0.5, delivery_date: '2026-12-02', delivery_time: '19:30' });
    expect(calls.filter((c) => c.path === '/api/availability').at(-1).query).toEqual({ type: 'REGULAR', cake_id: '3', weight: '0.5' });
  });

  test('after the window: WhatsApp instead of online changes', async () => {
    server({ '/api/track': () => [{ ...TRACKED, can_request_change: false, rules: { ...TRACKED.rules, within_window: false } }, 200] });
    const user = userEvent.setup();
    open('/track');
    await find(user);
    expect(await screen.findByText(/Online changes are only possible within 3 hours/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /^Chat with us$/ }).getAttribute('href')).toBe('https://wa.me/919000000000?text=Hello');
    expect(screen.queryByRole('button', { name: 'Change booking' })).toBeNull();
  });
});

const RECEIPT = {
  shop: { name: 'Test Cake Studio', address: '1 Test Street', phone: '+91 90000 00000', whatsapp: '919000000000', hours: shop.hours },
  serial: 'TCS-261201-001', status: 'CONFIRMED', booked_at: '2026-12-01T04:30:00.000Z', customer_name: 'Priya', mobile: '9876543210',
  occasion: 'Birthday', cake_name: 'Black Forest', cake_type: 'Regular Cakes', weight_kg: 2, included: 'Chocolate sponge, cherries',
  custom: null, message_on_cake: 'Happy Birthday', delivery_date: '2026-12-02', delivery_time: '18:00', fulfilment: 'DELIVERY',
  fulfilment_label: 'Home delivery (up to 3 km)', address: '12 Anna Nagar', landmark: 'Near temple',
  price: { cake_price: 1800, delivery_charge: 50, total: 1850, total_is_final: true, advance: 925, advance_paid: false, balance: 1850, refund_amount: null },
  rules: { cancel_window_hours: 3, cancel_until: '2026-12-01T07:30:00.000Z', within_window: false },
  rebooked_to: null, payment_screenshot: false, whatsapp_url: 'https://wa.me/919000000000?text=x',
};

describe('track page: print button', () => {
  test('a printer icon prints the page', async () => {
    server({ '/api/track': () => [TRACKED, 200] });
    window.print = vi.fn();
    const user = userEvent.setup();
    open('/track');
    await user.click(await screen.findByRole('button', { name: 'Print' }));
    expect(window.print).toHaveBeenCalledOnce();
  });
});

describe('receipt page', () => {
  test('wrong link -> not found', async () => {
    server({ '/api/receipt/TCS-261201-001': () => [{ error: 'Receipt not found' }, 404] });
    open('/receipt/TCS-261201-001?k=nope');
    expect(await screen.findByText(/Receipt not found. Please open the link we sent you/)).toBeTruthy();
  });

  test("the shop's preview link is passed on (not counted as opened)", async () => {
    const calls = server({ '/api/receipt/TCS-261201-001': () => [RECEIPT, 200] });
    open('/receipt/TCS-261201-001?k=secret&preview=1');
    expect(await screen.findByText('Welcome & Thank you')).toBeTruthy();
    expect(calls.find((c) => c.path === '/api/receipt/TCS-261201-001').query).toEqual({ k: 'secret', preview: '1' });
  });

  test('all receipt details, Print, UPI QR with the advance, payment screenshot upload', async () => {
    const calls = server({
      '/api/receipt/TCS-261201-001': () => [RECEIPT, 200],
      '/api/receipt/TCS-261201-001/payment': () => [{ message: 'Thank you! We will check your payment and confirm on WhatsApp.' }, 201],
    });
    window.print = vi.fn();
    const user = userEvent.setup();
    open('/receipt/TCS-261201-001?k=secret');
    expect(await screen.findByText('Welcome & Thank you')).toBeTruthy();
    expect(calls.find((c) => c.path === '/api/receipt/TCS-261201-001').query).toEqual({ k: 'secret' });
    const article = screen.getByRole('article');
    for (const t of ['Priya', '9876543210', 'Birthday', 'Black Forest', 'Regular Cakes', '2 kg', 'Chocolate sponge, cherries', 'Happy Birthday',
      'Wed, 2 Dec 2026, 6:00 PM', '12 Anna Nagar (Landmark: Near temple)', '₹925 (not paid yet)', 'Show this receipt at pickup.']) {
      expect(within(article).getByText(t)).toBeTruthy();
    }
    expect(within(article).getAllByText('₹1,850').length).toBe(2); // total + balance (nothing paid yet)
    expect(screen.getByTestId('receipt-serial').textContent).toBe('TCS-261201-001');
    await user.click(screen.getByRole('button', { name: 'Print' }));
    expect(window.print).toHaveBeenCalled();

    const qr = await screen.findByAltText('UPI QR code for testcakes@upi');
    expect(decodeURIComponent(qr.getAttribute('src'))).toContain('upi://pay?pa=testcakes%40upi&pn=Test%20Cake%20Studio&cu=INR&am=925.00&tn=TCS-261201-001');
    expect(screen.getByRole('link', { name: 'Pay with UPI app' }).getAttribute('href')).toMatch(/^upi:\/\/pay\?/);

    await user.upload(screen.getByLabelText('Attach payment screenshot'), new File(['img'], 'pay.png', { type: 'image/png' }));
    expect(await screen.findByText(/We will check your payment/)).toBeTruthy();
    const up = calls.find((c) => c.path === '/api/receipt/TCS-261201-001/payment');
    expect(up.query).toEqual({ k: 'secret' });
    expect(up.body.get('screenshot').name).toBe('pay.png');
  });

  test('demo UPI: clearly marked, no pay button, no upload', async () => {
    server({ '/api/receipt/TCS-261201-001': () => [RECEIPT, 200], '/api/shop': () => [{ ...SHOP, payment: { ...SHOP.payment, upi_id: 'x@demo', demo: true } }, 200] });
    open('/receipt/TCS-261201-001?k=secret');
    expect(await screen.findByText(/DEMO – online payment is not active yet/)).toBeTruthy();
    expect(await screen.findByAltText('Demo UPI QR code (not for payment)')).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Pay with UPI app' })).toBeNull();
    expect(screen.queryByLabelText('Attach payment screenshot')).toBeNull();
  });

  test('no UPI box once the advance is paid', async () => {
    server({ '/api/receipt/TCS-261201-001': () => [{ ...RECEIPT, price: { ...RECEIPT.price, advance_paid: true, balance: 925 } }, 200] });
    open('/receipt/TCS-261201-001?k=secret');
    expect(await screen.findByText('₹925 (paid ✓)')).toBeTruthy();
    expect(screen.queryByText(/Pay the advance by UPI/)).toBeNull();
  });
});
