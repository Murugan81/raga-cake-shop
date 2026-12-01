import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { useShopData } from '../context/ShopData.jsx';
import { loadLastOrder } from '../lib/order.js';
import { dateLong, time12, weightLabel } from '../lib/format.js';
import { WhatsAppIcon } from '../components/Icon.jsx';
import { UpiPay } from '../components/UpiPay.jsx';
import { PaymentUpload } from '../components/PaymentUpload.jsx';
import { saveElementAsImage } from '../lib/saveImage.js';

/** Thank-you screen (CLAUDE.md section 5.6–5.7). */
export default function Thanks() {
  const { shop, money } = useShopData();
  const [order] = useState(loadLastOrder);
  const card = useRef(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState(null);

  if (!order) {
    return (
      <div className="space-y-3 p-6 text-center">
        <h1 className="text-2xl font-bold">No recent booking</h1>
        <Link to="/order" className="inline-block rounded-full bg-brand px-5 py-2 font-semibold text-white">Order a cake</Link>
      </div>
    );
  }

  const token = order.receipt_url ? new URL(order.receipt_url, window.location.origin).searchParams.get('k') : null;

  // "Save as image": the summary card as a PNG (shared on phones that support it, else downloaded)
  const saveImage = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      await saveElementAsImage(card.current, `${order.serial}.png`);
    } catch (e) {
      if (e?.name !== 'AbortError') setSaveError('Could not save the image. You can take a screenshot instead.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 p-4">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-brand">Thank you!</h1>
        <p className="mt-1">Your booking no. <strong data-testid="serial">{order.serial}</strong> is received. We will confirm on WhatsApp shortly.</p>
      </div>

      <a href={order.whatsapp_url} target="_blank" rel="noopener noreferrer"
        className="flex items-center justify-center gap-3 rounded-full bg-whatsapp py-4 text-lg font-bold text-white shadow-lg">
        <WhatsAppIcon size={28} /> Send to WhatsApp
      </a>
      <p className="text-center text-sm text-ink/70">Please send your booking to us on WhatsApp so we can confirm it.</p>

      <div ref={card} className="space-y-1 rounded-2xl bg-white p-4 ring-1 ring-ink/10">
        <p className="text-center text-lg font-bold text-brand">{shop.name}</p>
        <p className="text-center text-sm">Booking no. <strong>{order.serial}</strong></p>
        <dl className="mt-2 space-y-1 text-sm">
          <div className="flex justify-between gap-3"><dt className="text-ink/60">Name</dt><dd>{order.customer_name}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-ink/60">Cake</dt><dd className="text-right">{order.cake_name}, {weightLabel(order.weight_kg)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-ink/60">Delivery</dt><dd>{dateLong(order.delivery_date)}, {time12(order.delivery_time)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-ink/60">{order.fulfilment === 'PICKUP' ? 'Pickup' : 'Home delivery'}</dt><dd className="text-right">{order.fulfilment === 'PICKUP' ? 'From the shop' : order.address}</dd></div>
          {order.message_on_cake && <div className="flex justify-between gap-3"><dt className="text-ink/60">Message</dt><dd>{order.message_on_cake}</dd></div>}
          <div className="flex justify-between gap-3 border-t border-ink/10 pt-1 font-bold"><dt>Estimated total</dt><dd>{money(order.est_total)}</dd></div>
          <div className="flex justify-between gap-3"><dt className="text-ink/60">Advance ({order.advance_percent}%)</dt><dd>{money(order.est_advance)}</dd></div>
        </dl>
        <p className="pt-2 text-center text-xs text-ink/60">Status: waiting for the shop to confirm</p>
      </div>

      <button type="button" onClick={saveImage} disabled={saving} className="w-full rounded-full bg-white py-3 font-semibold ring-1 ring-ink/20">
        {saving ? 'Saving…' : 'Save as image'}
      </button>
      {saveError && <p role="alert" className="text-center text-sm text-red-700">{saveError}</p>}

      {token && <Link to={order.receipt_url} className="block text-center font-semibold text-brand">View your receipt</Link>}

      <UpiPay payment={shop.payment} amount={order.cake_type === 'CUSTOM' ? null : order.est_advance} note={order.serial} money={money}>
        {token && <PaymentUpload serial={order.serial} token={token} />}
      </UpiPay>

      <p className="text-center text-sm text-ink/70">
        Free cancel / change within {shop.policies.cancel_window_hours} hours.{' '}
        <Link to="/track" state={{ serial: order.serial }} className="font-semibold text-brand">Track / change order</Link>
      </p>
    </div>
  );
}
