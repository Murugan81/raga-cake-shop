import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-actions-'));
process.env.DATA_DIR = DATA;
const { db } = await import('../src/db/index.js');
const { createOrder } = await import('../src/orders/create.js');
const { OrderError } = await import('../src/orders/common.js');
const A = await import('../src/orders/admin-actions.js');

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
}, [], now).serial;
const row = (serial) => db.prepare('SELECT * FROM orders WHERE serial = ?').get(serial);
const actions = (serial) => A.getAdminOrder(db, serial).history.map((h) => h.action);
const rejects = (fn, status, field) => {
  assert.throws(fn, (e) => {
    assert.ok(e instanceof OrderError, e.stack);
    assert.equal(e.status, status, e.message);
    if (field) assert.ok(field in e.fields, `expected ${field} in ${JSON.stringify(e.fields)}`);
    return true;
  });
};
const stock = (cake, day = '2026-12-01') => db.prepare('SELECT qty FROM daily_stock WHERE cake_id = ? AND weight_kg = 0.5 AND day = ?').get(id(cake), day)?.qty;
const NOW = ist('2026-12-01 11:00');

describe('confirm', () => {
  test('default: final = estimate, advance = 50%, status CONFIRMED, logged', () => {
    const s = place({ fulfilment: 'DELIVERY', address: 'Madurai', distance_band: 'NEAR', weight_kg: 2 }); // 1800 + 50
    const o = A.confirmOrder(db, s, { advance_paid: true }, { now: NOW });
    assert.equal(o.status, 'CONFIRMED');
    assert.equal(o.confirmed_at, NOW.toISOString());
    assert.deepEqual([o.final_total, o.advance_amount, o.advance_paid, o.balance], [1850, 925, true, 925]);
    assert.deepEqual(actions(s), ['CREATED', 'CONFIRMED']);
    const h = A.getAdminOrder(db, s).history[1];
    assert.deepEqual(h.changes.status, ['PENDING', 'CONFIRMED']);
    assert.equal(h.actor, 'ADMIN');
  });

  test('admin corrects the distance band and slot while confirming', () => {
    const s = place({ fulfilment: 'DELIVERY', address: 'Far away', distance_band: 'NEAR', weight_kg: 0.5 }); // 450 + 150
    const o = A.confirmOrder(db, s, { distance_band: 'FAR', delivery_date: '2026-12-02', delivery_time: '11:00' }, { now: NOW });
    assert.deepEqual([o.delivery_charge, o.final_total, o.advance_amount], [250, 700, 350]);
    assert.deepEqual([o.delivery_date, o.delivery_time], ['2026-12-02', '11:00']);
  });

  test('custom cake needs a final price; admin may set the advance', () => {
    const s = place({ cake_type: 'CUSTOM', cake_id: undefined, weight_kg: 2, delivery_date: '2026-12-03',
      custom: { flavour_ids: [id('Vanilla')], design: 'Castle' } });
    rejects(() => A.confirmOrder(db, s, {}, { now: NOW }), 400, 'final_total');
    const o = A.confirmOrder(db, s, { final_total: 2200, advance_amount: 1000 }, { now: NOW });
    assert.deepEqual([o.final_total, o.advance_amount, o.advance_paid], [2200, 1000, false]);
  });

  test('rejects bad amounts and repeat confirms', () => {
    const s = place();
    rejects(() => A.confirmOrder(db, s, { final_total: -5 }, { now: NOW }), 400, 'final_total');
    rejects(() => A.confirmOrder(db, s, { final_total: 900, advance_amount: 1000 }, { now: NOW }), 400, 'advance_amount');
    rejects(() => A.confirmOrder(db, s, { advance_paid: 'yes' }, { now: NOW }), 400, 'advance_paid');
    A.confirmOrder(db, s, {}, { now: NOW });
    rejects(() => A.confirmOrder(db, s, {}, { now: NOW }), 409);
    rejects(() => A.confirmOrder(db, 'NOPE', {}, { now: NOW }), 404);
  });
});

