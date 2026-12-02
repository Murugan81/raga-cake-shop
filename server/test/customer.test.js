import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-customer-'));
process.env.DATA_DIR = DATA;
delete process.env.PUBLIC_BASE_URL;
const { db } = await import('../src/db/index.js');
const { createOrder } = await import('../src/orders/create.js');
const { OrderError } = await import('../src/orders/common.js');
const A = await import('../src/orders/admin-actions.js');
const C = await import('../src/orders/customer.js');
const M = await import('../src/messages.js');
const { getSettings } = await import('../src/settings.js');
const { createApp } = await import('../src/app.js');

after(() => {
  db.close();
  fs.rmSync(DATA, { recursive: true, force: true });
});

const ist = (s) => new Date(`${s.replace(' ', 'T')}:00+05:30`);
const BOOKED = ist('2026-12-01 10:00');
const id = (name) => db.prepare('SELECT id FROM cakes WHERE name = ?').get(name).id;
const place = (o = {}, now = BOOKED) => createOrder(db, {
  occasion: 'BIRTHDAY', cake_type: 'REGULAR', cake_id: id('Black Forest'), weight_kg: 1, customer_name: 'Priya',
  mobile: '9876543210', delivery_date: '2026-12-01', delivery_time: '18:00', fulfilment: 'PICKUP', ...o,
}, [], now);
const row = (serial) => db.prepare('SELECT * FROM orders WHERE serial = ?').get(serial);
const token = (serial) => row(serial).receipt_token;
const rejects = (fn, status, check) => assert.throws(fn, (e) => {
  assert.ok(e instanceof OrderError, e.stack);
  assert.equal(e.status, status, e.message);
  if (check) check(e);
  return true;
});
const decode = (url) => new URL(url).searchParams.get('text'); // already decoded

describe('WhatsApp messages', () => {
  test('customer -> shop: full booking summary to the shop number', () => {
    const o = place({ occasion: 'OTHER', occasion_other: 'Anniversary', weight_kg: 2, delivery_date: '2026-12-02', delivery_time: '18:30',
      fulfilment: 'DELIVERY', address: '12 Anna Nagar', landmark: 'Near temple', distance_band: 'NEAR',
      message_on_cake: 'Happy 25th', remarks: 'Less sugar & cream' });
    assert.ok(o.whatsapp_url.startsWith('https://wa.me/919000000000?text='));
    const t = decode(o.whatsapp_url);
    for (const s of [`Booking no: *${o.serial}*`, 'Name: Priya', 'Mobile: 98765 43210', 'Occasion: Other Celebration: Anniversary',
      'Cake: Black Forest (Regular Cakes)', 'Weight: 2 kg', 'Message on cake: Happy 25th', 'Delivery: *Wed, 2 Dec 2026, 6:30 PM*',
      'Home delivery (up to 3 km)', 'Address: 12 Anna Nagar (Landmark: Near temple)', 'Remarks: Less sugar & cream',
      'Cake: ₹1,800', 'Delivery charge: ₹50', '*Estimated total: ₹1,850*', 'Advance (50%): ₹925',
      'Free cancel / change within 3 hours of booking (until Tue, 1 Dec 2026, 1:00 PM)']) {
      assert.ok(t.includes(s), `missing "${s}" in:\n${t}`);
    }
    assert.ok(o.whatsapp_url.includes('%26'), '& must be URL-encoded');
  });

  test('custom cake details appear in the summary', () => {
    const o = place({ cake_type: 'CUSTOM', cake_id: undefined, weight_kg: 1.5, delivery_date: '2026-12-03',
      custom: { flavour_ids: [id('Vanilla'), id('Red Velvet')], design: 'Unicorn', theme: 'Pink', tiers: 2, eggless: true } });
    const t = decode(o.whatsapp_url);
    for (const s of ['Flavours: Vanilla + Red Velvet', 'Design: Unicorn', 'Theme / colours: Pink', 'Tiers: 2', 'Eggless: Yes', 'Customize Cake']) {
      assert.ok(t.includes(s), `missing "${s}"`);
    }
  });

  test('shop -> customer: receipt with secret link, advance and balance, to the customer number', () => {
    const o = place({ weight_kg: 2, delivery_time: '19:00' });
    const a = A.confirmOrder(db, o.serial, { advance_paid: true }, { now: BOOKED });
    assert.ok(a.whatsapp_receipt_url.startsWith('https://wa.me/919876543210?text='));
    assert.equal(a.receipt_link, `https://test.example.com/receipt/${o.serial}?k=${token(o.serial)}`);
    const t = decode(a.whatsapp_receipt_url);
    for (const s of ['Welcome & Thank you, Priya!', `Booking no: *${o.serial}*`, 'Total: ₹1,800', 'Advance: ₹900 (paid ✅)',
      'Balance at handover: *₹900*', `Your receipt: ${a.receipt_link}`, 'Show this receipt at pickup.', 'paid amounts are not refunded']) {
      assert.ok(t.includes(s), `missing "${s}" in:\n${t}`);
    }
    assert.equal(a.receipt_text, t);
  });

  test('formatting helpers', () => {
    assert.equal(M.money(125000), '₹1,25,000'); // Indian grouping from locale en-IN
    assert.equal(M.time12('00:30'), '12:30 AM');
    assert.equal(M.time12('12:00'), '12:00 PM');
    assert.equal(M.dateLong('2027-01-01'), 'Fri, 1 Jan 2027');
    assert.equal(M.waLink('919000000000'), 'https://wa.me/919000000000');
  });
});

