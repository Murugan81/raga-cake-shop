// Excel workbook (file name from config booking.excel_filename; CLAUDE.md section 7). SQLite is the master copy:
// the whole workbook is rebuilt from the DB, written to a temp file and renamed
// into place, so the file on disk is never half-written. A single-runner queue
// coalesces bursts of changes into as few rebuilds as possible and never runs
// two writes at once.
import fs from 'node:fs';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import ExcelJS from 'exceljs';
import { config, shop } from './config.js';
import { getSettings } from './settings.js';
import { CUSTOM_TYPE } from './shop-config.js';

export const EXCEL_FILE = path.join(config.dataDir, shop.booking.excel_filename);

const OFFSET_MS = shop.locale.utc_offset_minutes * 60_000;
const STATUS = { PENDING: 'Pending', CONFIRMED: 'Confirmed', READY: 'Ready', DELIVERED: 'Delivered', CANCELLED: 'Cancelled', REBOOKED: 'Rebooked' };

// Excel has no time zones: shift UTC timestamps so the cell shows shop time.
const istCell = (iso) => (iso ? new Date(Date.parse(iso) + OFFSET_MS) : null);
const dateCell = (ymd) => (ymd ? new Date(`${ymd}T00:00:00Z`) : null);
const time12 = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const address = (o) => [o.address, o.landmark && `Landmark: ${o.landmark}`].filter(Boolean).join(', ');

// Labels that depend on config/settings (occasion names, cake type names, delivery distance).
function labels(s) {
  const occ = Object.fromEntries(shop.occasions.map((x) => [x.code, x.label]));
  const types = { ...Object.fromEntries(Object.entries(s.cake_types).map(([k, t]) => [k, t.label])), [CUSTOM_TYPE]: s.custom_cake.label };
  return {
    occasion: (o) => (o.occasion_other ? `${occ[o.occasion] ?? o.occasion}: ${o.occasion_other}` : occ[o.occasion] ?? o.occasion),
    type: (o) => types[o.cake_type] ?? o.cake_type,
    fulfilment: (o) => (o.fulfilment === 'PICKUP' ? 'Pickup'
      : `Delivery (${o.distance_band === 'FAR' ? 'above' : 'up to'} ${s.delivery.near_km} km)`),
  };
}

const MONEY = `"${shop.locale.currency_symbol}"#,##0`;
const HEADER_ARGB = `FF${shop.theme.brand.slice(1).replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3').toUpperCase()}`;
const DATETIME = 'dd-mmm-yyyy h:mm AM/PM';
const DATE = 'dd-mmm-yyyy';

const sheets = (L) => ({
  booking: {
    name: 'Order Booking',
    columns: [
      { header: 'Serial No', width: 17, value: (o) => o.serial },
      { header: 'Booked At', width: 21, fmt: DATETIME, value: (o) => istCell(o.booked_at) },
      { header: 'Customer Name', width: 22, value: (o) => o.customer_name },
      { header: 'Mobile', width: 13, value: (o) => o.mobile },
      { header: 'Occasion', width: 20, value: L.occasion },
      { header: 'Cake Type', width: 15, value: L.type },
      { header: 'Cake Name', width: 30, value: (o) => o.cake_name },
      { header: 'Weight', width: 9, value: (o) => `${o.weight_kg} kg` },
      { header: 'Est. Price', width: 11, fmt: MONEY, value: (o) => o.est_total },
      { header: 'Delivery Date', width: 14, fmt: DATE, value: (o) => dateCell(o.delivery_date) },
      { header: 'Delivery Time', width: 13, value: (o) => time12(o.delivery_time) },
      { header: 'Pickup/Delivery', width: 22, value: L.fulfilment },
      { header: 'Address', width: 40, value: address },
      { header: 'Message on Cake', width: 26, value: (o) => o.message_on_cake ?? '' },
      { header: 'Remarks', width: 30, value: (o) => o.remarks ?? '' },
      { header: 'Status', width: 11, value: (o) => STATUS[o.status] },
    ],
    rows: (db) => db.prepare('SELECT * FROM orders ORDER BY booked_at, id').all(),
  },
  confirm: {
    name: 'Booking Confirm',
    columns: [
      { header: 'Serial No', width: 17, value: (o) => o.serial },
      { header: 'Confirmed At', width: 21, fmt: DATETIME, value: (o) => istCell(o.confirmed_at) },
      { header: 'Customer Name', width: 22, value: (o) => o.customer_name },
      { header: 'Mobile', width: 13, value: (o) => o.mobile },
      { header: 'Cake Name', width: 30, value: (o) => o.cake_name },
      { header: 'Weight', width: 9, value: (o) => `${o.weight_kg} kg` },
      { header: 'Final Price', width: 12, fmt: MONEY, value: (o) => o.final_total },
      { header: 'Advance', width: 11, fmt: MONEY, value: (o) => o.advance_amount ?? 0 },
      { header: 'Balance', width: 11, fmt: MONEY, value: (o) => (o.final_total ?? 0) - (o.advance_amount ?? 0) },
      { header: 'Delivery Date', width: 14, fmt: DATE, value: (o) => dateCell(o.delivery_date) },
      { header: 'Delivery Time', width: 13, value: (o) => time12(o.delivery_time) },
      { header: 'Notes', width: 40, value: (o) => [o.advance_amount ? (o.advance_paid ? 'Advance paid' : 'Advance not paid') : null, o.admin_notes].filter(Boolean).join('. ') },
      { header: 'Status', width: 11, value: (o) => STATUS[o.status] },
    ],
    rows: (db) => db.prepare('SELECT * FROM orders WHERE confirmed_at IS NOT NULL ORDER BY confirmed_at, id').all(),
  },
});