describe('status flow', () => {
  test('CONFIRMED -> READY -> DELIVERED; wrong moves refused', () => {
    const s = place();
    rejects(() => A.setStatus(db, s, 'READY', { now: NOW }), 409); // still pending
    A.confirmOrder(db, s, {}, { now: NOW });
    rejects(() => A.setStatus(db, s, 'CANCELLED', { now: NOW }), 400); // cancel has its own action
    assert.equal(A.setStatus(db, s, 'READY', { now: NOW }).status, 'READY');
    assert.equal(A.setStatus(db, s, 'DELIVERED', { now: NOW }).status, 'DELIVERED');
    rejects(() => A.setStatus(db, s, 'READY', { now: NOW }), 409);
    rejects(() => A.editOrder(db, s, { remarks: 'x' }, { now: NOW }), 409);
    rejects(() => A.cancelOrder(db, s, {}, { now: NOW }), 409);
    assert.deepEqual(actions(s), ['CREATED', 'CONFIRMED', 'STATUS', 'STATUS']);
  });
});

describe('edit', () => {
  test('any field, validated like a booking, with a diff in history', () => {
    const s = place({ message_on_cake: 'Happy Birthday' });
    const o = A.editOrder(db, s, { customer_name: 'Priya K', mobile: '+91 91234 56789', message_on_cake: 'Happy 5th Birthday', admin_notes: 'VIP' }, { now: NOW });
    assert.deepEqual([o.customer_name, o.mobile, o.message_on_cake, o.admin_notes], ['Priya K', '9123456789', 'Happy 5th Birthday', 'VIP']);
    const h = o.history.at(-1);
    assert.equal(h.action, 'EDIT');
    assert.deepEqual(h.changes.customer_name, ['Priya', 'Priya K']);
    assert.deepEqual(Object.keys(h.changes).sort(), ['admin_notes', 'customer_name', 'message_on_cake', 'mobile']);
    rejects(() => A.editOrder(db, s, { mobile: '123' }, { now: NOW }), 400, 'mobile');
    rejects(() => A.editOrder(db, s, { serial: 'X', receipt_token: 'y' }, { now: NOW }), 400);
    rejects(() => A.editOrder(db, s, { delivery_time: '22:00' }, { now: NOW }), 400, 'delivery_time');
  });

  test('no real change -> no history entry', () => {
    const s = place();
    A.editOrder(db, s, { customer_name: 'Priya' }, { now: NOW });
    assert.deepEqual(actions(s), ['CREATED']);
  });

  test('admin may choose any slot inside opening hours (no earliest-time rule)', () => {
    const s = place({ weight_kg: 2, delivery_time: '18:00' });
    assert.equal(A.editOrder(db, s, { delivery_time: '11:00' }, { now: NOW }).delivery_time, '11:00');
  });

  test('changing the cake re-prices it; totals follow; admin price overrides stick', () => {
    const s = place({ fulfilment: 'DELIVERY', address: 'Madurai', distance_band: 'NEAR' }); // BF 1 kg 900 + 150
    A.confirmOrder(db, s, {}, { now: NOW }); // final 1050
    let o = A.editOrder(db, s, { cake_id: id('Chocolate Truffle') }, { now: NOW }); // 1000 -> near rate 50
    assert.deepEqual([o.cake_name, o.cake_price, o.delivery_charge, o.est_total, o.final_total], ['Chocolate Truffle', 1000, 50, 1050, 1050]);
    o = A.editOrder(db, s, { cake_type: 'SIGNATURE', cake_id: id('Red Velvet'), weight_kg: 1.5 }, { now: NOW });
    assert.deepEqual([o.cake_name, o.cake_price, o.final_total], ['Red Velvet', 1950, 2000]);
    o = A.editOrder(db, s, { final_total: 1900 }, { now: NOW }); // discount
    assert.equal(o.final_total, 1900);
    o = A.editOrder(db, s, { remarks: 'Extra candles' }, { now: NOW });
    assert.equal(o.final_total, 1900); // unrelated edit keeps the admin's price
    rejects(() => A.editOrder(db, s, { weight_kg: 2 }, { now: NOW }), 400, 'weight_kg'); // 2 kg not a Signature weight
    rejects(() => A.editOrder(db, s, { cake_type: 'REGULAR' }, { now: NOW }), 400, 'cake_id'); // Red Velvet is not Regular
  });

  test('switching to a custom cake needs custom details; photos are kept on later edits', () => {
    const s = place();
    rejects(() => A.editOrder(db, s, { cake_type: 'CUSTOM' }, { now: NOW }), 400, 'custom.flavour_ids');
    let o = A.editOrder(db, s, { cake_type: 'CUSTOM', cake_id: null, weight_kg: 1.5,
      custom: { flavour_ids: [id('Black Forest'), id('Red Velvet')], design: 'Hearts' } }, { now: NOW });
    assert.deepEqual([o.cake_name, o.cake_price], ['Custom cake (Black Forest + Red Velvet)', 1200]);
    db.prepare('UPDATE orders SET custom_details = json_set(custom_details, \'$.photos\', json(\'["uploads/custom/a.jpg"]\')) WHERE serial = ?').run(s);
    o = A.editOrder(db, s, { custom: { design: 'Hearts and stars' } }, { now: NOW });
    assert.equal(o.custom.design, 'Hearts and stars');
    assert.equal(o.custom.photo_urls.length, 1);
    assert.equal(o.cake_price, 1200);
  });
});

