import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import ExcelJS from 'exceljs';

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-adminmenu-'));
process.env.DATA_DIR = DATA;
const { db } = await import('../src/db/index.js');
const { createApp } = await import('../src/app.js');
const { loadAuthConfig } = await import('../src/auth.js');
const { createOrder } = await import('../src/orders/create.js');
const { cancelOrder, confirmOrder, setStatus } = await import('../src/orders/admin-actions.js');
const { getPublicMenu } = await import('../src/menu.js');
const { getSettings } = await import('../src/settings.js');

const auth = loadAuthConfig({ ADMIN_USER: 'owner', ADMIN_PASSWORD_HASH: bcrypt.hashSync('pw-123456789', 4), JWT_SECRET: 'k'.repeat(40) });
let server, url, cookie;
const id = (name) => db.prepare('SELECT id FROM cakes WHERE name = ?').get(name).id;
const call = async (method, p, body) => {
  const r = await fetch(`${url}${p}`, { method, headers: { cookie, 'X-Requested-With': 't', ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  const type = r.headers.get('content-type') ?? '';
  return { status: r.status, body: type.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()), headers: r.headers };
};

before(async () => {
  server = createApp(db, { auth }).listen(0);
  await new Promise((r) => server.once('listening', r));
  url = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${url}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'X-Requested-With': 't' }, body: JSON.stringify({ username: 'owner', password: 'pw-123456789' }) });
  cookie = r.headers.get('set-cookie').split(';')[0];
});
after(() => {
  server.close();
  db.close();
  fs.rmSync(DATA, { recursive: true, force: true });
});

