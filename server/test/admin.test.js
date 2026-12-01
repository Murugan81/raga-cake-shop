import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import ExcelJS from 'exceljs';

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-admin-'));
process.env.DATA_DIR = DATA;
const { db } = await import('../src/db/index.js');
const { createApp } = await import('../src/app.js');
const { createOrder } = await import('../src/orders/create.js');
const { createExcelSync } = await import('../src/excel.js');
const { loadAuthConfig, issueToken } = await import('../src/auth.js');

const PASSWORD = 'correct horse battery';
const HASH = bcrypt.hashSync(PASSWORD, 4); // low cost: fast tests
const SECRET = 'x'.repeat(40);
const ENV = { ADMIN_USER: 'owner', ADMIN_PASSWORD_HASH: HASH, JWT_SECRET: SECRET };

const ist = (s) => new Date(`${s.replace(' ', 'T')}:00+05:30`);
const id = (name) => db.prepare('SELECT id FROM cakes WHERE name = ?').get(name).id;
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64)]);
const place = (o, now) => createOrder(db, {
  occasion: 'BIRTHDAY', cake_type: 'REGULAR', cake_id: id('Black Forest'), weight_kg: 1, customer_name: 'Priya',
  mobile: '9876543210', delivery_date: '2026-12-01', delivery_time: '18:00', fulfilment: 'PICKUP', ...o,
}, o.photos ?? [], now);

let server, url, excel, orders;
const XHR = { 'X-Requested-With': 'fetch' };

