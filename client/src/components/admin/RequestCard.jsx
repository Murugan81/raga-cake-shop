import { useState } from 'react';
import { Link } from 'react-router';
import { inputCls } from '../order/ui.jsx';
import { shopDateTime } from '../../lib/shopTime.js';
import { dateLong, time12 } from '../../lib/format.js';

const KIND = { CANCEL: 'Cancel', CHANGE: 'Change', REBOOK: 'Rebook' };
const LABEL = { delivery_date: 'Date', delivery_time: 'Time', message_on_cake: 'Message', remarks: 'Remarks', cake_id: 'Cake', weight_kg: 'Weight', cake_type: 'Type' };

/** One customer change request with Approve / Reject (+ note). */
export function RequestCard({ request: r, offset, onApprove, onReject, menu, showOrder = false }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const act = async (fn) => {
    setBusy(true);
    setError(null);
    try {
      await fn({ note: note.trim() || undefined });
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  const fmt = (k, v) => (k === 'cake_id' ? menu.cakes.find((c) => c.id === v)?.name ?? v : k === 'delivery_date' ? dateLong(v) : k === 'delivery_time' ? time12(v) : String(v));
  const changes = r.details?.changes ?? {};
  return (
    <div className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-amber-300">
      <p>
        <strong>{KIND[r.kind]} request</strong>
        {showOrder && <> · <Link className="font-semibold text-brand" to={`/admin/orders/${r.serial}`}>{r.serial}</Link> · {r.customer_name}</>}
        <span className="block text-sm text-ink/60">Asked {shopDateTime(r.created_at, offset)}</span>
      </p>
      {r.details?.reason && <p className="text-sm">Reason: {r.details.reason}</p>}
      {Object.keys(changes).length > 0 && (
        <ul className="text-sm">{Object.entries(changes).filter(([k]) => k !== 'cake_type').map(([k, v]) => <li key={k}>{LABEL[k] ?? k}: <strong>{fmt(k, v)}</strong></li>)}</ul>
      )}
      {r.status === 'PENDING' ? (
        <>
          <label className="block text-sm">Note to the customer (optional)
            <input className={inputCls()} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => act(onApprove)} className="flex-1 rounded-full bg-green-700 py-2 font-semibold text-white disabled:opacity-60">Approve</button>
            <button type="button" disabled={busy} onClick={() => act(onReject)} className="flex-1 rounded-full bg-white py-2 font-semibold text-red-700 ring-1 ring-red-200 disabled:opacity-60">Reject</button>
          </div>
        </>
      ) : (
        <p className="text-sm text-ink/70">{r.status === 'APPROVED' ? 'Approved' : 'Rejected'}{r.admin_note ? `: ${r.admin_note}` : ''}</p>
      )}
    </div>
  );
}