describe('receipt', () => {
  test('only with the right token; same 404 otherwise', () => {
    const o = place();
    const r = C.getReceipt(db, o.serial, token(o.serial), BOOKED);
    assert.equal(r.serial, o.serial);
    assert.equal(r.shop.name, 'Test Cake Studio');
    assert.equal(r.included, 'Chocolate sponge, whipped cream, cherries, chocolate shavings');
    assert.deepEqual([r.price.total, r.price.total_is_final, r.price.advance, r.price.balance], [900, false, 450, 900]);
    assert.equal(r.rules.within_window, true);
    for (const [s, k] of [[o.serial, 'wrong'], [o.serial, undefined], ['NOPE-1', token(o.serial)], [o.serial, 'x'.repeat(65)]]) {
      rejects(() => C.getReceipt(db, s, k), 404, (e) => assert.equal(e.message, 'Receipt not found'));
    }
  });
});

describe('track order', () => {
  test('serial + mobile (any common format); same 404 for wrong serial or mobile', () => {
    const o = place();
    const t = C.trackOrder(db, { serial: o.serial.toLowerCase(), mobile: '+91 98765-43210' }, ist('2026-12-01 11:00'));
    assert.deepEqual([t.serial, t.status, t.can_request_change, t.pending_request], [o.serial, 'PENDING', true, null]);
    assert.equal(t.receipt_url, `/receipt/${o.serial}?k=${token(o.serial)}`);
    for (const q of [{ serial: o.serial, mobile: '9876543211' }, { serial: 'TCS-000000-001', mobile: '9876543210' }, {}, { serial: o.serial }]) {
      rejects(() => C.trackOrder(db, q), 404, (e) => assert.equal(e.message, 'No booking found with this booking number and mobile number'));
    }
  });

  test('after the window: no online changes', () => {
    const o = place();
    assert.equal(C.trackOrder(db, { serial: o.serial, mobile: '9876543210' }, ist('2026-12-01 13:01')).can_request_change, false);
  });
});

