import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-orders-'));
process.env.DATA_DIR = DATA;
const { db } = await import('../src/db/index.js');
const { createOrder, OrderError } = await import('../src/orders/create.js');
const { normalizeMobile } = await import('../src/orders/validate.js');
const { createApp } = await import('../src/app.js');

const ist = (s) => new Date(`${s.replace(' ', 'T')}:00+05:30`);
const NOW = ist('2026-12-01 10:00');
const id = (name) => db.prepare('SELECT id FROM cakes WHERE name = ?').get(name).id;

const base = () => ({
  occasion: 'BIRTHDAY',
  cake_type: 'REGULAR',
  cake_id: id('Black Forest'),
  weight_kg: 1,
  customer_name: 'Priya',
  mobile: '98765 43210',
  delivery_date: '2026-12-01',
  delivery_time: '12:00',
  fulfilment: 'PICKUP',
  message_on_cake: 'Happy Birthday Priya',
});
const place = (overrides = {}, now = NOW, photos = []) => createOrder(db, { ...base(), ...overrides }, photos, now);
const fails = (overrides, field, now = NOW) => {
  try {
    place(overrides, now);
  } catch (e) {
    assert.ok(e instanceof OrderError, e.message);
    assert.ok(field in e.fields, `expected error on ${field}, got ${JSON.stringify(e.fields)}`);
    return e;
  }
  assert.fail(`expected order to be rejected on ${field}`);
};
const orderCount = () => db.prepare('SELECT COUNT(*) AS n FROM orders').get().n;

describe('placing an order', () => {
  test('saves a PENDING order with serial, receipt link, server price and history', () => {
    const o = place({ est_total: 1, cake_price: 1 }); // browser prices are ignored
    assert.match(o.serial, /^TCS-261201-\d{3}$/);
    assert.equal(o.status, 'PENDING');
    assert.equal(o.cake_name, 'Black Forest');
    assert.equal(o.cake_price, 900);
    assert.equal(o.delivery_charge, 0);
    assert.equal(o.est_total, 900);
    assert.equal(o.est_advance, 450);
    assert.equal(o.mobile, '9876543210');
    assert.equal(o.cancel_until, '2026-12-01T07:30:00.000Z'); // 10:00 IST + 3 h
    assert.match(o.receipt_url, new RegExp(`^/receipt/${o.serial}\\?k=[A-Za-z0-9_-]{32}$`));

    const row = db.prepare('SELECT * FROM orders WHERE serial = ?').get(o.serial);
    assert.equal(row.status, 'PENDING');
    assert.equal(row.est_total, 900);
    const h = db.prepare('SELECT actor, action FROM order_history WHERE order_id = ?').all(row.id);
    assert.deepEqual(h, [{ actor: 'CUSTOMER', action: 'CREATED' }]);
  });

  test('serial numbers count up', () => {
    const a = place();
    const b = place();
    assert.equal(Number(b.serial.slice(-3)), Number(a.serial.slice(-3)) + 1);
  });

  test('delivery charges: <=3 km ₹50 (order ₹1,000+) or ₹150, above 3 km ₹250', () => {
    const d = { fulfilment: 'DELIVERY', address: '12 Anna Nagar, Madurai', delivery_time: '19:00' };
    assert.equal(place({ ...d, distance_band: 'NEAR', weight_kg: 2 }).delivery_charge, 50);     // ₹1,800
    assert.equal(place({ ...d, distance_band: 'NEAR', cake_id: id('Chocolate Truffle') }).delivery_charge, 50); // exactly ₹1,000
    assert.equal(place({ ...d, distance_band: 'NEAR', weight_kg: 0.5 }).delivery_charge, 150);  // ₹450
    const far = place({ ...d, distance_band: 'FAR', weight_kg: 0.5 });
    assert.equal(far.delivery_charge, 250);
    assert.equal(far.est_total, 700);
  });

  test('pickup ignores any address sent', () => {
    const o = place({ address: 'x', distance_band: 'FAR' });
    assert.equal(o.address, null);
    assert.equal(o.delivery_charge, 0);
  });

  test('"Other Celebration" needs a description', () => {
    fails({ occasion: 'OTHER' }, 'occasion_other');
    assert.equal(place({ occasion: 'OTHER', occasion_other: 'Anniversary' }).occasion_other, 'Anniversary');
  });
});

