import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { adminApi } from '../../lib/adminApi.js';
import { useAdmin } from './AdminShell.jsx';
import { useShopData } from '../../context/ShopData.jsx';
import { ReceiptBadge, StatusBadge } from '../../components/StatusBadge.jsx';
import { History } from '../../components/admin/History.jsx';
import { RequestCard } from '../../components/admin/RequestCard.jsx';
import { WhatsAppIcon } from '../../components/Icon.jsx';
import { inputCls } from '../../components/order/ui.jsx';
import { dateLong, time12, weightLabel } from '../../lib/format.js';
import { daySlots, shopDateTime } from '../../lib/shopTime.js';

const FINISHED = ['DELIVERED', 'CANCELLED', 'REBOOKED'];

export default function OrderDetail() {
  const { serial } = useParams();
  const { run, refreshPending } = useAdmin();
  const { shop, menu, money } = useShopData();
  const navigate = useNavigate();
  const [o, setO] = useState(null);
  const [error, setError] = useState(null);
  const [panel, setPanel] = useState(null);
  const [flash, setFlash] = useState(null);

  useEffect(() => {
    setO(null);
    setPanel(null);
    run(() => adminApi.order(serial)).then(setO).catch((e) => setError(e.message));
  }, [serial]); // eslint-disable-line react-hooks/exhaustive-deps

  /** run an action, show the new order and a short message */
  const act = async (fn, message) => {
    const next = await run(fn);
    setPanel(null);
    setFlash(message);
    if (next.serial !== serial) navigate(`/admin/orders/${next.serial}`);
    else setO(next);
    refreshPending();
    return next;
  };

  if (error) return <p role="alert" className="rounded-2xl bg-red-50 p-4 text-red-800">{error} <Link to="/admin" className="font-semibold">Back to orders</Link></p>;
  if (!o) return <p className="p-6 text-center text-ink/60">Loading…</p>;

  const finished = FINISHED.includes(o.status);
  const total = o.final_total ?? o.est_total;
  const pendingReq = o.change_requests.filter((r) => r.status === 'PENDING');
  const Row = ({ label, children }) => <div className="grid grid-cols-[8rem_1fr] gap-2 border-t border-ink/10 py-1.5 first:border-0"><dt className="text-ink/60">{label}</dt><dd>{children}</dd></div>;
  const btn = 'rounded-full px-4 py-2 font-semibold';

  return (
    <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold">{o.serial}</h1>
          <StatusBadge status={o.status} />
          <ReceiptBadge state={o.receipt_state} />
          {o.rebooked_from && <Link className="text-sm font-semibold text-brand" to={`/admin/orders/${o.rebooked_from}`}>from {o.rebooked_from}</Link>}
          {o.rebooked_to && <Link className="text-sm font-semibold text-brand" to={`/admin/orders/${o.rebooked_to}`}>→ new booking {o.rebooked_to}</Link>}
        </div>
        {flash && <p role="status" className="rounded-xl bg-green-50 p-3 font-medium text-green-900">{flash}</p>}
        {pendingReq.map((r) => (
          <RequestCard key={r.id} request={r} offset={shop.utc_offset_minutes} menu={menu}
            onApprove={(b) => act(() => adminApi.approve(r.id, b), 'Request approved.')}
            onReject={(b) => act(() => adminApi.reject(r.id, b), 'Request rejected.')} />
        ))}

        <div className="flex flex-wrap gap-2 print:hidden">
          {o.status === 'PENDING' && <button type="button" className={`${btn} bg-green-700 text-white`} onClick={() => setPanel('confirm')}>Confirm order</button>}
          {o.status === 'CONFIRMED' && <button type="button" className={`${btn} bg-sky-700 text-white`} onClick={() => act(() => adminApi.status(o.serial, 'READY'), 'Marked as ready.')}>Mark ready</button>}
          {['CONFIRMED', 'READY'].includes(o.status) && <button type="button" className={`${btn} bg-ink text-white`} onClick={() => act(() => adminApi.status(o.serial, 'DELIVERED'), 'Marked as delivered.')}>Mark delivered</button>}
          {!finished && <button type="button" className={`${btn} bg-white ring-1 ring-ink/20`} onClick={() => setPanel('edit')}>Edit</button>}
          {!finished && <button type="button" className={`${btn} bg-white ring-1 ring-ink/20`} onClick={() => setPanel('rebook')}>Rebook</button>}
          {!finished && <button type="button" className={`${btn} bg-white text-red-700 ring-1 ring-red-200`} onClick={() => setPanel('cancel')}>Cancel order</button>}
        </div>
        {panel === 'confirm' && <ConfirmForm o={o} onCancel={() => setPanel(null)} onSubmit={(b) => act(() => adminApi.confirm(o.serial, b), 'Order confirmed. Now send the receipt on WhatsApp.')} />}
        {panel === 'edit' && <EditForm o={o} onCancel={() => setPanel(null)} onSubmit={(c) => act(() => adminApi.edit(o.serial, c), 'Changes saved.')} />}
        {panel === 'rebook' && <EditForm o={o} rebook onCancel={() => setPanel(null)} onSubmit={(c) => act(() => adminApi.rebook(o.serial, c), 'Rebooked as a new order.')} />}
        {panel === 'cancel' && <CancelForm o={o} onCancel={() => setPanel(null)} onSubmit={(b) => act(() => adminApi.cancel(o.serial, b), 'Order cancelled.')} />}

        <section className="rounded-2xl bg-white p-4 ring-1 ring-ink/10">
          <h2 className="mb-2 font-bold">Order</h2>
          <dl className="text-sm">
            <Row label="Customer">{o.customer_name} · <a className="text-brand" href={`tel:${o.mobile}`}>{o.mobile}</a></Row>
            <Row label="Occasion">{shop.occasions.find((x) => x.code === o.occasion)?.label ?? o.occasion}{o.occasion_other ? `: ${o.occasion_other}` : ''}</Row>
            <Row label="Cake">{o.cake_name}</Row>
            <Row label="Weight">{weightLabel(o.weight_kg)}{o.from_shop_stock ? ' · from shop stock' : ''}</Row>
            {o.custom && (
              <Row label="Custom">
                <span className="block">Flavours: {o.custom.flavours?.join(' + ')}</span>
                <span className="block">{o.custom.design}</span>
                {o.custom.theme && <span className="block">Theme: {o.custom.theme}</span>}
                <span className="block">Tiers: {o.custom.tiers} · Eggless: {o.custom.eggless ? 'Yes' : 'No'}</span>
                {o.custom.notes && <span className="block">Notes: {o.custom.notes}</span>}
                {o.custom.photo_urls.length > 0 && (
                  <span className="mt-2 flex flex-wrap gap-2">
                    {o.custom.photo_urls.map((u, i) => <a key={u} href={u} target="_blank" rel="noopener noreferrer"><img src={u} alt={`Reference photo ${i + 1}`} className="h-24 w-24 rounded-lg object-cover" /></a>)}
                  </span>
                )}
              </Row>
            )}
            {o.message_on_cake && <Row label="Message">{o.message_on_cake}</Row>}
            <Row label="Delivery"><strong>{dateLong(o.delivery_date)}, {time12(o.delivery_time)}</strong></Row>
            <Row label={o.fulfilment === 'PICKUP' ? 'Pickup' : 'Home delivery'}>
              {o.fulfilment === 'PICKUP' ? 'From the shop' : `${o.address}${o.landmark ? ` (Landmark: ${o.landmark})` : ''} · ${o.distance_band === 'FAR' ? 'above' : 'up to'} ${shop.policies.delivery.near_km} km`}
            </Row>
            {o.remarks && <Row label="Remarks">{o.remarks}</Row>}
            {o.admin_notes && <Row label="Shop notes">{o.admin_notes}</Row>}
            <Row label="Booked">{shopDateTime(o.booked_at, shop.utc_offset_minutes)}</Row>
            {o.cancel_reason && <Row label="Cancel reason">{o.cancel_reason}</Row>}
          </dl>
        </section>
        <section className="rounded-2xl bg-white p-4 ring-1 ring-ink/10">
          <h2 className="mb-2 font-bold">History</h2>
          <History items={o.history} offset={shop.utc_offset_minutes} />
        </section>
      </div>

      <aside className="space-y-4">
        <section className="rounded-2xl bg-white p-4 ring-1 ring-ink/10">
          <h2 className="mb-2 font-bold">Money</h2>
          <dl className="text-sm">
            <Row label="Cake">{money(o.cake_price)}</Row>
            <Row label="Delivery">{money(o.delivery_charge)}</Row>
            <Row label={o.final_total == null ? 'Estimate' : 'Final total'}><strong>{money(total)}</strong></Row>
            <Row label="Advance">{o.advance_amount == null ? '—' : `${money(o.advance_amount)} ${o.advance_paid ? '(paid)' : '(not paid)'}`}</Row>
            {o.balance != null && <Row label="Balance due">{money(o.balance)}</Row>}
            {o.refund_amount != null && <Row label="Refund">{money(o.refund_amount)}</Row>}
          </dl>
          {o.advance_amount != null && !finished && (
            <button type="button" className="mt-2 w-full rounded-full py-2 text-sm font-semibold ring-1 ring-ink/20"
              onClick={() => act(() => adminApi.edit(o.serial, { advance_paid: !o.advance_paid }), o.advance_paid ? 'Advance marked as not paid.' : 'Advance marked as paid.')}>
              Mark advance as {o.advance_paid ? 'not paid' : 'paid'}
            </button>
          )}
          {o.payment_screenshot_url && (
            <div className="mt-3">
              <p className="text-sm font-semibold">Payment screenshot from the customer</p>
              <a href={o.payment_screenshot_url} target="_blank" rel="noopener noreferrer"><img src={o.payment_screenshot_url} alt="Payment screenshot" className="mt-1 max-h-64 rounded-lg ring-1 ring-ink/10" /></a>
            </div>
          )}
        </section>
        <section className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-ink/10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">Receipt</h2>
            <ReceiptBadge state={o.receipt_state} />
          </div>
          <a href={o.whatsapp_receipt_url} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 rounded-full bg-whatsapp py-3 font-semibold text-white"
            onClick={() => act(() => adminApi.receiptMark(o.serial, 'SENT'), 'Receipt marked as sent. It turns green when the customer opens it.').catch(() => {})}>
            <WhatsAppIcon /> Send receipt on WhatsApp
          </a>
          {o.receipt_state === 'RECEIVED' ? (
            <button type="button" className="w-full rounded-full py-2 text-sm font-semibold ring-1 ring-ink/20"
              onClick={() => act(() => adminApi.receiptMark(o.serial, 'NOT_RECEIVED'), 'Mark removed.')}>Undo "customer received"</button>
          ) : (
            <button type="button" className="w-full rounded-full bg-green-600 py-2.5 font-bold text-white"
              onClick={() => act(() => adminApi.receiptMark(o.serial, 'RECEIVED'), 'Marked: customer received the receipt.')}>✓ Customer received it</button>
          )}
          <p className="text-xs text-ink/60">Green "opened" appears by itself when the customer opens the receipt link. Tap "Customer received it" when they reply on WhatsApp.</p>
          <div className="flex gap-2">
            <Link to={`${o.receipt_url}&preview=1`} className="flex-1 rounded-full py-2 text-center text-sm font-semibold ring-1 ring-ink/20">Open receipt</Link>
            <button type="button" className="flex-1 rounded-full py-2 text-sm font-semibold ring-1 ring-ink/20"
              onClick={() => navigator.clipboard?.writeText(o.receipt_link).then(() => setFlash('Receipt link copied.'))}>Copy link</button>
          </div>
          {o.status === 'PENDING' && <p className="text-xs text-ink/60">Tip: confirm the order first, so the receipt shows the final price and advance.</p>}
        </section>
      </aside>
    </div>
  );
}

