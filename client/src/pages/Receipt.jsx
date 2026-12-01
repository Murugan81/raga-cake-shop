import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { api } from '../lib/api.js';
import { useShopData } from '../context/ShopData.jsx';
import { dateLong, hoursText, openDaysText, time12, weightLabel } from '../lib/format.js';
import { saveElementAsImage } from '../lib/saveImage.js';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { WhatsAppIcon } from '../components/Icon.jsx';
import { UpiPay } from '../components/UpiPay.jsx';
import { PaymentUpload } from '../components/PaymentUpload.jsx';

/** Booking receipt (CLAUDE.md section 8). Only reachable with its secret link (?k=token). */
export default function Receipt() {
  const { serial } = useParams();
  const [params] = useSearchParams();
  const token = params.get('k') ?? '';
  const preview = params.get('preview') === '1';
  const { shop, money } = useShopData();
  const [state, setState] = useState({ loading: true, r: null, error: null });
  const card = useRef(null);
  const [saveError, setSaveError] = useState(null);

  useEffect(() => {
    api.receipt(serial, token, preview)
      .then((r) => setState({ loading: false, r, error: null }))
      .catch((e) => setState({ loading: false, r: null, error: e.status === 404 ? 'Receipt not found. Please open the link we sent you on WhatsApp.' : e.message }));
  }, [serial, token, preview]);

  if (state.loading) return <p className="p-8 text-center text-ink/60">Loading receipt…</p>;
  if (state.error) return <p role="alert" className="m-4 rounded-2xl bg-red-50 p-4 text-center font-medium text-red-800">{state.error}</p>;

  const r = state.r;
  const p = r.price;
  const Row = ({ label, children }) => (
    <div className="flex justify-between gap-4 border-t border-ink/10 py-1.5 first:border-0">
      <dt className="text-ink/60">{label}</dt><dd className="text-right">{children}</dd>
    </div>
  );
  const open = !['CANCELLED', 'REBOOKED'].includes(r.status);

  return (
    <div className="space-y-4 p-4">
      <article ref={card} className="rounded-2xl bg-white p-5 ring-1 ring-ink/10 print:ring-0" aria-labelledby="receipt-title">
        <header className="text-center">
          <h1 id="receipt-title" className="text-2xl font-bold text-brand">{r.shop.name}</h1>
          <p className="text-sm text-ink/70">{r.shop.address}</p>
          <p className="mt-2 text-lg font-semibold">Welcome &amp; Thank you</p>
          <p className="text-sm text-ink/60">Booking receipt</p>
        </header>
        <div className="my-3 flex items-center justify-between rounded-xl bg-surface p-3">
          <span>Serial No <strong className="block text-lg" data-testid="receipt-serial">{r.serial}</strong></span>
          <StatusBadge status={r.status} />
        </div>
        <dl className="text-sm">
          <Row label="Customer name">{r.customer_name}</Row>
          <Row label="Mobile">{r.mobile}</Row>
          <Row label="Occasion">{r.occasion}</Row>
          <Row label="Cake">{r.cake_name}</Row>
          <Row label="Type">{r.cake_type}</Row>
          <Row label="Weight">{weightLabel(r.weight_kg)}</Row>
          {r.included && <Row label="What's included">{r.included}</Row>}
          {r.custom && (
            <Row label="Design notes">
              {[r.custom.flavours?.length && `Flavours: ${r.custom.flavours.join(' + ')}`, r.custom.design, r.custom.theme && `Theme: ${r.custom.theme}`,
                `Tiers: ${r.custom.tiers ?? 1}`, r.custom.eggless && 'Eggless', r.custom.notes].filter(Boolean).map((x) => <span key={x} className="block">{x}</span>)}
            </Row>
          )}
          {r.message_on_cake && <Row label="Message on cake">{r.message_on_cake}</Row>}
          <Row label="Delivery date & time"><strong>{dateLong(r.delivery_date)}, {time12(r.delivery_time)}</strong></Row>
          <Row label={r.fulfilment === 'PICKUP' ? 'Pickup' : 'Delivery'}>
            {r.fulfilment === 'PICKUP' ? r.fulfilment_label : `${r.address}${r.landmark ? ` (Landmark: ${r.landmark})` : ''}`}
          </Row>
        </dl>
        <dl className="mt-3 rounded-xl bg-surface p-3 text-sm">
          <Row label={p.total_is_final ? 'Total' : 'Estimated total'}><strong>{money(p.total)}</strong></Row>
          <Row label="Advance">{money(p.advance)} {p.advance_paid ? '(paid ✓)' : '(not paid yet)'}</Row>
          <Row label="Balance at handover"><strong>{money(p.balance)}</strong></Row>
          {r.status === 'CANCELLED' && p.refund_amount != null && <Row label="Refund">{money(p.refund_amount)}</Row>}
        </dl>
        {r.rebooked_to && <p className="mt-3 text-sm">This booking was replaced by <strong>{r.rebooked_to}</strong>.</p>}
        <p className="mt-3 text-xs text-ink/60">
          Free cancel / change within {r.rules.cancel_window_hours} hours of booking. After that, please contact us on WhatsApp; paid amounts are not refunded.
        </p>
        <footer className="mt-4 border-t border-ink/10 pt-3 text-center text-sm">
          <p className="font-semibold">Show this receipt at pickup.</p>
          <p className="text-ink/70">{openDaysText(r.shop.hours.open_days)} · {hoursText(r.shop.hours)} · {r.shop.phone}</p>
        </footer>
      </article>

      <div className="grid grid-cols-2 gap-3 print:hidden">
        <button type="button" onClick={() => window.print()} className="rounded-full bg-white py-3 font-semibold ring-1 ring-ink/20">Print</button>
        <button type="button" className="rounded-full bg-white py-3 font-semibold ring-1 ring-ink/20"
          onClick={() => saveElementAsImage(card.current, `${r.serial}.png`).catch((e) => e?.name !== 'AbortError' && setSaveError('Could not save the image.'))}>
          Save as image
        </button>
      </div>
      {saveError && <p role="alert" className="text-center text-sm text-red-700">{saveError}</p>}
      <a href={r.whatsapp_url} target="_blank" rel="noopener noreferrer"
        className="flex items-center justify-center gap-2 rounded-full bg-whatsapp py-3 font-semibold text-white print:hidden">
        <WhatsAppIcon /> Chat with us about this booking
      </a>
      {open && !p.advance_paid && (
        <div className="print:hidden">
          <UpiPay payment={shop.payment} amount={p.total_is_final || r.cake_type !== 'CUSTOM' ? p.advance : null} note={r.serial} money={money}>
            <PaymentUpload serial={r.serial} token={token} already={r.payment_screenshot} />
          </UpiPay>
        </div>
      )}
    </div>
  );
}