describe('validation', () => {
  test('required fields', () => {
    fails({ occasion: '' }, 'occasion');
    fails({ cake_type: 'MEGA' }, 'cake_type');
    fails({ cake_id: undefined }, 'cake_id');
    fails({ weight_kg: '' }, 'weight_kg');
    fails({ customer_name: ' ' }, 'customer_name');
    fails({ mobile: '12345' }, 'mobile');
    fails({ delivery_date: '' }, 'delivery_date');
    fails({ delivery_time: '' }, 'delivery_time');
    fails({ fulfilment: 'DRONE' }, 'fulfilment');
    fails({ fulfilment: 'DELIVERY', distance_band: 'NEAR' }, 'address');
    fails({ fulfilment: 'DELIVERY', address: 'x street' }, 'distance_band');
  });

  test('length limits', () => {
    fails({ customer_name: 'a'.repeat(61) }, 'customer_name');
    fails({ message_on_cake: 'a'.repeat(81) }, 'message_on_cake');
    fails({ remarks: 'a'.repeat(501) }, 'remarks');
    fails({ customer_name: { $gt: '' } }, 'customer_name');
  });

  test('Indian mobile numbers', () => {
    for (const m of ['9876543210', '+91 98765 43210', '919876543210', '09876543210', '98765-43210']) {
      assert.equal(normalizeMobile(m), '9876543210', m);
    }
    for (const m of ['5876543210', '987654321', '98765432101', 'abcdefghij', '', null]) assert.equal(normalizeMobile(m), null, m);
  });

  test('booking-time rules are enforced', () => {
    const e = fails({ weight_kg: 2, delivery_time: '17:30' }, 'delivery_time'); // 10:00 + 8 h = 18:00
    assert.deepEqual(e.extra.earliest, { readiness: 'LONG_PREP', date: '2026-12-01', time: '18:00' });
    fails({ delivery_time: '10:15' }, 'delivery_time');
    fails({ delivery_date: '2026-11-30' }, 'delivery_time');
    fails({ delivery_date: '2027-02-01' }, 'delivery_date');
    fails({ weight_kg: 1.5 }, 'weight_kg');
    fails({ cake_type: 'SIGNATURE' }, 'cake_id'); // Black Forest is not a Signature cake
  });

  test('nothing is saved when an order is rejected', () => {
    const before = orderCount();
    fails({ mobile: 'x' }, 'mobile');
    fails({ weight_kg: 2, delivery_time: '10:30' }, 'delivery_time');
    assert.equal(orderCount(), before);
  });

  test('inactive cakes cannot be booked', () => {
    db.prepare("UPDATE cakes SET active = 0 WHERE name = 'Vanilla'").run();
    fails({ cake_id: id('Vanilla') }, 'cake_id');
    db.prepare("UPDATE cakes SET active = 1 WHERE name = 'Vanilla'").run();
  });
});