function FormBox({ title, children, onCancel, onSubmit, submitLabel, danger }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [fields, setFields] = useState({});
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFields({});
    try {
      await onSubmit();
    } catch (err) {
      setError(err.message);
      setFields(err.data?.fields ?? {});
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className={`space-y-3 rounded-2xl bg-white p-4 ring-2 ${danger ? 'ring-red-200' : 'ring-brand/30'}`}>
      <h2 className="font-bold">{title}</h2>
      {typeof children === 'function' ? children(fields) : children}
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}{Object.keys(fields).length ? `: ${Object.values(fields).join(' · ')}` : ''}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="flex-1 rounded-full py-2 font-semibold ring-1 ring-ink/20">Close</button>
        <button type="submit" disabled={busy} className={`flex-[2] rounded-full py-2 font-semibold text-white disabled:opacity-60 ${danger ? 'bg-red-700' : 'bg-brand'}`}>{busy ? 'Saving…' : submitLabel}</button>
      </div>
    </form>
  );
}

const L = ({ label, children }) => <label className="block text-sm font-semibold">{label}<span className="mt-1 block font-normal">{children}</span></label>;

/** Amounts: whole numbers only ('' = leave unchanged / use the default). */
const amount = (v) => (v === '' ? undefined : Math.round(Number(v)));