describe('change requests from the customer', () => {
  const who = (o) => ({ serial: o.serial, mobile: '9876543210' });
  const T = ist('2026-12-01 11:00');

  test('cancel inside the window -> pending request, logged, admin approves with refund', () => {
    const o = place();
    A.confirmOrder(db, o.serial, { advance_paid: true }, { now: BOOKED });
    const r = C.requestChange(db, { ...who(o), kind: 'cancel', reason: 'Plans changed' }, T);
    assert.deepEqual([r.kind, r.status], ['CANCEL', 'PENDING']);
    const t = C.trackOrder(db, who(o), T);
    assert.equal(t.can_request_change, false);
    assert.equal(t.pending_request.kind, 'CANCEL');
    rejects(() => C.requestChange(db, { ...who(o), kind: 'CANCEL' }, T), 409); // one at a time
    const done = A.approveChangeRequest(db, r.request_id, {}, { now: ist('2026-12-02 09:30') });
    assert.deepEqual([done.status, done.refund_amount], ['CANCELLED', 450]);
    assert.equal(C.trackOrder(db, who(o), T).last_request.status, 'APPROVED');
    assert.deepEqual(A.getAdminOrder(db, o.serial).history.map((h) => h.action), ['CREATED', 'CONFIRMED', 'REQUEST', 'CANCELLED']);
  });

  test('outside the window -> 403 with a WhatsApp link', () => {
    const o = place();
    rejects(() => C.requestChange(db, { ...who(o), kind: 'CANCEL' }, ist('2026-12-01 13:01')), 403, (e) => {
      assert.match(e.message, /contact us on WhatsApp/);
      assert.ok(e.extra.whatsapp_url.startsWith('https://wa.me/919000000000'));
    });
  });

  test('change: checked with the customer booking rules (earliest time from now)', () => {
    const o = place();
    rejects(() => C.requestChange(db, { ...who(o), kind: 'CHANGE', changes: { weight_kg: 2, delivery_time: '12:00' } }, T), 400,
      (e) => assert.ok(e.fields.delivery_time)); // 2 kg needs 8 h
    rejects(() => C.requestChange(db, { ...who(o), kind: 'CHANGE', changes: { mobile: '9000000000' } }, T), 400);
    rejects(() => C.requestChange(db, { ...who(o), kind: 'CHANGE', changes: {} }, T), 400);
    rejects(() => C.requestChange(db, { ...who(o), kind: 'DELETE' }, T), 400);
    const r = C.requestChange(db, { ...who(o), kind: 'CHANGE', changes: { message_on_cake: 'Happy Birthday Amma', delivery_time: '19:30' } }, T);
    const req = A.listChangeRequests(db).find((x) => x.id === r.request_id);
    assert.deepEqual(req.details.changes, { message_on_cake: 'Happy Birthday Amma', delivery_time: '19:30' });
    const done = A.approveChangeRequest(db, r.request_id, {}, { now: T });
    assert.deepEqual([done.message_on_cake, done.delivery_time], ['Happy Birthday Amma', '19:30']);
  });

  test('rebook request -> new order after approval', () => {
    const o = place();
    const r = C.requestChange(db, { ...who(o), kind: 'REBOOK', changes: { delivery_date: '2026-12-06', cake_id: id('Pineapple') } }, T);
    const n = A.approveChangeRequest(db, r.request_id, {}, { now: T });
    assert.deepEqual([n.rebooked_from, n.cake_name, n.delivery_date], [o.serial, 'Pineapple', '2026-12-06']);
    const t = C.trackOrder(db, who(o), T);
    assert.deepEqual([t.status, t.rebooked_to, t.can_request_change], ['REBOOKED', n.serial, false]);
  });

  test('finished orders cannot be changed', () => {
    const o = place();
    A.cancelOrder(db, o.serial, {}, { now: T });
    rejects(() => C.requestChange(db, { ...who(o), kind: 'CHANGE', changes: { remarks: 'x' } }, T), 409);
  });
});

describe('receipt tracking (sent / opened / received)', () => {
  const t = (m) => new Date(BOOKED.getTime() + m * 60_000);
  test('opened only counts after the latest send; shop preview never counts', () => {
    const o = place();
    const state = () => A.getAdminOrder(db, o.serial).receipt_state;
    assert.equal(state(), 'NOT_SENT');
    C.getReceipt(db, o.serial, token(o.serial), t(1));                    // opened from the thank-you page, before sending
    assert.equal(state(), 'NOT_SENT');
    assert.equal(A.markReceipt(db, o.serial, 'SENT', t(2)).receipt_state, 'SENT');
    C.getReceipt(db, o.serial, token(o.serial), t(3), { track: false });  // shop's own preview
    assert.equal(state(), 'SENT');
    C.getReceipt(db, o.serial, token(o.serial), t(4));
    assert.equal(state(), 'OPENED');
    assert.equal(row(o.serial).receipt_viewed_at, t(4).toISOString());
    C.getReceipt(db, o.serial, token(o.serial), t(5));                    // later views don't write again
    assert.equal(row(o.serial).receipt_viewed_at, t(4).toISOString());
    assert.equal(A.markReceipt(db, o.serial, 'RECEIVED', t(6)).receipt_state, 'RECEIVED');
    assert.equal(A.markReceipt(db, o.serial, 'SENT', t(7)).receipt_state, 'SENT'); // re-sent: starts again
    C.getReceipt(db, o.serial, token(o.serial), t(8));
    assert.equal(state(), 'OPENED');
    assert.equal(A.markReceipt(db, o.serial, 'RECEIVED', t(9)).receipt_state, 'RECEIVED');
    assert.equal(A.markReceipt(db, o.serial, 'NOT_RECEIVED', t(10)).receipt_state, 'OPENED');
    const actions = db.prepare('SELECT action FROM order_history WHERE order_id = ? ORDER BY id').all(row(o.serial).id).map((h) => h.action);
    assert.deepEqual(actions.filter((a) => a.startsWith('RECEIPT_')),
      ['RECEIPT_SENT', 'RECEIPT_RECEIVED', 'RECEIPT_SENT', 'RECEIPT_RECEIVED', 'RECEIPT_NOT_RECEIVED']);
    rejects(() => A.markReceipt(db, o.serial, 'LOST'), 400);
    rejects(() => A.markReceipt(db, 'NOPE-1', 'SENT'), 404);
  });

  test('marked received without a send (receipt given another way) is still received', () => {
    const o = place();
    assert.equal(A.markReceipt(db, o.serial, 'RECEIVED', t(1)).receipt_state, 'RECEIVED');
  });
});

