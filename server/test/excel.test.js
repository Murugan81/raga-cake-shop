import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import ExcelJS from 'exceljs';

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-excel-'));
process.env.DATA_DIR = DATA;
const { db } = await import('../src/db/index.js');
const { createOrder } = await import('../src/orders/create.js');
const { createExcelSync, writeExcel, EXCEL_FILE } = await import('../src/excel.js');
const { createApp } = await import('../src/app.js');

const ist = (s) => new Date(`${s.replace(' ', 'T')}:00+05:30`);
const id = (name) => db.prepare('SELECT id FROM cakes WHERE name = ?').get(name).id;
const order = (o = {}, now = ist('2026-12-01 10:00')) =>
  createOrder(db, {
    occasion: 'BIRTHDAY', cake_type: 'REGULAR', cake_id: id('Black Forest'), weight_kg: 1,
    customer_name: 'Priya', mobile: '9876543210', delivery_date: '2026-12-01', delivery_time: '18:00',
    fulfilment: 'PICKUP', ...o,
  }, [], now);

async function read(file = EXCEL_FILE) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(file);
  const sheet = (name) => {
    const ws = wb.getWorksheet(name);
    const rows = [];
    ws.eachRow((r) => rows.push(r.values.slice(1)));
    return { ws, header: rows[0], rows: rows.slice(1) };
  };
  return { names: wb.worksheets.map((w) => w.name), booking: sheet('Order Booking'), confirm: sheet('Booking Confirm') };
}

after(() => {
  db.close();
  fs.rmSync(DATA, { recursive: true, force: true });
});

describe('workbook contents', () => {
  let a, b, c;
  before(async () => {
    a = order({ message_on_cake: 'Happy Birthday', remarks: 'Less sugar' });
    b = order({
      occasion: 'OTHER', occasion_other: 'Anniversary', weight_kg: 2, delivery_date: '2026-12-02', delivery_time: '10:30',
      fulfilment: 'DELIVERY', address: '12 Anna Nagar, Madurai', landmark: 'Near temple', distance_band: 'NEAR',
    });
    c = order({
      cake_type: 'CUSTOM', cake_id: undefined, weight_kg: 1.5, delivery_date: '2026-12-03', delivery_time: '19:30',
      fulfilment: 'DELIVERY', address: 'KK Nagar', distance_band: 'FAR',
      custom: { flavour_ids: [id('Vanilla'), id('Red Velvet')], design: 'Floral' },
    });
    // simulate admin confirming order b (confirm flow comes in the admin step)
    db.prepare(`UPDATE orders SET status = 'CONFIRMED', confirmed_at = ?, final_total = 1850, advance_amount = 925,
                advance_paid = 1, admin_notes = 'Call before delivery' WHERE serial = ?`).run('2026-12-01T05:00:00.000Z', b.serial);
    await writeExcel(db);
  });

  test('two sheets with the exact column headers from CLAUDE.md', async () => {
    const x = await read();
    assert.deepEqual(x.names, ['Order Booking', 'Booking Confirm']);
    assert.deepEqual(x.booking.header, ['Serial No', 'Booked At', 'Customer Name', 'Mobile', 'Occasion', 'Cake Type', 'Cake Name',
      'Weight', 'Est. Price', 'Delivery Date', 'Delivery Time', 'Pickup/Delivery', 'Address', 'Message on Cake', 'Remarks', 'Status']);
    assert.deepEqual(x.confirm.header, ['Serial No', 'Confirmed At', 'Customer Name', 'Mobile', 'Cake Name', 'Weight', 'Final Price',
      'Advance', 'Balance', 'Delivery Date', 'Delivery Time', 'Notes', 'Status']);
  });

  test('"Order Booking" has every order with readable values', async () => {
    const { booking } = await read();
    assert.equal(booking.rows.length, 3);
    const [ra, rb, rc] = booking.rows;

    assert.equal(ra[0], a.serial);
    assert.equal(ra[1].toISOString(), '2026-12-01T10:00:00.000Z'); // shows 10:00 AM (India time) in Excel
    assert.deepEqual(ra.slice(2, 11).map((v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v)),
      ['Priya', '9876543210', 'Birthday', 'Regular Cakes', 'Black Forest', '1 kg', 900, '2026-12-01', '6:00 PM']);
    assert.deepEqual(ra.slice(11), ['Pickup', '', 'Happy Birthday', 'Less sugar', 'Pending']);

    assert.equal(rb[4], 'Other Celebration: Anniversary');
    assert.equal(rb[8], 1850);
    assert.equal(rb[10], '10:30 AM');
    assert.equal(rb[11], 'Delivery (up to 3 km)');
    assert.equal(rb[12], '12 Anna Nagar, Madurai, Landmark: Near temple');
    assert.equal(rb[15], 'Confirmed');

    assert.equal(rc[5], 'Customize Cake');
    assert.equal(rc[6], 'Custom cake (Vanilla + Red Velvet)');
    assert.equal(rc[7], '1.5 kg');
    assert.equal(rc[8], 1450); // 1200 + 250 far delivery
    assert.equal(rc[11], 'Delivery (above 3 km)');
  });

  test('"Booking Confirm" only has confirmed orders, with balance', async () => {
    const { confirm } = await read();
    assert.equal(confirm.rows.length, 1);
    const r = confirm.rows[0];
    assert.equal(r[0], b.serial);
    assert.equal(r[1].toISOString(), '2026-12-01T10:30:00.000Z'); // 05:00 UTC -> 10:30 AM India
    assert.deepEqual(r.slice(6, 9), [1850, 925, 925]);
    assert.equal(r[11], 'Advance paid. Call before delivery');
    assert.equal(r[12], 'Confirmed');
  });

  test('formatting: rupees, dates, mobile as text, frozen header, filter', async () => {
    const { booking } = await read();
    const row2 = booking.ws.getRow(2);
    assert.equal(row2.getCell(9).numFmt, '"₹"#,##0');
    assert.equal(row2.getCell(10).numFmt, 'dd-mmm-yyyy');
    assert.equal(typeof row2.getCell(4).value, 'string');
    assert.equal(booking.ws.views[0].state, 'frozen');
    assert.ok(booking.ws.autoFilter);
  });
});