describe('Signature 1/2 kg shop stock', () => {
  const sig = (overrides) => ({ cake_type: 'SIGNATURE', cake_id: id('Red Velvet'), weight_kg: 0.5, ...overrides });
  const stock = () => db.prepare("SELECT qty FROM daily_stock WHERE cake_id = ? AND weight_kg = 0.5 AND day = '2026-12-01'").get(id('Red Velvet'))?.qty;

  test('an early slot takes a piece from stock; at 0 the 8-hour rule applies', () => {
    db.prepare("INSERT INTO daily_stock (cake_id, weight_kg, day, qty) VALUES (?, 0.5, '2026-12-01', 1)").run(id('Red Velvet'));
    const o = place(sig({ delivery_time: '11:00' }));
    assert.equal(o.cake_price, 650);
    assert.equal(stock(), 0);
    assert.equal(db.prepare('SELECT from_shop_stock FROM orders WHERE serial = ?').get(o.serial).from_shop_stock, 1);

    const e = fails(sig({ delivery_time: '11:00' }), 'delivery_time');
    assert.equal(e.extra.earliest.time, '18:00');
  });

  test('a slot after the 8-hour time does not use stock', () => {
    db.prepare("UPDATE daily_stock SET qty = 2 WHERE cake_id = ? AND weight_kg = 0.5 AND day = '2026-12-01'").run(id('Red Velvet'));
    const o = place(sig({ delivery_time: '19:00' }));
    assert.equal(stock(), 2);
    assert.equal(db.prepare('SELECT from_shop_stock FROM orders WHERE serial = ?').get(o.serial).from_shop_stock, 0);
  });

  test('out-of-hours bookings use the next opening day\'s stock', () => {
    db.prepare("INSERT INTO daily_stock (cake_id, weight_kg, day, qty) VALUES (?, 0.5, '2026-12-02', 1)").run(id('Cashew Nut'));
    const o = place(sig({ cake_id: id('Cashew Nut'), delivery_date: '2026-12-02', delivery_time: '10:00' }), ist('2026-12-01 23:00'));
    assert.match(o.serial, /^TCS-261201-/);
    assert.equal(db.prepare("SELECT qty FROM daily_stock WHERE cake_id = ? AND weight_kg = 0.5 AND day = '2026-12-02'").get(id('Cashew Nut')).qty, 0);
  });
});

describe('custom cake', () => {
  const custom = (c = {}, o = {}) => ({
    cake_type: 'CUSTOM', cake_id: undefined, weight_kg: 1.5, delivery_date: '2026-12-02', delivery_time: '10:00',
    custom: { flavour_ids: [id('Black Forest'), id('Red Velvet')], design: 'Two-tier unicorn', theme: 'Pink & gold', tiers: 2, eggless: true, ...c },
    ...o,
  });

  test('₹800 per kg, flavours mixed across Regular + Signature, 24 h rule', () => {
    const o = place(custom());
    assert.equal(o.cake_price, 1200);
    assert.equal(o.cake_name, 'Custom cake (Black Forest + Red Velvet)');
    assert.deepEqual(o.custom.flavours, ['Black Forest', 'Red Velvet']);
    assert.equal(o.custom.tiers, 2);
    assert.equal(o.custom.eggless, true);
    fails(custom({}, { delivery_date: '2026-12-02', delivery_time: '09:30' }), 'delivery_time');
  });

  test('custom cake rate comes from settings', async () => {
    const { setSetting, getSettings } = await import('../src/settings.js');
    const cc = getSettings(db).custom_cake;
    setSetting(db, 'custom_cake', { ...cc, price_per_kg: 850 });
    assert.equal(place(custom({}, { weight_kg: 2 })).cake_price, 1700);
    setSetting(db, 'custom_cake', cc);
  });

  test('custom validation', () => {
    fails(custom({ flavour_ids: [] }), 'custom.flavour_ids');
    fails(custom({ flavour_ids: [99999] }), 'custom.flavour_ids');
    fails(custom({ design: '' }), 'custom.design');
    fails(custom({ tiers: 4 }), 'custom.tiers');
    fails(custom({}, { weight_kg: 0.5 }), 'weight_kg');
  });
});