describe('HTTP', () => {
  let server, url;
  before(async () => {
    server = createApp(db).listen(0);
    await new Promise((r) => server.once('listening', r));
    url = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => server.close());
  const post = (p, body) => fetch(`${url}${p}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  test('receipt API: token required, never cached or indexed', async () => {
    const o = place({ delivery_date: '2026-12-20' }, new Date());
    const ok = await fetch(`${url}/api/receipt/${o.serial}?k=${token(o.serial)}`);
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('cache-control'), 'no-store');
    assert.equal(ok.headers.get('x-robots-tag'), 'noindex');
    assert.equal((await fetch(`${url}/api/receipt/${o.serial}?k=nope`)).status, 404);
    assert.equal((await fetch(`${url}/api/receipt/${o.serial}`)).status, 404);
    assert.equal((await fetch(`${url}/api/receipt/${o.serial}?k=a&k=b`)).status, 404);
  });

  test('receipt API: preview=1 (shop) does not count as opened', async () => {
    const o = place({ delivery_date: '2026-12-20' }, new Date());
    A.markReceipt(db, o.serial, 'SENT', new Date(Date.now() - 1000));
    assert.equal((await fetch(`${url}/api/receipt/${o.serial}?k=${token(o.serial)}&preview=1`)).status, 200);
    assert.equal(row(o.serial).receipt_viewed_at, null);
    assert.equal((await fetch(`${url}/api/receipt/${o.serial}?k=${token(o.serial)}`)).status, 200);
    assert.ok(row(o.serial).receipt_viewed_at);
  });

  test('booking response carries the WhatsApp button link', async () => {
    const av = await (await fetch(`${url}/api/availability?type=REGULAR&cake_id=${id('Vanilla')}&weight=1`)).json();
    const r = await post('/api/orders', { occasion: 'BIRTHDAY', cake_type: 'REGULAR', cake_id: id('Vanilla'), weight_kg: 1, customer_name: 'Kavi',
      mobile: '9123456789', delivery_date: av.days[0].date, delivery_time: av.days[0].slots[0], fulfilment: 'PICKUP' });
    const o = await r.json();
    assert.ok(o.whatsapp_url.startsWith('https://wa.me/919000000000?text='));
    assert.ok(o.chat_url.startsWith('https://wa.me/919000000000?text='));
  });

  test('track + request over HTTP (POST, so the mobile is never in a URL)', async () => {
    const o = place({ delivery_date: '2026-12-20' }, new Date());
    const t = await post('/api/track', { serial: o.serial, mobile: '9876543210' });
    assert.equal(t.status, 200);
    assert.equal((await t.json()).can_request_change, true);
    const r = await post('/api/track/request', { serial: o.serial, mobile: '9876543210', kind: 'CANCEL' });
    assert.equal(r.status, 201);
    assert.equal((await post('/api/track', { serial: o.serial, mobile: '9000000000' })).status, 404);
    assert.equal((await fetch(`${url}/api/track`)).status, 404); // no GET
  });

  test('guessing is rate-limited', async () => {
    let status;
    for (let i = 0; i < 25 && status !== 429; i++) status = (await post('/api/track', { serial: `TCS-000000-${i}`, mobile: '9876543210' })).status;
    assert.equal(status, 429);
  });
});

describe('payment screenshot (via the receipt link)', () => {
  let server, url;
  before(async () => {
    server = createApp(db).listen(0);
    await new Promise((r) => server.once('listening', r));
    url = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => server.close());
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]);
  const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100)]);
  const upload = (serial, k, data, name = 'pay.png') => {
    const fd = new FormData();
    if (data) fd.append('screenshot', new Blob([data]), name);
    return fetch(`${url}/api/receipt/${serial}/payment?k=${k}`, { method: 'POST', body: fd });
  };
  const files = () => (fs.existsSync(path.join(DATA, 'uploads/payments')) ? fs.readdirSync(path.join(DATA, 'uploads/payments')) : []);

  test('saved, logged, replaced (old file removed), shown to the admin', async () => {
    const o = place({ delivery_date: '2026-12-20' }, new Date());
    const k = token(o.serial);
    let r = await upload(o.serial, k, png);
    assert.equal(r.status, 201);
    assert.match((await r.json()).message, /check your payment/);
    const first = row(o.serial).payment_screenshot;
    assert.match(first, /^uploads\/payments\/[0-9a-f]{24}\.png$/);
    assert.ok(fs.existsSync(path.join(DATA, first)));

    r = await upload(o.serial, k, jpg, 'again.jpg');
    assert.equal(r.status, 201);
    const second = row(o.serial).payment_screenshot;
    assert.match(second, /\.jpg$/);
    assert.ok(!fs.existsSync(path.join(DATA, first)), 'old screenshot removed');
    assert.equal(files().length, 1);

    const a = A.getAdminOrder(db, o.serial);
    assert.equal(a.payment_screenshot_url, `/api/admin/orders/${o.serial}/payment-screenshot`);
    assert.equal(a.payment_screenshot, undefined);
    assert.deepEqual(a.history.filter((h) => h.action === 'PAYMENT_SCREENSHOT').map((h) => h.changes.replaced), [false, true]);
    assert.equal(C.getReceipt(db, o.serial, k).payment_screenshot, true);
    assert.equal(C.trackOrder(db, { serial: o.serial, mobile: '9876543210' }).payment_screenshot, true);
  });

  test('wrong token, not an image, no file, too big, cancelled order -> refused, nothing saved', async () => {
    const o = place({ delivery_date: '2026-12-20' }, new Date());
    const k = token(o.serial);
    const before = files().length;
    assert.equal((await upload(o.serial, 'wrong', png)).status, 404);
    const notImg = await upload(o.serial, k, Buffer.from('<script>alert(1)</script>'), 'x.png');
    assert.equal(notImg.status, 400);
    assert.match((await notImg.json()).error, /JPG, PNG or WebP/);
    assert.equal((await upload(o.serial, k, null)).status, 400);
    const big = await upload(o.serial, k, Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024)]));
    assert.equal(big.status, 400);
    assert.match((await big.json()).error, /5 MB/);
    A.cancelOrder(db, o.serial, {}, { now: new Date() });
    assert.equal((await upload(o.serial, k, png)).status, 409);
    assert.equal(files().length, before);
    assert.equal(row(o.serial).payment_screenshot, null);
  });
});

describe('track: values for the change form', () => {
  test('raw codes are included', () => {
    const o = place({ remarks: 'Less sugar' });
    const t = C.trackOrder(db, { serial: o.serial, mobile: '9876543210' }, BOOKED);
    assert.deepEqual([t.cake_type_code, t.cake_id, t.occasion_code, t.fulfilment, t.remarks, t.payment_screenshot],
      ['REGULAR', id('Black Forest'), 'BIRTHDAY', 'PICKUP', 'Less sugar', false]);
  });
});

describe('UPI payment details in /api/shop', () => {
  test('shown when a UPI ID is configured', async () => {
    const server = createApp(db).listen(0);
    await new Promise((r) => server.once('listening', r));
    try {
      const s = await (await fetch(`http://127.0.0.1:${server.address().port}/api/shop`)).json();
      assert.deepEqual(s.payment, { upi_id: 'testcakes@upi', upi_name: 'Test Cake Studio', currency: 'INR', demo: false });
      assert.deepEqual(s.welcome_lines, ['Test Cake Studio']); // not in the fixture config -> the shop name
      const r = await fetch(`http://127.0.0.1:${server.address().port}/api/menu`);
      assert.equal(r.headers.get('cache-control'), 'no-cache'); // never an old menu / video from the browser cache
    } finally {
      server.close();
    }
  });
});