describe('write queue', () => {
  test('a burst of changes is coalesced and the file ends up matching the DB', async () => {
    const sync = createExcelSync(db);
    const before = db.prepare('SELECT COUNT(*) AS n FROM orders').get().n;
    for (let i = 0; i < 20; i++) {
      order({ customer_name: `Burst ${i}` });
      sync.schedule();
    }
    await sync.flush();
    assert.ok(sync.writes <= 2, `expected <= 2 rebuilds, got ${sync.writes}`);
    assert.equal((await read()).booking.rows.length, before + 20);
    assert.deepEqual(fs.readdirSync(DATA).filter((f) => f.endsWith('.tmp')), []);
  });

  test('changes made while a write is running are included in a follow-up write', async () => {
    const sync = createExcelSync(db);
    sync.schedule();
    const late = order({ customer_name: 'Late arrival' }); // DB changes while write #1 is in progress
    sync.schedule();
    await sync.flush();
    const names = (await read()).booking.rows.map((r) => r[0]);
    assert.ok(names.includes(late.serial));
    assert.equal(sync.writes, 2);
  });

  test('a failed write is logged, not thrown, and the next change retries', async () => {
    const dir = path.join(DATA, 'not-yet');
    const errors = [];
    const sync = createExcelSync(db, path.join(dir, 'x.xlsx'), { log: { error: (...a) => errors.push(a.join(' ')) } });
    await sync.schedule();
    assert.ok(sync.lastError);
    assert.match(errors[0], /Excel sync failed/);

    fs.mkdirSync(dir);
    await sync.schedule();
    assert.equal(sync.lastError, null);
    assert.ok(fs.existsSync(path.join(dir, 'x.xlsx')));
  });

  test('a deleted file is recreated on the next sync', async () => {
    fs.rmSync(EXCEL_FILE);
    const sync = createExcelSync(db);
    await sync.schedule();
    assert.ok(fs.existsSync(EXCEL_FILE));
  });

  test('a new booking over HTTP lands in the sheet', async () => {
    const sync = createExcelSync(db);
    const server = createApp(db, { excel: sync }).listen(0);
    await new Promise((r) => server.once('listening', r));
    const url = `http://127.0.0.1:${server.address().port}`;
    try {
      const av = await (await fetch(`${url}/api/availability?type=REGULAR&cake_id=${id('Pineapple')}&weight=1`)).json();
      const res = await fetch(`${url}/api/orders`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ occasion: 'WEDDING', cake_type: 'REGULAR', cake_id: id('Pineapple'), weight_kg: 1, customer_name: 'Kavi',
          mobile: '9123456789', delivery_date: av.days[0].date, delivery_time: av.days[0].slots[0], fulfilment: 'PICKUP' }),
      });
      assert.equal(res.status, 201);
      const { serial } = await res.json();
      await sync.flush();
      const row = (await read()).booking.rows.find((r) => r[0] === serial);
      assert.deepEqual([row[2], row[4], row[6]], ['Kavi', 'Wedding Day', 'Pineapple']);
    } finally {
      server.close();
    }
  });
});