describe('HTTP API', () => {
  let server, url;
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(200)]);
  const uploads = () => (fs.existsSync(path.join(DATA, 'uploads/custom')) ? fs.readdirSync(path.join(DATA, 'uploads/custom')).length : 0);

  before(async () => {
    server = createApp(db).listen(0);
    await new Promise((r) => server.once('listening', r));
    url = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => {
    server.close();
    db.close();
    fs.rmSync(DATA, { recursive: true, force: true });
  });

  // Real clock here, so ask the API for valid slots first.
  async function slotFor(query) {
    const r = await (await fetch(`${url}/api/availability?${query}`)).json();
    return { delivery_date: r.days[0].date, delivery_time: r.days[0].slots[0] };
  }
  const postJson = (body) => fetch(`${url}/api/orders`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const postForm = (body, files) => {
    const fd = new FormData();
    fd.set('order', JSON.stringify(body));
    for (const f of files) fd.append('photos', new Blob([f.data]), f.name);
    return fetch(`${url}/api/orders`, { method: 'POST', body: fd });
  };
  const customBody = async () => ({
    ...base(), cake_type: 'CUSTOM', cake_id: undefined, weight_kg: 1,
    custom: { flavour_ids: [id('Vanilla')], design: 'Simple' }, ...(await slotFor('type=CUSTOM&weight=1')),
  });

  test('JSON booking -> 201', async () => {
    const r = await postJson({ ...base(), ...(await slotFor(`type=REGULAR&cake_id=${id('Black Forest')}&weight=1`)) });
    assert.equal(r.status, 201);
    const o = await r.json();
    assert.match(o.serial, /^TCS-\d{6}-\d{3}$/);
    assert.equal(o.receipt_token, undefined);
  });

  test('validation errors -> 400 with field messages', async () => {
    const r = await postJson({ ...base(), mobile: '1' });
    assert.equal(r.status, 400);
    assert.equal((await r.json()).fields.mobile, 'Enter a valid 10-digit mobile number');
    const bad = await fetch(`${url}/api/orders`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{oops' });
    assert.equal(bad.status, 400);
  });

  test('custom cake with reference photos is saved to the data folder', async () => {
    const r = await postForm(await customBody(), [{ data: png, name: 'a.png' }, { data: png, name: 'b.png' }]);
    assert.equal(r.status, 201);
    assert.equal((await r.json()).custom.photo_count, 2);
    const row = db.prepare("SELECT custom_details FROM orders WHERE cake_type = 'CUSTOM' ORDER BY id DESC LIMIT 1").get();
    const photos = JSON.parse(row.custom_details).photos;
    assert.equal(photos.length, 2);
    for (const p of photos) assert.ok(fs.existsSync(path.join(DATA, p)), p);
  });

  test('bad uploads are rejected and leave no files behind', async () => {
    const before = uploads();
    const fake = await postForm(await customBody(), [{ data: Buffer.from('<?php echo 1; ?>'), name: 'cake.jpg' }]);
    assert.equal(fake.status, 400);
    assert.match((await fake.json()).fields.photos, /JPG, PNG or WebP/);

    const big = await postForm(await customBody(), [{ data: Buffer.concat([png, Buffer.alloc(5 * 1024 * 1024)]), name: 'big.png' }]);
    assert.equal(big.status, 400);
    assert.match((await big.json()).error, /5 MB/);

    const many = await postForm(await customBody(), Array(4).fill({ data: png, name: 'p.png' }));
    assert.equal(many.status, 400);

    const notCustom = await postForm({ ...base(), ...(await slotFor(`type=REGULAR&cake_id=${id('Black Forest')}&weight=1`)) }, [{ data: png, name: 'a.png' }]);
    assert.equal(notCustom.status, 400);

    const badSlot = await postForm({ ...(await customBody()), delivery_time: '03:00' }, [{ data: png, name: 'a.png' }]);
    assert.equal(badSlot.status, 400);

    assert.equal(uploads(), before);
  });

  test('rate limit: 10 bookings per 15 minutes per device', async () => {
    let status;
    for (let i = 0; i < 12 && status !== 429; i++) status = (await postJson({})).status;
    assert.equal(status, 429);
  });
});
