import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { api } from '../lib/api.js';
import { useShopData } from '../context/ShopData.jsx';
import { dateLong, time12, weightLabel } from '../lib/format.js';
import { MOBILE_RE, loadLastOrder } from '../lib/order.js';
import { Field, inputCls } from '../components/order/ui.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { SlotPicker } from '../components/SlotPicker.jsx';
import { Icon, WhatsAppIcon } from '../components/Icon.jsx';

const FLOW = ['PENDING', 'CONFIRMED', 'READY', 'DELIVERED'];
const KIND = { CANCEL: 'cancellation', CHANGE: 'change', REBOOK: 'rebooking' };

/** Track / Change order (CLAUDE.md section 6): booking number + mobile. */
export default function Track() {
  const { state } = useLocation();
  const { money } = useShopData();
  const [serial, setSerial] = useState(state?.serial ?? loadLastOrder()?.serial ?? '');
  const [mobile, setMobile] = useState('');
  const [formErrors, setFormErrors] = useState({});
  const [order, setOrder] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState(null); // 'cancel' | 'change'
  const [notice, setNotice] = useState(null);

  const lookup = async (e) => {
    e?.preventDefault();
    const fe = {};
    if (!serial.trim()) fe.serial = 'Enter your booking number';
    if (!MOBILE_RE.test(mobile.trim())) fe.mobile = 'Enter the 10-digit mobile number used for the booking';
    setFormErrors(fe);
    if (Object.keys(fe).length) return;
    setBusy(true);
    setError(null);
    try {
      setOrder(await api.track(serial.trim(), mobile.trim()));
    } catch (err) {
      setOrder(null);
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  const refresh = async () => setOrder(await api.track(serial.trim(), mobile.trim()));

  return (
    <div className="space-y-4 p-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Track / change order</h1>
        <button type="button" onClick={() => window.print()} aria-label="Print" title="Print"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white text-brand shadow-sm ring-1 ring-ink/15 transition active:scale-90 print:hidden">
          <Icon name="printer" />
        </button>
      </div>
      <form onSubmit={lookup} className={`space-y-3 rounded-2xl bg-white p-4 ring-1 ring-ink/10 ${order ? 'print:hidden' : ''}`} noValidate>
        <Field id="t-serial" label="Booking number" error={formErrors.serial}>
          <input id="t-serial" className={inputCls(formErrors.serial)} value={serial} maxLength={30} autoCapitalize="characters"
            placeholder="e.g. ABC-261201-001" onChange={(e) => setSerial(e.target.value)} />
        </Field>
        <Field id="t-mobile" label="Mobile number" error={formErrors.mobile}>
          <input id="t-mobile" type="tel" inputMode="tel" autoComplete="tel" className={inputCls(formErrors.mobile)} value={mobile}
            maxLength={16} onChange={(e) => setMobile(e.target.value)} />
        </Field>
        <button type="submit" disabled={busy} className="w-full rounded-full bg-brand py-3 font-semibold text-white disabled:opacity-60">
          {busy ? 'Looking…' : 'Find my booking'}
        </button>
        {error && <p role="alert" className="text-center font-medium text-red-700">{error}</p>}
      </form>

      {order && (
        <OrderStatus order={order} money={money} panel={panel} setPanel={setPanel} notice={notice}
          onRequested={async (msg) => { setNotice(msg); setPanel(null); await refresh(); }} mobile={mobile.trim()} />
      )}
    </div>
  );
}

function OrderStatus({ order: o, money, panel, setPanel, notice, onRequested, mobile }) {
  const step = FLOW.indexOf(o.status);
  const p = o.price;
  const closed = !o.rules.within_window && !['DELIVERED', 'CANCELLED', 'REBOOKED'].includes(o.status);
  return (
    <section aria-labelledby="status-title" className="space-y-4">
      <div className="rounded-2xl bg-white p-4 ring-1 ring-ink/10">
        <div className="flex items-center justify-between gap-2">
          <h2 id="status-title" className="text-lg font-bold">{o.serial}</h2>
          <StatusBadge status={o.status} />
        </div>
        {step >= 0 && (
          <ol className="mt-3 flex gap-1" aria-label="Progress">
            {FLOW.map((s, i) => (
              <li key={s} className="flex-1 text-center text-[11px]">
                <span className={`mb-1 block h-1.5 rounded-full ${i <= step ? 'bg-brand' : 'bg-ink/15'}`} />
                {['Booked', 'Confirmed', 'Ready', 'Delivered'][i]}
              </li>
            ))}
          </ol>
        )}
        <dl className="mt-3 space-y-1 text-sm">
          <div className="flex justify-between gap-3"><dt className="text-ink/60">Cake</dt><dd className="text-right">{o.cake_name}, {weightLabel(o.weight_kg)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-ink/60">Delivery</dt><dd>{dateLong(o.delivery_date)}, {time12(o.delivery_time)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-ink/60">How</dt><dd>{o.fulfilment_label}</dd></div>
          {o.message_on_cake && <div className="flex justify-between gap-3"><dt className="text-ink/60">Message</dt><dd>{o.message_on_cake}</dd></div>}
          <div className="flex justify-between gap-3 border-t border-ink/10 pt-1"><dt className="text-ink/60">{p.total_is_final ? 'Total' : 'Estimated total'}</dt><dd className="font-bold">{money(p.total)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-ink/60">Advance</dt><dd>{money(p.advance)} {p.advance_paid ? '(paid ✓)' : o.payment_screenshot ? '(screenshot sent)' : '(not paid yet)'}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-ink/60">Balance</dt><dd>{money(p.balance)}</dd></div>
          {o.status === 'CANCELLED' && p.refund_amount != null && <div className="flex justify-between gap-3"><dt className="text-ink/60">Refund</dt><dd>{money(p.refund_amount)}</dd></div>}
        </dl>
        {o.rebooked_to && <p className="mt-2 text-sm">This booking was replaced by <strong>{o.rebooked_to}</strong>.</p>}
        <Link to={o.receipt_url} className="mt-3 block text-center font-semibold text-brand">View receipt</Link>
      </div>

      {notice && <p role="status" className="rounded-xl bg-green-50 p-3 font-medium text-green-900">{notice}</p>}
      {o.pending_request && (
        <p className="rounded-xl bg-amber-50 p-3 text-amber-950">Your {KIND[o.pending_request.kind]} request is waiting for the shop. We will reply on WhatsApp.</p>
      )}
      {o.last_request && !o.pending_request && (
        <p className="rounded-xl bg-surface p-3 text-sm ring-1 ring-ink/10">
          Your last {KIND[o.last_request.kind]} request was <strong>{o.last_request.status.toLowerCase()}</strong>{o.last_request.admin_note ? `: ${o.last_request.admin_note}` : '.'}
        </p>
      )}

      {o.can_request_change && !panel && (
        <div className="space-y-2">
          <p className="text-sm text-ink/70">You can change or cancel free of charge until <strong>{new Date(o.rules.cancel_until).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</strong>.</p>
          <div className="grid grid-cols-2 gap-3">
            <button type="button" onClick={() => setPanel('change')} className="rounded-full bg-white py-3 font-semibold ring-1 ring-ink/20">Change booking</button>
            <button type="button" onClick={() => setPanel('cancel')} className="rounded-full bg-white py-3 font-semibold text-red-700 ring-1 ring-red-200">Cancel booking</button>
          </div>
        </div>
      )}
      {panel === 'cancel' && <CancelPanel order={o} mobile={mobile} onDone={onRequested} onClose={() => setPanel(null)} />}
      {panel === 'change' && <ChangePanel order={o} mobile={mobile} onDone={onRequested} onClose={() => setPanel(null)} />}

      {closed && (
        <div className="space-y-2 rounded-2xl bg-amber-50 p-4 text-amber-950">
          <p>Online changes are only possible within {o.rules.cancel_window_hours} hours of booking. Please contact us on WhatsApp. Paid amounts are not refunded after this time.</p>
          <a href={o.whatsapp_url} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 rounded-full bg-whatsapp py-3 font-semibold text-white">
            <WhatsAppIcon /> Chat with us
          </a>
        </div>
      )}
    </section>
  );
}

function useRequest(order, mobile, onDone) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [fields, setFields] = useState({});
  const send = async (body) => {
    setBusy(true);
    setError(null);
    setFields({});
    try {
      const r = await api.trackRequest({ serial: order.serial, mobile, ...body });
      await onDone(r.message);
    } catch (e) {
      setError(e.message);
      setFields(e.data?.fields ?? {});
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, fields, send };
}

function CancelPanel({ order, mobile, onDone, onClose }) {
  const [reason, setReason] = useState('');
  const { busy, error, send } = useRequest(order, mobile, onDone);
  return (
    <div className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-red-200">
      <h3 className="font-bold">Cancel this booking?</h3>
      <p className="text-sm text-ink/70">The shop will confirm the cancellation on WhatsApp. Any advance paid is refunded.</p>
      <Field id="cancel-reason" label="Reason" optional>
        <textarea id="cancel-reason" rows={2} maxLength={300} className={inputCls()} value={reason} onChange={(e) => setReason(e.target.value)} />
      </Field>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={onClose} className="rounded-full bg-white py-2.5 font-semibold ring-1 ring-ink/20">Keep booking</button>
        <button type="button" disabled={busy} onClick={() => send({ kind: 'CANCEL', reason: reason.trim() || undefined })}
          className="rounded-full bg-red-700 py-2.5 font-semibold text-white disabled:opacity-60">{busy ? 'Sending…' : 'Request cancellation'}</button>
      </div>
    </div>
  );
}

function ChangePanel({ order: o, mobile, onDone, onClose }) {
  const { menu, money } = useShopData();
  const custom = o.cake_type_code === 'CUSTOM';
  const [v, setV] = useState({ cake_id: o.cake_id, weight_kg: o.weight_kg, delivery_date: o.delivery_date, delivery_time: o.delivery_time,
    message_on_cake: o.message_on_cake ?? '', remarks: o.remarks ?? '' });
  const [localError, setLocalError] = useState(null);
  const { busy, error, fields, send } = useRequest(o, mobile, onDone);
  const set = (patch) => setV((x) => ({ ...x, ...patch }));
  const cake = menu.cakes.find((c) => c.id === v.cake_id);
  const typeOf = (c) => menu.cake_types.find((t) => t.code === c.type)?.label;

  const submit = () => {
    setLocalError(null);
    const changes = {};
    if (!custom && v.cake_id !== o.cake_id) Object.assign(changes, { cake_type: cake.type, cake_id: v.cake_id });
    if (v.weight_kg !== o.weight_kg) changes.weight_kg = v.weight_kg;
    if (v.delivery_date !== o.delivery_date || v.delivery_time !== o.delivery_time) Object.assign(changes, { delivery_date: v.delivery_date, delivery_time: v.delivery_time });
    if (v.message_on_cake !== (o.message_on_cake ?? '')) changes.message_on_cake = v.message_on_cake;
    if (v.remarks !== (o.remarks ?? '')) changes.remarks = v.remarks;
    if (!v.delivery_date || !v.delivery_time) return setLocalError('Choose a delivery date and time');
    if (!Object.keys(changes).length) return setLocalError('Nothing has changed yet');
    send({ kind: 'CHANGE', changes });
  };

  return (
    <div className="space-y-4 rounded-2xl bg-white p-4 ring-1 ring-ink/10">
      <h3 className="font-bold">Change your booking</h3>
      {!custom && (
        <>
          <Field id="c-cake" label="Cake" error={fields.cake_id}>
            <select id="c-cake" className={inputCls(fields.cake_id)} value={v.cake_id ?? ''}
              onChange={(e) => {
                const next = menu.cakes.find((c) => c.id === Number(e.target.value));
                set({ cake_id: next.id, weight_kg: next.prices.some((p) => p.weight_kg === v.weight_kg) ? v.weight_kg : next.prices[0].weight_kg });
              }}>
              {menu.cakes.map((c) => <option key={c.id} value={c.id}>{c.name} ({typeOf(c)})</option>)}
            </select>
          </Field>
          {cake && (
            <Field id="c-weight" label="Weight" error={fields.weight_kg}>
              <select id="c-weight" className={inputCls(fields.weight_kg)} value={v.weight_kg} onChange={(e) => set({ weight_kg: Number(e.target.value) })}>
                {cake.prices.map((p) => <option key={p.weight_kg} value={p.weight_kg}>{weightLabel(p.weight_kg)} – {money(p.price)}</option>)}
              </select>
            </Field>
          )}
        </>
      )}
      <SlotPicker type={custom ? 'CUSTOM' : cake?.type} cakeId={custom ? null : v.cake_id} weight={v.weight_kg}
        date={v.delivery_date} time={v.delivery_time} onChange={set} timing={menu.timing} errors={fields} />
      <Field id="c-message" label="Message on cake" optional error={fields.message_on_cake}>
        <input id="c-message" maxLength={80} className={inputCls(fields.message_on_cake)} value={v.message_on_cake} onChange={(e) => set({ message_on_cake: e.target.value })} />
      </Field>
      <Field id="c-remarks" label="Remarks" optional error={fields.remarks}>
        <textarea id="c-remarks" rows={2} maxLength={500} className={inputCls(fields.remarks)} value={v.remarks} onChange={(e) => set({ remarks: e.target.value })} />
      </Field>
      <p className="text-xs text-ink/60">The shop checks your request and confirms on WhatsApp. A different cake may change the price.</p>
      {(localError || error) && <p role="alert" className="text-sm text-red-700">{localError ?? error}</p>}
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={onClose} className="rounded-full bg-white py-2.5 font-semibold ring-1 ring-ink/20">Back</button>
        <button type="button" disabled={busy} onClick={submit} className="rounded-full bg-brand py-2.5 font-semibold text-white disabled:opacity-60">
          {busy ? 'Sending…' : 'Send change request'}
        </button>
      </div>
    </div>
  );
}