describe('cancel', () => {
  test('inside the window: paid advance refunded', () => {
    const s = place();
    A.confirmOrder(db, s, { advance_paid: true }, { now: NOW });
    const o = A.cancelOrder(db, s, { reason: 'Plans changed' }, { now: ist('2026-12-01 12:59') });
    assert.deepEqual([o.status, o.refund_amount, o.cancel_reason], ['CANCELLED', 450, 'Plans changed']);
    assert.equal(o.history.at(-1).changes.within_window, true);
  });

  test('after the window: no refund (admin may override)', () => {
    const s1 = place();
    A.confirmOrder(db, s1, { advance_paid: true }, { now: NOW });
    assert.equal(A.cancelOrder(db, s1, {}, { now: ist('2026-12-01 13:01') }).refund_amount, 0);
    const s2 = place();
    A.confirmOrder(db, s2, { advance_paid: true }, { now: NOW });
    assert.equal(A.cancelOrder(db, s2, { refund_amount: 200 }, { now: ist('2026-12-01 15:00') }).refund_amount, 200);
    const s3 = place();
    A.confirmOrder(db, s3, { advance_paid: true }, { now: NOW });
    rejects(() => A.cancelOrder(db, s3, { refund_amount: 451 }, { now: NOW }), 400, 'refund_amount');
  });

  test('unpaid advance -> nothing to refund', () => {
    const s = place();
    assert.equal(A.cancelOrder(db, s, {}, { now: NOW }).refund_amount, 0);
  });

  test('a shop-stock piece goes back to stock', () => {
    db.prepare("INSERT INTO daily_stock (cake_id, weight_kg, day, qty) VALUES (?, 0.5, '2026-12-01', 1)").run(id('Cashew Nut'));
    const s = place({ cake_type: 'SIGNATURE', cake_id: id('Cashew Nut'), weight_kg: 0.5, delivery_time: '11:00' });
    assert.equal(stock('Cashew Nut'), 0);
    const o = A.cancelOrder(db, s, {}, { now: NOW });
    assert.equal(stock('Cashew Nut'), 1);
    assert.equal(o.history.at(-1).changes.stock_returned, true);
    assert.equal(o.from_shop_stock, false);
  });
});