async function start(env = ENV) {
  const s = createApp(db, { excel, auth: loadAuthConfig(env) }).listen(0);
  await new Promise((r) => s.once('listening', r));
  return { s, url: `http://127.0.0.1:${s.address().port}` };
}
const login = (u = url, body = { username: 'owner', password: PASSWORD }, headers = XHR) =>
  fetch(`${u}/api/admin/login`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
let cookie;
const get = (p, c = cookie) => fetch(`${url}${p}`, { headers: c ? { cookie: c } : {} });

before(async () => {
  excel = createExcelSync(db);
  orders = [
    place({ customer_name: 'Anitha', mobile: '9000011111' }, ist('2026-12-01 10:00')),
    place({ customer_name: 'Bala 100%', weight_kg: 2, delivery_date: '2026-12-03', fulfilment: 'DELIVERY', address: 'Madurai', distance_band: 'FAR' }, ist('2026-12-01 23:30')),
    place({ cake_type: 'CUSTOM', cake_id: undefined, weight_kg: 1, delivery_date: '2026-12-05', custom: { flavour_ids: [id('Vanilla')], design: 'Car' }, photos: [{ buffer: png }] }, ist('2026-12-02 11:00')),
  ];
  db.prepare("UPDATE orders SET status = 'CONFIRMED' WHERE serial = ?").run(orders[0].serial);
  ({ s: server, url } = await start());
});
after(() => {
  server.close();
  db.close();
  fs.rmSync(DATA, { recursive: true, force: true });
});

describe('auth config', () => {
  test('accepts a raw or base64 bcrypt hash; reports problems', () => {
    assert.equal(loadAuthConfig(ENV).enabled, true);
    assert.equal(loadAuthConfig({ ...ENV, ADMIN_PASSWORD_HASH: Buffer.from(HASH).toString('base64') }).hash, HASH);
    const bad = loadAuthConfig({ ADMIN_USER: '', ADMIN_PASSWORD_HASH: 'nope', JWT_SECRET: 'short' });
    assert.equal(bad.enabled, false);
    assert.equal(bad.problems.length, 3);
    assert.equal(loadAuthConfig({ ...ENV, NODE_ENV: 'production' }).secureCookie, true);
  });

  test('admin API is closed when login is not configured', async () => {
    const { s, url: u } = await start({});
    try {
      assert.equal((await login(u)).status, 503);
    } finally {
      s.close();
    }
  });
});

describe('login', () => {
  test('correct login sets a secure session cookie', async () => {
    const r = await login();
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { user: 'owner' });
    const c = r.headers.get('set-cookie');
    assert.match(c, /^shop_admin=[^;]+; Max-Age=43200; Path=\/api\/admin; Expires=[^;]+; HttpOnly; SameSite=Strict$/);
    cookie = c.split(';')[0];
    const me = await (await get('/api/admin/me')).json();
    assert.equal(me.user, 'owner');
  });

  test('wrong user and wrong password get the same answer', async () => {
    for (const body of [{ username: 'owner', password: 'wrong' }, { username: 'eve', password: PASSWORD }, { username: 1, password: {} }]) {
      const r = await login(url, body);
      assert.equal(r.status, 401);
      assert.deepEqual(await r.json(), { error: 'Wrong username or password' });
      assert.equal(r.headers.get('set-cookie'), null);
    }
  });

  test('POSTs without X-Requested-With are refused (CSRF guard)', async () => {
    assert.equal((await login(url, undefined, {})).status, 403);
    assert.equal((await fetch(`${url}/api/admin/logout`, { method: 'POST', headers: { cookie } })).status, 403);
  });

  test('admin pages need a valid token', async () => {
    const forged = (payload, secret = SECRET, opts = {}) => `shop_admin=${jwt.sign(payload, secret, { algorithm: 'HS256', ...opts })}`;
    const none = `shop_admin=${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from('{"sub":"owner","role":"admin"}').toString('base64url')}.`;
    for (const c of [
      null,                                                                          // no cookie
      'shop_admin=garbage',
      forged({ sub: 'owner', role: 'admin' }, 'y'.repeat(40)),                      // wrong secret
      forged({ sub: 'owner', role: 'admin', exp: Math.floor(Date.now() / 1000) - 1 }), // expired
      forged({ sub: 'someone', role: 'admin' }),                                     // other user
      none,                                                                          // alg=none
    ]) {
      const r = await get('/api/admin/orders', c);
      assert.equal(r.status, 401, String(c));
    }
  });

  test('changing JWT_SECRET logs everyone out', async () => {
    const old = issueToken(loadAuthConfig({ ...ENV, JWT_SECRET: 'z'.repeat(40) }));
    assert.equal((await get('/api/admin/me', `shop_admin=${old}`)).status, 401);
  });

  test('logout clears the cookie', async () => {
    const r = await fetch(`${url}/api/admin/logout`, { method: 'POST', headers: { cookie, ...XHR } });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('set-cookie'), /^shop_admin=; Path=\/api\/admin; Expires=Thu, 01 Jan 1970/);
    cookie = (await login()).headers.get('set-cookie').split(';')[0];
  });

  test('admin responses are never cached; security headers everywhere', async () => {
    const r = await get('/api/admin/me');
    assert.equal(r.headers.get('cache-control'), 'no-store');
    const pub = await fetch(`${url}/api/health`);
    assert.equal(pub.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(pub.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(pub.headers.get('x-frame-options'), 'DENY');
  });
});

describe('order list', () => {
  const list = async (qs) => (await get(`/api/admin/orders?${qs}`)).json();
  const serials = (r) => r.orders.map((o) => o.serial);

  test('all orders sorted by delivery date, with status counts', async () => {
    const r = await list('');
    assert.equal(r.total, 3);
    assert.deepEqual(serials(r), orders.map((o) => o.serial));
    assert.equal(r.counts.PENDING, 2);
    assert.equal(r.counts.CONFIRMED, 1);
    assert.equal(r.orders[0].receipt_token, undefined);
  });

  test('filters: status, type, delivery dates, booked dates (shop time), search', async () => {
    assert.deepEqual(serials(await list('status=pending')), [orders[1].serial, orders[2].serial]);
    assert.deepEqual(serials(await list('status=CONFIRMED,CANCELLED')), [orders[0].serial]);
    assert.deepEqual(serials(await list('type=CUSTOM')), [orders[2].serial]);
    assert.deepEqual(serials(await list('from=2026-12-02&to=2026-12-04')), [orders[1].serial]);
    // order[1] was booked 1 Dec 23:30 shop time = 18:00 UTC: it belongs to 1 Dec
    assert.deepEqual(serials(await list('date_field=booked&from=2026-12-01&to=2026-12-01')), [orders[1].serial, orders[0].serial]);
    assert.deepEqual(serials(await list('date_field=booked&from=2026-12-02')), [orders[2].serial]);
    assert.deepEqual(serials(await list('q=anith')), [orders[0].serial]);
    assert.deepEqual(serials(await list('q=11111')), [orders[0].serial]);
    assert.deepEqual(serials(await list(`q=${orders[2].serial}`)), [orders[2].serial]);
    assert.deepEqual(serials(await list('q=100%25')), [orders[1].serial]); // "100%": % is matched literally
    assert.deepEqual(serials(await list('q=%25')), [orders[1].serial]);
  });

  test('status counts ignore the status filter (for tabs)', async () => {
    const r = await list('status=CONFIRMED');
    assert.equal(r.total, 1);
    assert.deepEqual([r.counts.PENDING, r.counts.CONFIRMED], [2, 1]);
  });

  test('pagination', async () => {
    const r = await list('per_page=2&page=2');
    assert.equal(r.total, 3);
    assert.deepEqual(serials(r), [orders[2].serial]);
  });

  test('bad filters -> 400', async () => {
    for (const qs of ['status=LOST', 'type=MEGA', 'from=yesterday', 'date_field=x', `q=${'a'.repeat(61)}`]) {
      assert.equal((await get(`/api/admin/orders?${qs}`)).status, 400, qs);
    }
  });
});

describe('order details', () => {
  test('full order with receipt link, history and photo links', async () => {
    const r = await (await get(`/api/admin/orders/${orders[2].serial}`)).json();
    assert.equal(r.cake_type, 'CUSTOM');
    assert.match(r.receipt_url, new RegExp(`^/receipt/${orders[2].serial}\\?k=`));
    assert.equal(r.receipt_token, undefined);
    assert.equal(r.custom.design, 'Car');
    assert.deepEqual(r.custom.photo_urls, [`/api/admin/orders/${orders[2].serial}/photos/0`]);
    assert.deepEqual(r.history.map((h) => [h.actor, h.action]), [['CUSTOMER', 'CREATED']]);
    assert.deepEqual(r.change_requests, []);
  });

  test('photos are served only to the admin', async () => {
    const p = `/api/admin/orders/${orders[2].serial}/photos/0`;
    const r = await get(p);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/png');
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), png);
    assert.equal((await get(p, null)).status, 401);
    assert.equal((await get(`/api/admin/orders/${orders[2].serial}/photos/1`)).status, 404);
    assert.equal((await get(`/api/admin/orders/${orders[2].serial}/photos/..%2F..%2Fshop.db`)).status, 404);
  });

  test('unknown order -> 404', async () => {
    assert.equal((await get('/api/admin/orders/NOPE-1')).status, 404);
  });

  test('receipt marks: sent / received, shown in the order and the list', async () => {
    const serial = orders[1].serial;
    const mark = (m) => fetch(`${url}/api/admin/orders/${serial}/receipt`, {
      method: 'POST', headers: { 'content-type': 'application/json', cookie, ...XHR }, body: JSON.stringify({ mark: m }),
    });
    assert.equal((await (await get(`/api/admin/orders/${serial}`)).json()).receipt_state, 'NOT_SENT');
    assert.equal((await (await mark('sent')).json()).receipt_state, 'SENT');
    assert.equal((await (await mark('RECEIVED')).json()).receipt_state, 'RECEIVED');
    const listed = (await (await get('/api/admin/orders')).json()).orders.find((o) => o.serial === serial);
    assert.equal(listed.receipt_state, 'RECEIVED');
    assert.equal(listed.receipt_sent_at, undefined);
    assert.equal((await mark('lost')).status, 400);
    assert.equal((await fetch(`${url}/api/admin/orders/${serial}/receipt`, { method: 'POST', headers: { cookie, ...XHR } })).status, 400);
  });
});

