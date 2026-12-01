import { useShopData } from '../context/ShopData.jsx';
import { durationText, hoursText, openDaysText, weightLabel } from '../lib/format.js';

/** FAQ built from the shop's settings, so answers always match the real rules. */
export default function Faq() {
  const { shop, menu, money } = useShopData();
  const t = menu.timing;
  const p = shop.policies;
  const d = p.delivery;
  const egglessCakes = menu.cakes.filter((c) => c.eggless).map((c) => c.name);
  const faqs = [
    ['When are you open?', `${openDaysText(shop.hours.open_days)}, ${hoursText(shop.hours)}. Pickup and delivery times are every ${t.slot_minutes} minutes within these hours.`],
    ['Which sizes can I order?', [
      ...menu.cake_types.map((ct) => `${ct.label}: ${ct.weights.map(weightLabel).join(', ')}.`),
      `${menu.custom.label}: from ${menu.custom.min_kg} kg, in ${menu.custom.step_kg} kg steps, ${money(menu.custom.price_per_kg)} per kg.`,
    ].join(' ')],
    ['How soon will my cake be ready?', `Cakes marked "In shop" are ready in about ${durationText(t.in_shop_ready_minutes)}. Others need ${durationText(t.long_prep_hours * 60)} (or the next day if that runs past closing time). ${menu.custom.label} needs at least ${durationText(t.custom_min_hours * 60)}. Orders placed when we are closed count from our next opening time.`],
    ['Do you deliver?', `Yes. Pickup is free. Home delivery up to ${d.near_km} km: ${money(d.near_at_or_above)} for orders of ${money(d.near_threshold)} or more, ${money(d.near_below)} below that. Above ${d.near_km} km: ${money(d.far)}.`],
    ['Do I pay in advance?', `When we confirm your order, we ask for a ${p.advance_percent}% advance (UPI is fine). The balance is paid when you collect or receive the cake.`],
    ['Can I cancel or change my order?', `Yes, free of charge within ${p.cancel_window_hours} hours of booking, and any advance is refunded. Use "Track / change order". After ${p.cancel_window_hours} hours, please contact us on WhatsApp; paid amounts are not refunded.`],
    ['Do you have eggless cakes?', `${egglessCakes.length ? `Yes: ${egglessCakes.join(', ')}. ` : ''}A ${menu.custom.label.toLowerCase()} can also be made eggless — just choose "Eggless" in the order form.`],
  ];
  return (
    <div className="space-y-3 p-4">
      <h1 className="text-2xl font-bold">Questions</h1>
      {faqs.map(([q, a]) => (
        <details key={q} className="group rounded-2xl bg-white p-4 shadow-sm ring-1 ring-ink/10">
          <summary className="cursor-pointer list-none font-semibold marker:hidden">{q}</summary>
          <p className="mt-2 text-ink/80">{a}</p>
        </details>
      ))}
    </div>
  );
}