describe('menu manager', () => {
  test('lists every cake with prices and limited stock', async () => {
    const r = await call('GET', '/api/admin/menu');
    assert.equal(r.status, 200);
    const rv = r.body.cakes.find((c) => c.name === 'Red Velvet');
    assert.deepEqual(rv.prices, { 0.5: 650, 1: 1300, 1.5: 1950 });
    assert.deepEqual(rv.stock, { 0.5: null }); // not set today
    assert.deepEqual(r.body.cakes.find((c) => c.name === 'Vanilla').stock, {});
  });

  test('edit prices, text, eggless, active; inactive cakes leave the customer menu', async () => {
    const vid = id('Vanilla');
    let r = await call('PATCH', `/api/admin/cakes/${vid}`, { prices: { 1: 850 }, eggless: true, included: 'Sponge, cream', active: false });
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.prices[1], r.body.eggless, r.body.included, r.body.active], [850, true, 'Sponge, cream', false]);
    assert.ok(!getPublicMenu(db).cakes.some((c) => c.id === vid));
    r = await call('PATCH', `/api/admin/cakes/${vid}`, { active: true });
    assert.equal(getPublicMenu(db).cakes.find((c) => c.id === vid).prices.find((p) => p.weight_kg === 1).price, 850);
  });

  test('"New arrival" switch: shown on the customer menu', async () => {
    const bf = id('Black Forest');
    assert.equal(getPublicMenu(db).cakes.find((c) => c.id === bf).is_new, false);
    const r = await call('PATCH', `/api/admin/cakes/${bf}`, { is_new: true });
    assert.equal(r.body.is_new, true);
    assert.equal(getPublicMenu(db).cakes.find((c) => c.id === bf).is_new, true);
    assert.equal((await call('PATCH', `/api/admin/cakes/${bf}`, { is_new: 'yes' })).status, 400);
    await call('PATCH', `/api/admin/cakes/${bf}`, { is_new: false });
    assert.equal(getPublicMenu(db).cakes.find((c) => c.id === bf).is_new, false);
  });

  test('bad edits are refused with field messages', async () => {
    const bf = id('Black Forest');
    for (const [b, field] of [[{ prices: { 1.5: 700 } }, 'prices.1.5'], [{ prices: { 1: -5 } }, 'prices.1'], [{ name: 'x' }, 'name'],
      [{ active: 'yes' }, 'active'], [{ type: 'SIGNATURE' }, 'type']]) {
      const r = await call('PATCH', `/api/admin/cakes/${bf}`, b);
      assert.equal(r.status, 400, JSON.stringify(b));
      assert.ok(field in r.body.fields, `${field} in ${JSON.stringify(r.body.fields)}`);
    }
    assert.equal((await call('PATCH', `/api/admin/cakes/${bf}`, { photo: '/x.svg' })).status, 400);
    assert.equal((await call('PATCH', '/api/admin/cakes/99999', { name: 'Ghost' })).status, 404);
  });

  test('add a cake: prices needed for every weight of its type', async () => {
    let r = await call('POST', '/api/admin/cakes', { type: 'SIGNATURE', name: 'Rasmalai Cake', prices: { 0.5: 700 } });
    assert.equal(r.status, 400);
    assert.deepEqual(Object.keys(r.body.fields).sort(), ['prices.1', 'prices.1.5']);
    r = await call('POST', '/api/admin/cakes', { type: 'SIGNATURE', name: 'Rasmalai Cake', description: 'Saffron and pistachio', prices: { 0.5: 700, 1: 1400, 1.5: 2100 } });
    assert.equal(r.status, 201);
    assert.equal(getPublicMenu(db).cakes.find((c) => c.name === 'Rasmalai Cake').prices.length, 3);
    assert.equal((await call('POST', '/api/admin/cakes', { type: 'MEGA', name: 'X' })).status, 400);
  });

  test('daily stock for limited-stock weights only', async () => {
    const rv = id('Red Velvet');
    const r = await call('PUT', '/api/admin/stock', { cake_id: rv, weight_kg: 0.5, qty: 3 });
    assert.equal(r.status, 200);
    assert.equal(getPublicMenu(db).cakes.find((c) => c.id === rv).prices[0].in_shop_stock, 3);
    assert.equal((await call('GET', '/api/admin/menu')).body.cakes.find((c) => c.id === rv).stock[0.5], 3);
    assert.equal((await call('PUT', '/api/admin/stock', { cake_id: rv, weight_kg: 1, qty: 3 })).status, 400);
    assert.equal((await call('PUT', '/api/admin/stock', { cake_id: id('Vanilla'), weight_kg: 0.5, qty: 3 })).status, 400);
    assert.equal((await call('PUT', '/api/admin/stock', { cake_id: rv, weight_kg: 0.5, qty: -1 })).status, 400);
  });
});

