import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let db, nextSerial, getSettings, setSetting, getPublicMenu, migrate, seedMenu, seedSettings;

before(async () => {
  process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-test-'));
  ({ db } = await import('../src/db/index.js'));
  ({ nextSerial } = await import('../src/serial.js'));
  ({ getSettings, setSetting, seedSettings } = await import('../src/settings.js'));
  ({ getPublicMenu } = await import('../src/menu.js'));
  ({ migrate } = await import('../src/db/migrations.js'));
  ({ seedMenu } = await import('../src/db/seed.js'));
});
after(() => {
  db.close();
  fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
});

test('schema is created', () => {
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map((r) => r.name);
  for (const t of ['settings', 'cakes', 'cake_prices', 'daily_stock', 'serial_counters', 'orders', 'order_history', 'change_requests']) {
    assert.ok(tables.includes(t), `missing table ${t}`);
  }
  assert.equal(db.pragma('user_version', { simple: true }), 7);
});

test('menu is seeded with 7 Regular + 5 Signature cakes and correct prices', () => {
  const menu = getPublicMenu(db);
  assert.equal(menu.cakes.filter((c) => c.type === 'REGULAR').length, 7);
  assert.equal(menu.cakes.filter((c) => c.type === 'SIGNATURE').length, 5);

  const prices = (name) => Object.fromEntries(menu.cakes.find((c) => c.name === name).prices.map((p) => [p.weight_kg, p.price]));
  assert.deepEqual(prices('Black Forest'), { 0.5: 450, 1: 900, 2: 1800 });
  assert.deepEqual(prices('Chocolate Truffle'), { 0.5: 500, 1: 1000, 2: 2000 });
  assert.deepEqual(prices('Red Velvet'), { 0.5: 650, 1: 1300, 1.5: 1950 });
  assert.deepEqual(prices('Wine Cake'), { 0.5: 750, 1: 1500, 1.5: 2250 });
  assert.deepEqual(prices('Fruit & Nut'), { 0.5: 550, 1: 1100, 1.5: 1650 });
  assert.equal(menu.cakes.find((c) => c.name === 'Black Forest').photo, '/media/cakes/black-forest.svg');
  assert.deepEqual(menu.custom, { label: 'Customize Cake', image: '/media/cakes/custom-hero.svg', price_per_kg: 800, min_kg: 1, max_kg: 10, step_kg: 0.5, max_flavours: 6, max_photos: 3, max_photo_mb: 5 });
  assert.deepEqual(menu.cake_types.map((t) => t.code), ['REGULAR', 'SIGNATURE']);
});

test('re-running migrations and seeds changes nothing and keeps admin edits', () => {
  setSetting(db, 'advance_percent', 40);
  db.prepare("UPDATE cakes SET name = 'Choco Truffle' WHERE name = 'Chocolate Truffle'").run();

  migrate(db);
  seedSettings(db);
  assert.equal(seedMenu(db), 0);

  assert.equal(getSettings(db).advance_percent, 40);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cakes').get().n, 12);
  assert.ok(db.prepare("SELECT 1 FROM cakes WHERE name = 'Choco Truffle'").get());
  setSetting(db, 'advance_percent', 50);
});

test('unknown settings are rejected', () => {
  assert.throws(() => setSetting(db, 'not_a_setting', 1), /Unknown setting/);
});

test('serial numbers: <PREFIX>-YYMMDD-###, IST date, reset daily', () => {
  // 2026-12-01 20:00 UTC = 2026-12-02 01:30 IST -> counts as 2 Dec
  const lateUtc = new Date('2026-12-01T20:00:00Z');
  assert.equal(nextSerial(db, lateUtc), 'TCS-261202-001');
  assert.equal(nextSerial(db, lateUtc), 'TCS-261202-002');
  // 2026-12-01 10:00 UTC = 15:30 IST on 1 Dec -> separate counter
  assert.equal(nextSerial(db, new Date('2026-12-01T10:00:00Z')), 'TCS-261201-001');
  assert.equal(nextSerial(db, new Date('2026-12-02T05:00:00Z')), 'TCS-261202-003');
});

test('serial counter rolls back with a failed order transaction', () => {
  const when = new Date('2026-12-05T06:00:00Z');
  assert.throws(() =>
    db.transaction(() => {
      nextSerial(db, when);
      throw new Error('order insert failed');
    })()
  );
  assert.equal(nextSerial(db, when), 'TCS-261205-001');
});

test('database constraints reject bad data', () => {
  assert.throws(() => db.prepare("INSERT INTO cakes (name, type, active) VALUES ('X', 'REGULAR', 2)").run(), /CHECK/);
  assert.throws(() => db.prepare('INSERT INTO cake_prices (cake_id, weight_kg, price) VALUES (9999, 1, 100)').run(), /FOREIGN KEY/);
});

