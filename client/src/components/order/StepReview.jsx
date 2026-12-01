import { Link } from 'react-router';
import { CUSTOM, estimate, selectedCake } from '../../lib/order.js';
import { dateLong, time12, weightLabel } from '../../lib/format.js';

export function StepReview({ draft, shop, menu, money, photos, stepHref, error }) {
  const est = estimate(draft, { shop, menu });
  const cake = selectedCake(draft, menu);
  const occ = shop.occasions.find((o) => o.code === draft.occasion);
  const typeLabel = draft.cake_type === CUSTOM ? menu.custom.label : menu.cake_types.find((t) => t.code === draft.cake_type)?.label;
  const flavours = draft.custom.flavour_ids.map((id) => menu.cakes.find((c) => c.id === id)?.name).filter(Boolean);
  const p = shop.policies;
  const Row = ({ label, children, edit }) => (
    <div className="flex gap-3 border-t border-ink/10 py-2 first:border-0">
      <dt className="w-28 shrink-0 text-ink/60">{label}</dt>
      <dd className="flex-1">{children}</dd>
      {edit && <Link to={stepHref(edit)} className="text-sm font-semibold text-brand" aria-label={`Change ${label.toLowerCase()}`}>Change</Link>}
    </div>
  );
  return (
    <section aria-labelledby="review-title" className="space-y-4">
      <h2 id="review-title" className="text-xl font-bold">Check your booking</h2>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 font-medium text-red-800">{error}</p>}
      <dl className="rounded-2xl bg-white p-4 ring-1 ring-ink/10">
        <Row label="Occasion" edit="occasion">{occ?.label}{draft.occasion_other && occ?.needs_text ? `: ${draft.occasion_other}` : ''}</Row>
        <Row label="Cake" edit={draft.cake_type === CUSTOM ? 'type' : 'cake'}>{draft.cake_type === CUSTOM ? typeLabel : `${cake?.name} (${typeLabel})`}</Row>
        <Row label="Weight" edit="size">{weightLabel(draft.weight_kg)}</Row>
        {draft.cake_type === CUSTOM && (
          <Row label="Design" edit="size">
            <span className="block">Flavours: {flavours.join(' + ')}</span>
            <span className="block">{draft.custom.design}</span>
            {draft.custom.theme && <span className="block">Theme: {draft.custom.theme}</span>}
            <span className="block">Tiers: {draft.custom.tiers} · Eggless: {draft.custom.eggless ? 'Yes' : 'No'}</span>
            {photos.length > 0 && <span className="block">{photos.length} reference photo{photos.length > 1 ? 's' : ''}</span>}
          </Row>
        )}
        {draft.message_on_cake && <Row label="Message" edit="details">{draft.message_on_cake}</Row>}
        <Row label="Delivery" edit="details"><strong>{dateLong(draft.delivery_date)}, {time12(draft.delivery_time)}</strong></Row>
        <Row label={draft.fulfilment === 'PICKUP' ? 'Pickup' : 'Home delivery'} edit="details">
          {draft.fulfilment === 'PICKUP' ? `From ${shop.name}` : `${draft.address}${draft.landmark ? ` (Landmark: ${draft.landmark})` : ''}`}
        </Row>
        <Row label="Name" edit="details">{draft.customer_name} · {draft.mobile}</Row>
        {draft.remarks && <Row label="Remarks" edit="details">{draft.remarks}</Row>}
      </dl>

      <dl className="space-y-1 rounded-2xl bg-white p-4 ring-1 ring-ink/10">
        <div className="flex justify-between"><dt>Cake</dt><dd>{money(est.cakePrice)}</dd></div>
        {draft.fulfilment === 'DELIVERY' && <div className="flex justify-between"><dt>Delivery</dt><dd>{money(est.delivery)}</dd></div>}
        <div className="flex justify-between border-t border-ink/10 pt-2 text-lg font-bold"><dt>Estimated total</dt><dd>{money(est.total)}</dd></div>
        <div className="flex justify-between text-ink/70"><dt>Advance ({p.advance_percent}%) when we confirm</dt><dd>{money(est.advance)}</dd></div>
      </dl>

      <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
        <strong>Cancel / change:</strong> free within {p.cancel_window_hours} hours of booking (any advance refunded).
        After that, please contact us on WhatsApp; paid amounts are not refunded.
        {draft.cake_type === CUSTOM && ' The final price of a custom cake is confirmed by the shop.'}
      </p>
    </section>
  );
}
