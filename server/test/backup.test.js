import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import Database from 'better-sqlite3';

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-backup-'));
process.env.DATA_DIR = DATA;
const { db } = await import('../src/db/index.js');
const { createOrder } = await import('../src/orders/create.js');
const { runBackup } = await import('../src/backup.js');
const { writeExcel, EXCEL_FILE } = await import('../src/excel.js');

after(() => {
  db.close();
  fs.rmSync(DATA, { recursive: true, force: true });
});

test('backup: consistent DB snapshot + Excel + uploads in one archive; old ones pruned', async () => {
  const id = db.prepare("SELECT id FROM cakes WHERE name = 'Black Forest'").get().id;
  const now = new Date('2026-12-01T04:30:00Z');
  for (let i = 0; i < 3; i++) {
    createOrder(db, { occasion: 'BIRTHDAY', cake_type: 'REGULAR', cake_id: id, weight_kg: 1, customer_name: `C${i}`, mobile: '9876543210',
      delivery_date: '2026-12-01', delivery_time: '18:00', fulfilment: 'PICKUP' }, [], now);
  }
  await writeExcel(db);
  fs.mkdirSync(path.join(DATA, 'uploads/custom'), { recursive: true });
  fs.writeFileSync(path.join(DATA, 'uploads/custom/a.png'), 'img');
  fs.mkdirSync(path.join(DATA, 'media/uploads'), { recursive: true });
  fs.writeFileSync(path.join(DATA, 'media/uploads/b.jpg'), 'img2');

  // an old backup (20 days) and an unrelated file that must stay
  const dir = path.join(DATA, 'backups');
  fs.mkdirSync(dir);
  const old = path.join(dir, 'shop-backup-20261110-0200.tar.gz');
  fs.writeFileSync(old, 'old');
  fs.utimesSync(old, new Date('2026-11-10'), new Date('2026-11-10'));
  fs.writeFileSync(path.join(dir, 'notes.txt'), 'keep me');

  const r = await runBackup({ dataDir: DATA, excelFile: EXCEL_FILE, offsetMinutes: 330, now: new Date('2026-12-01T20:45:00Z') });
  assert.equal(path.basename(r.file), 'shop-backup-20261202-0215.tar.gz'); // shop time (IST)
  assert.equal(r.orders, 3);
  assert.deepEqual(r.removed, ['shop-backup-20261110-0200.tar.gz']);
  assert.ok(fs.existsSync(path.join(dir, 'notes.txt')));
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith('.')), []); // no temp folder left

  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-restore-'));
  execFileSync('tar', ['-xzf', r.file, '-C', out]);
  const files = execFileSync('tar', ['-tzf', r.file]).toString();
  for (const f of ['./shop.db', './test-orders.xlsx', './uploads/custom/a.png', './media/uploads/b.jpg', './BACKUP.json']) assert.ok(files.includes(f), f);
  assert.ok(!files.includes('backups'), 'never backs up the backups folder');
  assert.ok(!files.includes('shop.db-wal') && !files.includes('shop.db-shm'), 'one self-contained database file');
  const restored = new Database(path.join(out, 'shop.db'), { readonly: true });
  assert.equal(restored.prepare('SELECT COUNT(*) AS n FROM orders').get().n, 3);
  assert.equal(restored.pragma('integrity_check', { simple: true }), 'ok');
  restored.close();
  fs.rmSync(out, { recursive: true, force: true });
});

test('backup fails loudly when there is no database', async () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'shop-nodb-'));
  await assert.rejects(runBackup({ dataDir: empty }));
  assert.deepEqual(fs.readdirSync(path.join(empty, 'backups')), []); // nothing half-made left
  fs.rmSync(empty, { recursive: true, force: true });
});