function SlotFields({ menu, date, time, onDate, onTime }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <L label="Delivery date"><input type="date" required className={inputCls()} value={date} onChange={(e) => onDate(e.target.value)} /></L>
      <L label="Delivery time">
        <select className={inputCls()} value={time} onChange={(e) => onTime(e.target.value)}>
          {daySlots(menu.timing).map((t) => <option key={t} value={t}>{time12(t)}</option>)}
        </select>
      </L>
    </div>
  );
}

function ConfirmForm({ o, onCancel, onSubmit }) {
  const { shop, menu, money } = useShopData();
  const dl = shop.policies.delivery;
  const [band, setBand] = useState(o.distance_band ?? '');
  const [date, setDate] = useState(o.delivery_date);
  const [time, setTime] = useState(o.delivery_time);
  const delivery = o.fulfilment !== 'DELIVERY' ? 0 : band === o.distance_band ? o.delivery_charge
    : band === 'FAR' ? dl.far : o.cake_price >= dl.near_threshold ? dl.near_at_or_above : dl.near_below;
  const custom = o.cake_type === 'CUSTOM';
  const [final, setFinal] = useState(custom ? '' : String(o.cake_price + delivery));
  const defaultAdvance = final === '' ? '' : Math.ceil((Number(final) * shop.policies.advance_percent) / 100);
  const [advance, setAdvance] = useState('');
  const [paid, setPaid] = useState(false);
  const [notes, setNotes] = useState(o.admin_notes ?? '');
  useEffect(() => { if (!custom) setFinal(String(o.cake_price + delivery)); }, [delivery]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <FormBox title="Confirm order" submitLabel="Confirm" onCancel={onCancel}
      onSubmit={() => onSubmit({
        final_total: amount(final), ...(advance !== '' && { advance_amount: amount(advance) }), advance_paid: paid,
        ...(band !== (o.distance_band ?? '') && { distance_band: band }),
        ...(date !== o.delivery_date && { delivery_date: date }), ...(time !== o.delivery_time && { delivery_time: time }),
        ...(notes !== (o.admin_notes ?? '') && { admin_notes: notes }),
      })}>
      <SlotFields menu={menu} date={date} time={time} onDate={setDate} onTime={setTime} />
      {o.fulfilment === 'DELIVERY' && (
        <L label="Distance (correct it if needed)">
          <select className={inputCls()} value={band} onChange={(e) => setBand(e.target.value)}>
            <option value="NEAR">Up to {dl.near_km} km</option><option value="FAR">Above {dl.near_km} km</option>
          </select>
        </L>
      )}
      <div className="grid grid-cols-2 gap-2">
        <L label={`Final total${custom ? ' (required)' : ''}`}>
          <input type="number" min="0" step="1" required={custom} className={inputCls()} value={final} onChange={(e) => setFinal(e.target.value)} />
        </L>
        <L label={`Advance (default ${shop.policies.advance_percent}%)`}>
          <input type="number" min="0" step="1" className={inputCls()} placeholder={String(defaultAdvance)} value={advance} onChange={(e) => setAdvance(e.target.value)} />
        </L>
      </div>
      <p className="text-sm text-ink/70">Cake {money(o.cake_price)} + delivery {money(delivery)}. Balance at handover: {final === '' ? '—' : money(Number(final) - (paid ? Number(advance || defaultAdvance) : 0))}</p>
      <label className="flex items-center gap-2 font-semibold"><input type="checkbox" className="h-5 w-5 accent-brand" checked={paid} onChange={(e) => setPaid(e.target.checked)} /> Advance received</label>
      <L label="Notes (shown in Excel)"><input className={inputCls()} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></L>
    </FormBox>
  );
}