function addSheet(wb, db, def) {
  const ws = wb.addWorksheet(def.name, { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = def.columns.map((c, i) => ({ header: c.header, key: String(i), width: c.width, style: c.fmt ? { numFmt: c.fmt } : {} }));
  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_ARGB } };
  header.alignment = { vertical: 'middle' };
  ws.getColumn(4).numFmt = '@'; // mobile as text (no 9.88E+09)

  for (const o of def.rows(db)) ws.addRow(def.columns.map((c) => c.value(o)));
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: def.columns.length } };
  return ws;
}

export function buildWorkbook(db) {
  const wb = new ExcelJS.Workbook();
  wb.creator = shop.shop.name;
  wb.created = new Date();
  const defs = sheets(labels(getSettings(db)));
  addSheet(wb, db, defs.booking);
  addSheet(wb, db, defs.confirm);
  return wb;
}

/** Rebuild the workbook from `db` and atomically replace the file (runs on the calling thread). */
export async function writeExcelFile(db, file) {
  const tmp = `${file}.${process.pid}.tmp`;
  try {
    await buildWorkbook(db).xlsx.writeFile(tmp);
    fs.renameSync(tmp, file);
  } catch (err) {
    fs.rmSync(tmp, { force: true });
    throw err;
  }
}

/**
 * Rebuild in a worker thread with its own read-only DB connection, so a large
 * workbook (seconds at tens of thousands of orders) never freezes the website.
 */
export function writeExcel(db, file = EXCEL_FILE) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./excel-worker.js', import.meta.url), { workerData: { dbPath: db.name, file }, execArgv: [] });
    let failed = null;
    worker.once('message', (m) => { if (m?.error) failed = new Error(m.error); });
    worker.once('error', reject);
    worker.once('exit', (code) => {
      if (failed) reject(failed);
      else if (code !== 0) reject(new Error(`Excel worker exited with code ${code}`));
      else resolve();
    });
  });
}

/**
 * Write queue. schedule() after every create/confirm/change: if a write is
 * running, one more rebuild is queued (all changes since are included), so the
 * file always ends up matching the DB. Failures are logged, never thrown at customers.
 */
export function createExcelSync(db, file = EXCEL_FILE, { log = console } = {}) {
  let running = null;
  let again = false;
  let lastError = null;
  let writes = 0;

  async function loop() {
    do {
      again = false;
      try {
        await writeExcel(db, file);
        writes++;
        lastError = null;
      } catch (err) {
        lastError = err;
        log.error('Excel sync failed (will retry on next change):', err.message);
      }
    } while (again);
    running = null;
  }

  return {
    schedule() {
      if (running) again = true;
      else running = loop();
      return running;
    },
    /** Resolves once the file is up to date (for download & tests). */
    async flush() {
      while (running) await running;
    },
    get lastError() {
      return lastError;
    },
    get writes() {
      return writes;
    },
    file,
  };
}