describe('settings', () => {
  test('read, change, and the booking rules follow', async () => {
    let r = await call('GET', '/api/admin/settings');
    assert.equal(r.body.settings.custom_cake.price_per_kg, 800);
    r = await call('PATCH', '/api/admin/settings', { custom_cake: { ...r.body.settings.custom_cake, price_per_kg: 900 }, advance_percent: 40, open_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] });
    assert.equal(r.status, 200);
    assert.equal(getSettings(db).custom_cake.price_per_kg, 900);
    assert.equal(getPublicMenu(db).custom.price_per_kg, 900);
    assert.deepEqual(getSettings(db).open_days.length, 6);
    await call('PATCH', '/api/admin/settings', { advance_percent: 50, open_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], custom_cake: { ...getSettings(db).custom_cake, price_per_kg: 800 } });
  });

  test('invalid settings are refused and nothing is saved', async () => {
    const before = getSettings(db);
    for (const [b, field] of [
      [{ open_time: '23:00' }, 'open_time/close_time'],
      [{ advance_percent: 150 }, 'advance_percent'],
      [{ open_days: [] }, 'open_days'],
      [{ delivery: { ...before.delivery, far: 'lots' } }, 'delivery.far'],
      [{ cake_types: { ...before.cake_types, REGULAR: { ...before.cake_types.REGULAR, in_shop_weights: [3] } } }, 'cake_types.REGULAR.in_shop_weights'],
    ]) {
      const r = await call('PATCH', '/api/admin/settings', { ...b, max_advance_days: 60 });
      assert.equal(r.status, 400, JSON.stringify(b));
      assert.ok(field in r.body.fields, `${field} in ${JSON.stringify(r.body.fields)}`);
    }
    assert.equal(getSettings(db).max_advance_days, before.max_advance_days); // all-or-nothing
    assert.equal((await call('PATCH', '/api/admin/settings', { not_a_setting: 1 })).status, 400);
    const { REGULAR, ...withoutRegular } = before.cake_types;
    assert.equal((await call('PATCH', '/api/admin/settings', { cake_types: withoutRegular })).status, 400);
    assert.ok(REGULAR);
  });

  test('a new weight shows up as "missing price" until the admin prices it', async () => {
    const s = getSettings(db);
    await call('PATCH', '/api/admin/settings', { cake_types: { ...s.cake_types, REGULAR: { ...s.cake_types.REGULAR, weights: [0.5, 1, 1.5, 2] } } });
    const bf = (await call('GET', '/api/admin/menu')).body.cakes.find((c) => c.name === 'Black Forest');
    assert.deepEqual(bf.missing_prices, [1.5]);
    assert.ok(!getPublicMenu(db).cakes.find((c) => c.name === 'Black Forest').prices.some((p) => p.weight_kg === 1.5)); // not offered yet
    await call('PATCH', `/api/admin/cakes/${bf.id}`, { prices: { 1.5: 1350 } });
    assert.ok(getPublicMenu(db).cakes.find((c) => c.name === 'Black Forest').prices.some((p) => p.weight_kg === 1.5));
    await call('PATCH', '/api/admin/settings', { cake_types: s.cake_types });
  });

  test('needs the admin login', async () => {
    const r = await fetch(`${url}/api/admin/settings`);
    assert.equal(r.status, 401);
  });
});

describe('customers', () => {
  const ist = (s) => new Date(`${s.replace(' ', 'T')}:00+05:30`);
  const place = (o, at) => createOrder(db, { occasion: 'BIRTHDAY', cake_type: 'REGULAR', cake_id: id('Black Forest'), weight_kg: 1,
    customer_name: 'Priya', mobile: '9876543210', delivery_date: '2026-12-01', delivery_time: '18:00', fulfilment: 'PICKUP', ...o }, [], at).serial;

  test('one row per mobile, latest name, counts; search; Excel export', async () => {
    const a = place({}, ist('2026-12-01 10:00'));
    confirmOrder(db, a, {}, { now: ist('2026-12-01 10:05') });
    setStatus(db, a, 'DELIVERED', { now: ist('2026-12-01 18:00') });
    place({ customer_name: 'Priya K', delivery_date: '2026-12-02' }, ist('2026-12-01 11:00'));
    const c = place({ customer_name: 'Bala', mobile: '9000011111' }, ist('2026-12-01 09:45'));
    cancelOrder(db, c, {}, { now: ist('2026-12-01 10:00') });

    let r = await call('GET', '/api/admin/customers');
    assert.equal(r.body.total, 2);
    const priya = r.body.customers[0];
    assert.deepEqual([priya.name, priya.mobile, priya.order_count, priya.active_orders, priya.delivered_value], ['Priya K', '9876543210', 2, 2, 900]);
    assert.deepEqual([r.body.customers[1].name, r.body.customers[1].active_orders], ['Bala', 0]);
    r = await call('GET', '/api/admin/customers?q=0001111');
    assert.deepEqual(r.body.customers.map((x) => x.name), ['Bala']);

    const x = await call('GET', '/api/admin/customers.xlsx');
    assert.equal(x.status, 200);
    assert.match(x.headers.get('content-disposition'), /customers\.xlsx/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(x.body);
    const rows = [];
    wb.getWorksheet('Customers').eachRow((row) => rows.push(row.values.slice(1)));
    assert.deepEqual(rows[0].slice(0, 3), ['Name', 'Mobile', 'Orders']);
    assert.deepEqual(rows[1].slice(0, 3), ['Priya K', '9876543210', 2]);
  });
});