/** Edit any field (only changed ones are sent) — or, with `rebook`, the changes for the new booking. */
function EditForm({ o, rebook = false, onCancel, onSubmit }) {
  const { shop, menu } = useShopData();
  const custom = o.cake_type === 'CUSTOM';
  const start = {
    customer_name: o.customer_name, mobile: o.mobile, delivery_date: o.delivery_date, delivery_time: o.delivery_time,
    cake_id: o.cake_id, weight_kg: o.weight_kg, fulfilment: o.fulfilment, address: o.address ?? '', landmark: o.landmark ?? '',
    distance_band: o.distance_band ?? 'NEAR', message_on_cake: o.message_on_cake ?? '', remarks: o.remarks ?? '',
    cake_price: String(o.cake_price), delivery_charge: String(o.delivery_charge), final_total: o.final_total == null ? '' : String(o.final_total),
    admin_notes: o.admin_notes ?? '',
  };
  const [v, setV] = useState(start);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const cake = menu.cakes.find((c) => c.id === Number(v.cake_id));

  const changes = () => {
    const c = {};
    for (const k of ['customer_name', 'mobile', 'delivery_date', 'delivery_time', 'fulfilment', 'message_on_cake', 'remarks', 'admin_notes']) if (v[k] !== start[k]) c[k] = v[k];
    if (!custom && (Number(v.cake_id) !== o.cake_id || Number(v.weight_kg) !== o.weight_kg)) Object.assign(c, { cake_type: cake.type, cake_id: cake.id, weight_kg: Number(v.weight_kg) });
    if (v.fulfilment === 'DELIVERY') for (const k of ['address', 'landmark', 'distance_band']) if (v[k] !== start[k] || v.fulfilment !== start.fulfilment) c[k] = v[k];
    if (!rebook) for (const k of ['cake_price', 'delivery_charge', 'final_total']) if (v[k] !== start[k] && v[k] !== '') c[k] = amount(v[k]);
    return c;
  };

  return (
    <FormBox title={rebook ? 'Rebook as a new order' : 'Edit order'} submitLabel={rebook ? 'Create new booking' : 'Save changes'} onCancel={onCancel}
      onSubmit={() => {
        const c = changes();
        if (!rebook && !Object.keys(c).length) throw new Error('Nothing has changed');
        return onSubmit(c);
      }}>
      {rebook && <p className="text-sm text-ink/70">A new booking number is created (status: pending) and this order becomes "Rebooked". The advance moves to the new booking.</p>}
      <SlotFields menu={menu} date={v.delivery_date} time={v.delivery_time} onDate={(d) => setV((x) => ({ ...x, delivery_date: d }))} onTime={(t) => setV((x) => ({ ...x, delivery_time: t }))} />
      {!custom && (
        <div className="grid grid-cols-2 gap-2">
          <L label="Cake">
            <select className={inputCls()} value={v.cake_id ?? ''} onChange={(e) => {
              const next = menu.cakes.find((c) => c.id === Number(e.target.value));
              setV((x) => ({ ...x, cake_id: next.id, weight_kg: next.prices.some((p) => p.weight_kg === Number(x.weight_kg)) ? x.weight_kg : next.prices[0].weight_kg }));
            }}>
              {menu.cakes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </L>
          <L label="Weight">
            <select className={inputCls()} value={v.weight_kg} onChange={set('weight_kg')}>
              {cake?.prices.map((p) => <option key={p.weight_kg} value={p.weight_kg}>{weightLabel(p.weight_kg)}</option>)}
            </select>
          </L>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <L label="Name"><input className={inputCls()} value={v.customer_name} onChange={set('customer_name')} /></L>
        <L label="Mobile"><input className={inputCls()} value={v.mobile} onChange={set('mobile')} /></L>
      </div>
      <L label="Pickup / delivery">
        <select className={inputCls()} value={v.fulfilment} onChange={set('fulfilment')}><option value="PICKUP">Pickup</option><option value="DELIVERY">Home delivery</option></select>
      </L>
      {v.fulfilment === 'DELIVERY' && (
        <>
          <L label="Address"><textarea rows={2} className={inputCls()} value={v.address} onChange={set('address')} /></L>
          <div className="grid grid-cols-2 gap-2">
            <L label="Landmark"><input className={inputCls()} value={v.landmark} onChange={set('landmark')} /></L>
            <L label="Distance">
              <select className={inputCls()} value={v.distance_band} onChange={set('distance_band')}>
                <option value="NEAR">Up to {shop.policies.delivery.near_km} km</option><option value="FAR">Above {shop.policies.delivery.near_km} km</option>
              </select>
            </L>
          </div>
        </>
      )}
      <L label="Message on cake"><input maxLength={80} className={inputCls()} value={v.message_on_cake} onChange={set('message_on_cake')} /></L>
      <L label="Remarks"><textarea rows={2} className={inputCls()} value={v.remarks} onChange={set('remarks')} /></L>
      {!rebook && (
        <div className="grid grid-cols-3 gap-2">
          <L label="Cake price"><input type="number" min="0" className={inputCls()} value={v.cake_price} onChange={set('cake_price')} /></L>
          <L label="Delivery"><input type="number" min="0" className={inputCls()} value={v.delivery_charge} onChange={set('delivery_charge')} /></L>
          <L label="Final total"><input type="number" min="0" className={inputCls()} value={v.final_total} placeholder="—" onChange={set('final_total')} /></L>
        </div>
      )}
      <L label="Notes (shop only)"><input className={inputCls()} maxLength={500} value={v.admin_notes} onChange={set('admin_notes')} /></L>
    </FormBox>
  );
}

function CancelForm({ o, onCancel, onSubmit }) {
  const { shop, money } = useShopData();
  const [reason, setReason] = useState('');
  const [refund, setRefund] = useState('');
  const paid = o.advance_paid ? o.advance_amount ?? 0 : 0;
  const inside = Date.now() <= Date.parse(o.booked_at) + shop.policies.cancel_window_hours * 3_600_000;
  return (
    <FormBox danger title="Cancel order" submitLabel="Cancel order" onCancel={onCancel}
      onSubmit={() => onSubmit({ reason: reason.trim() || undefined, ...(refund !== '' && { refund_amount: amount(refund) }) })}>
      <p className="text-sm">
        {paid ? (inside
          ? `Inside the ${shop.policies.cancel_window_hours}-hour window: the paid advance ${money(paid)} will be refunded.`
          : `After the ${shop.policies.cancel_window_hours}-hour window: no refund by default.`) : 'No advance was paid.'}
        {' '}For a customer request, the time they asked is used.
      </p>
      <L label="Reason"><input className={inputCls()} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></L>
      {paid > 0 && <L label={`Refund amount (optional override, 0 – ${paid})`}><input type="number" min="0" max={paid} className={inputCls()} value={refund} onChange={(e) => setRefund(e.target.value)} /></L>}
    </FormBox>
  );
}
