// Customer list, built from orders (CLAUDE.md section 6): one row per mobile number.
import ExcelJS from 'exceljs';
import { shop } from '../config.js';
import { OrderError } from '../orders/common.js';

const OFFSET_MS = shop.locale.utc_offset_minutes * 60_000;

export function listCustomers(db, { q } = {}) {
  const text = typeof q === 'string' ? q.trim() : '';
  if (text.length > 60) throw new OrderError('Search text too long');
  const like = `%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
  const rows = db.prepare(`
    SELECT o.mobile,
           (SELECT customer_name FROM orders x WHERE x.mobile = o.mobile ORDER BY booked_at DESC, id DESC LIMIT 1) AS name,
           COUNT(*) AS order_count,
           SUM(CASE WHEN status NOT IN ('CANCELLED','REBOOKED') THEN 1 ELSE 0 END) AS active_orders,
           MAX(booked_at) AS last_booked_at,
           (SELECT serial FROM orders x WHERE x.mobile = o.mobile ORDER BY booked_at DESC, id DESC LIMIT 1) AS last_serial,
           SUM(CASE WHEN status = 'DELIVERED' THEN COALESCE(final_total, est_total) ELSE 0 END) AS delivered_value
    FROM orders o
    ${text ? "WHERE o.mobile LIKE @like ESCAPE '\\' OR o.customer_name LIKE @like ESCAPE '\\'" : ''}
    GROUP BY o.mobile
    ORDER BY last_booked_at DESC`).all(text ? { like } : {});
  return { customers: rows, total: rows.length };
}

export async function customersWorkbook(db) {
  const wb = new ExcelJS.Workbook();
  wb.creator = shop.shop.name;
  const ws = wb.addWorksheet('Customers', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.columns = [
    { header: 'Name', key: 'name', width: 24 },
    { header: 'Mobile', key: 'mobile', width: 14, style: { numFmt: '@' } },
    { header: 'Orders', key: 'order_count', width: 9 },
    { header: 'Active orders', key: 'active_orders', width: 13 },
    { header: 'Last booking', key: 'last', width: 20, style: { numFmt: 'dd-mmm-yyyy h:mm AM/PM' } },
    { header: 'Last booking no', key: 'last_serial', width: 18 },
    { header: 'Delivered value', key: 'delivered_value', width: 15, style: { numFmt: `"${shop.locale.currency_symbol}"#,##0` } },
  ];
  ws.getRow(1).font = { bold: true };
  for (const c of listCustomers(db).customers) ws.addRow({ ...c, last: new Date(Date.parse(c.last_booked_at) + OFFSET_MS) });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 7 } };
  return wb.xlsx.writeBuffer();
}
