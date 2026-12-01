import { shopDateTime } from '../../lib/shopTime.js';

const ACTION = {
  CREATED: 'Booked', CONFIRMED: 'Confirmed', STATUS: 'Status changed', EDIT: 'Edited', CANCELLED: 'Cancelled', REBOOKED: 'Rebooked',
  REQUEST: 'Customer request', CHANGE_REQUEST: 'Change request applied', REQUEST_REJECTED: 'Request rejected', PAYMENT_SCREENSHOT: 'Payment screenshot sent',
  RECEIPT_SENT: 'Receipt sent on WhatsApp', RECEIPT_RECEIVED: 'Marked: customer received receipt', RECEIPT_NOT_RECEIVED: 'Receipt mark removed',
};
const LABEL = {
  cake_name: 'Cake', weight_kg: 'Weight', delivery_date: 'Date', delivery_time: 'Time', customer_name: 'Name', mobile: 'Mobile',
  fulfilment: 'Pickup/Delivery', address: 'Address', landmark: 'Landmark', distance_band: 'Distance', message_on_cake: 'Message',
  remarks: 'Remarks', cake_price: 'Cake price', delivery_charge: 'Delivery charge', est_total: 'Estimate', final_total: 'Final total',
  advance_amount: 'Advance', advance_paid: 'Advance paid', admin_notes: 'Notes', status: 'Status', refund_amount: 'Refund',
  cancel_reason: 'Reason', rebooked_to: 'New booking', occasion: 'Occasion', occasion_other: 'Occasion text',
};
const HIDE = new Set(['custom_details', 'cake_id', 'cake_type', 'confirmed_at', 'cancelled_at', 'from_shop_stock']);
const show = (v) => (v === null || v === '' ? '—' : v === true || v === 1 ? 'yes' : v === false || v === 0 ? 'no' : String(v));

export function History({ items, offset }) {
  return (
    <ol className="space-y-2">
      {items.map((h, i) => {
        const c = h.changes ?? {};
        const diffs = Object.entries(c).filter(([k, v]) => Array.isArray(v) && v.length === 2 && !HIDE.has(k));
        const extras = [c.within_window !== undefined && (c.within_window ? 'inside the cancel window' : 'after the cancel window'),
          c.stock_returned && 'shop stock returned', c.rebooked_from && `from ${c.rebooked_from}`, c.reason && `reason: ${c.reason}`,
          c.kind && `${c.kind.toLowerCase()}`].filter(Boolean);
        return (
          <li key={i} className="rounded-xl bg-surface p-3 text-sm">
            <p><strong>{ACTION[h.action] ?? h.action}</strong> · {h.actor === 'CUSTOMER' ? 'customer' : h.actor === 'ADMIN' ? 'shop' : 'system'} · <span className="text-ink/60">{shopDateTime(h.at, offset)}</span></p>
            {diffs.length > 0 && <ul className="mt-1 text-ink/80">{diffs.map(([k, [a, b]]) => <li key={k}>{LABEL[k] ?? k}: {show(a)} → <strong>{show(b)}</strong></li>)}</ul>}
            {c.changes && <p className="mt-1 text-ink/80">Asked for: {Object.entries(c.changes).map(([k, v]) => `${LABEL[k] ?? k} → ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ')}</p>}
            {extras.length > 0 && <p className="mt-1 text-ink/60">{extras.join(' · ')}</p>}
          </li>
        );
      })}
    </ol>
  );
}