describe('Excel download', () => {
  test('downloads the up-to-date workbook', async () => {
    const r = await get('/api/admin/excel');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-disposition'), /^attachment; filename="?test-orders\.xlsx"?$/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await r.arrayBuffer()));
    assert.equal(wb.getWorksheet('Order Booking').rowCount, 4); // header + 3 orders
  });

  test('needs the admin login', async () => {
    assert.equal((await get('/api/admin/excel', null)).status, 401);
  });
});

describe('brute-force protection', () => {
  test('5 failed logins per 15 minutes, then 429 (even for the right password)', async () => {
    const { s, url: u } = await start();
    try {
      assert.equal((await login(u)).status, 200); // successful logins don't count
      for (let i = 0; i < 5; i++) assert.equal((await login(u, { username: 'owner', password: 'nope' })).status, 401);
      assert.equal((await login(u)).status, 429);
    } finally {
      s.close();
    }
  });
});

describe('order actions over HTTP', () => {
  const send = (method, p, body, headers = XHR) =>
    fetch(`${url}${p}`, { method, headers: { 'content-type': 'application/json', cookie, ...headers }, body: JSON.stringify(body) });

  test('confirm -> Excel "Booking Confirm" row; errors use the right status codes', async () => {
    const s = orders[1].serial;
    let r = await send('POST', `/api/admin/orders/${s}/confirm`, { advance_paid: true, admin_notes: 'Call first' });
    assert.equal(r.status, 200);
    const o = await r.json();
    assert.deepEqual([o.status, o.final_total, o.advance_amount], ['CONFIRMED', o.est_total, Math.ceil(o.est_total / 2)]);

    await excel.flush();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(excel.file);
    const rows = [];
    wb.getWorksheet('Booking Confirm').eachRow((row) => rows.push(row.values.slice(1)));
    assert.ok(rows.some((x) => x[0] === s && x[11] === 'Advance paid. Call first'));

    assert.equal((await send('POST', `/api/admin/orders/${s}/confirm`, {})).status, 409);
    assert.equal((await send('POST', '/api/admin/orders/NOPE-1/confirm', {})).status, 404);
    r = await send('PATCH', `/api/admin/orders/${s}`, { mobile: '1' });
    assert.equal(r.status, 400);
    assert.ok((await r.json()).fields.mobile);
  });

  test('actions need the login and the CSRF header', async () => {
    const s = orders[1].serial;
    assert.equal((await send('POST', `/api/admin/orders/${s}/status`, { status: 'READY' }, {})).status, 403);
    assert.equal((await fetch(`${url}/api/admin/orders/${s}/status`, { method: 'POST', headers: { ...XHR, 'content-type': 'application/json' }, body: '{"status":"READY"}' })).status, 401);
    assert.equal((await send('POST', `/api/admin/orders/${s}/status`, { status: 'READY' })).status, 200);
  });

  test('rebook returns 201 with the new order; change-request list', async () => {
    const r = await send('POST', `/api/admin/orders/${orders[0].serial}/rebook`, { changes: { delivery_date: '2026-12-10' } });
    assert.equal(r.status, 201);
    assert.equal((await r.json()).rebooked_from, orders[0].serial);
    const list = await (await get('/api/admin/change-requests')).json();
    assert.deepEqual(list, { requests: [] });
    assert.equal((await get('/api/admin/change-requests?status=bad')).status, 400);
    assert.equal((await send('POST', '/api/admin/change-requests/abc/approve', {})).status, 404);
  });
});