describe('rebook', () => {
  test('new PENDING order with a new serial; old one REBOOKED; advance carried over', () => {
    const old = place();
    A.confirmOrder(db, old, { advance_paid: true }, { now: NOW });
    const n = A.rebookOrder(db, old, { delivery_date: '2026-12-04', delivery_time: '16:00', cake_id: id('Pineapple') }, { now: NOW });
    assert.notEqual(n.serial, old);
    assert.deepEqual([n.status, n.rebooked_from, n.cake_name, n.cake_price, n.delivery_date], ['PENDING', old, 'Pineapple', 800, '2026-12-04']);
    assert.deepEqual([n.advance_amount, n.advance_paid, n.final_total], [450, true, null]);
    assert.deepEqual([row(old).status, row(old).rebooked_to], ['REBOOKED', n.serial]);
    assert.deepEqual(actions(old), ['CREATED', 'CONFIRMED', 'REBOOKED']);
    assert.equal(n.history[0].changes.rebooked_from, old);
    rejects(() => A.rebookOrder(db, old, {}, { now: NOW }), 409);
  });
});

describe('customer change requests', () => {
  const request = (serial, kind, details, at) =>
    db.prepare('INSERT INTO change_requests (order_id, kind, details, created_at) VALUES (?, ?, ?, ?)')
      .run(row(serial).id, kind, JSON.stringify(details), at.toISOString()).lastInsertRowid;

  test('cancel request: the refund window is judged at request time, not approval time', () => {
    const s = place();
    A.confirmOrder(db, s, { advance_paid: true }, { now: NOW });
    const r = request(s, 'CANCEL', { reason: 'Sick' }, ist('2026-12-01 12:30')); // inside 3 h
    assert.equal(A.listChangeRequests(db).some((x) => x.id === r && x.serial === s), true);
    const o = A.approveChangeRequest(db, Number(r), { note: 'Refund by UPI' }, { now: ist('2026-12-01 18:00') });
    assert.deepEqual([o.status, o.refund_amount, o.cancel_reason], ['CANCELLED', 450, 'Sick']);
    const cr = o.change_requests[0];
    assert.deepEqual([cr.status, cr.admin_note], ['APPROVED', 'Refund by UPI']);
    rejects(() => A.approveChangeRequest(db, Number(r), {}, { now: NOW }), 409); // already done
  });

  test('change request applies the changes (admin can adjust them)', () => {
    const s = place();
    const r = request(s, 'CHANGE', { changes: { message_on_cake: 'Happy Anniversary', delivery_time: '19:00' } }, NOW);
    const o = A.approveChangeRequest(db, Number(r), { overrides: { delivery_time: '19:30' } }, { now: NOW });
    assert.deepEqual([o.message_on_cake, o.delivery_time], ['Happy Anniversary', '19:30']);
    assert.equal(o.history.at(-1).action, 'CHANGE_REQUEST');
  });

  test('rebook request makes a new order', () => {
    const s = place();
    const r = request(s, 'REBOOK', { changes: { delivery_date: '2026-12-05' } }, NOW);
    const o = A.approveChangeRequest(db, Number(r), {}, { now: NOW });
    assert.equal(o.rebooked_from, s);
    assert.equal(row(s).status, 'REBOOKED');
  });

  test('a failing approval changes nothing (request stays pending)', () => {
    const s = place();
    const r = request(s, 'CHANGE', { changes: { mobile: 'bad' } }, NOW);
    rejects(() => A.approveChangeRequest(db, Number(r), {}, { now: NOW }), 400, 'mobile');
    assert.equal(db.prepare('SELECT status FROM change_requests WHERE id = ?').get(r).status, 'PENDING');
  });

  test('reject', () => {
    const s = place();
    const r = request(s, 'CANCEL', {}, NOW);
    const o = A.rejectChangeRequest(db, Number(r), { note: 'After the 3-hour window' }, { now: NOW });
    assert.equal(o.status, 'PENDING');
    assert.deepEqual([o.change_requests[0].status, o.history.at(-1).action], ['REJECTED', 'REQUEST_REJECTED']);
    rejects(() => A.rejectChangeRequest(db, 99999, {}, { now: NOW }), 404);
    rejects(() => A.listChangeRequests(db, 'NOPE'), 400);
  });
});