test('menu badges use limited-stock daily count (Signature 1/2 kg)', async () => {
  const { stockDay } = await import('../src/menu.js');
  const now = new Date();
  const rv = db.prepare("SELECT id FROM cakes WHERE name = 'Red Velvet'").get().id;
  const half = () => getPublicMenu(db, now).cakes.find((c) => c.id === rv).prices.find((p) => p.weight_kg === 0.5);

  assert.deepEqual([half().ready, half().in_shop_stock], ['LONG_PREP', 0]); // no stock set today -> default 0
  db.prepare('INSERT INTO daily_stock (cake_id, weight_kg, day, qty) VALUES (?, 0.5, ?, 2)').run(rv, stockDay(now, getSettings(db)));
  assert.deepEqual([half().ready, half().in_shop_stock], ['IN_SHOP', 2]);

  const bf = getPublicMenu(db, now).cakes.find((c) => c.name === 'Black Forest').prices;
  assert.deepEqual(bf.map((p) => p.ready), ['IN_SHOP', 'IN_SHOP', 'LONG_PREP']);
  assert.equal(bf[0].in_shop_stock, undefined);
});

test('availability lookup validates cake, type and weight', async () => {
  const { getAvailability, checkDeliverySlot } = await import('../src/availability.js');
  const bf = db.prepare("SELECT id FROM cakes WHERE name = 'Black Forest'").get().id;
  const rv = db.prepare("SELECT id FROM cakes WHERE name = 'Red Velvet'").get().id;

  assert.match(getAvailability(db, { type: 'MEGA' }).error, /cake type/);
  assert.match(getAvailability(db, { type: 'REGULAR' }).error, /Choose a cake/);
  assert.match(getAvailability(db, { type: 'SIGNATURE', cakeId: bf, weightKg: 1 }).error, /not available/);
  assert.match(getAvailability(db, { type: 'REGULAR', cakeId: bf, weightKg: 1.5 }).error, /Allowed weights/);
  assert.ok(getAvailability(db, { type: 'CUSTOM', weightKg: 2 }).days.length > 0);

  db.prepare('UPDATE cakes SET active = 0 WHERE id = ?').run(rv);
  assert.match(getAvailability(db, { type: 'SIGNATURE', cakeId: rv, weightKg: 1 }).error, /not available/);
  db.prepare('UPDATE cakes SET active = 1 WHERE id = ?').run(rv);

  // 2 Dec 10:00 IST, Regular 2 kg -> 18:00 earliest
  const now = new Date('2026-12-02T04:30:00Z');
  assert.equal(checkDeliverySlot(db, { type: 'REGULAR', cakeId: bf, weightKg: 2 }, '2026-12-02', '18:00', now).ok, true);
  assert.equal(checkDeliverySlot(db, { type: 'REGULAR', cakeId: bf, weightKg: 2 }, '2026-12-02', '17:30', now).ok, false);
});

test('cakes marked "new" in the seed are added once to an existing menu, as New arrivals', async () => {
  const Database = (await import('better-sqlite3')).default;
  const { addNewSeedCakes } = await import('../src/db/seed.js');
  const mem = new Database(':memory:');
  migrate(mem);
  seedSettings(mem);
  const base = { type: 'REGULAR', prices: { 0.5: 400, 1: 800, 2: 1600 } };
  const first = { cakes: [{ ...base, name: 'Old Favourite' }] };
  assert.equal(seedMenu(mem, first), 1);
  const later = { cakes: [{ ...base, name: 'Old Favourite' }, { ...base, name: 'Rosewater', new: true, photo: '/media/cakes/x.svg' }, { ...base, name: 'old favourite', new: true }] };
  assert.equal(seedMenu(mem, later), 1);                     // existing menu -> only the new cake is added
  const row = mem.prepare("SELECT * FROM cakes WHERE name = 'Rosewater'").get();
  assert.deepEqual([row.is_new, row.photo, row.sort_order], [1, '/media/cakes/x.svg', 2]);
  assert.equal(mem.prepare('SELECT COUNT(*) AS n FROM cake_prices WHERE cake_id = ?').get(row.id).n, 3);
  assert.equal(mem.prepare("SELECT COUNT(*) AS n FROM cakes WHERE name = 'Old Favourite' COLLATE NOCASE").get().n, 1); // same name -> not doubled
  mem.prepare("UPDATE cakes SET name = 'Rose Special', active = 0 WHERE id = ?").run(row.id);   // owner renames / hides it
  assert.equal(addNewSeedCakes(mem, later), 0);              // never added again
  // a fresh shop gets everything at once, "new" ones flagged
  const fresh = new Database(':memory:');
  migrate(fresh);
  assert.equal(seedMenu(fresh, later), 3);
  assert.equal(fresh.prepare("SELECT is_new FROM cakes WHERE name = 'Rosewater'").get().is_new, 1);
  assert.equal(addNewSeedCakes(fresh, later), 0);
  mem.close();
  fresh.close();
});
