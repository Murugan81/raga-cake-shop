import { useEffect, useState } from 'react';
import { Choice, Field, FieldError, inputCls } from './ui.jsx';
import { api } from '../../lib/api.js';
import { dateLong, durationText, time12 } from '../../lib/format.js';
import { CUSTOM, estimate } from '../../lib/order.js';

const READY_TEXT = {
  IN_SHOP: (t) => `Available in shop – ready in about ${durationText(t.in_shop_ready_minutes)}`,
  LONG_PREP: (t) => `Freshly made – needs ${durationText(t.long_prep_hours * 60)} (next day if that is after closing)`,
  CUSTOM: (t) => `Custom cake – needs at least ${durationText(t.custom_min_hours * 60)}`,
};

export function StepDetails({ draft, update, errors, shop, menu, money }) {
  const [slots, setSlots] = useState({ loading: true, days: [], earliest: null, error: null });
  const cakeId = draft.cake_type === CUSTOM ? null : draft.cake_id;

  // Only valid slots come from the server (booking rules, CLAUDE.md section 4)
  useEffect(() => {
    let alive = true;
    setSlots((s) => ({ ...s, loading: true, error: null }));
    api.availability(draft.cake_type, cakeId, draft.weight_kg)
      .then((r) => {
        if (!alive) return;
        setSlots({ loading: false, days: r.days, earliest: r.earliest, error: null });
        const day = r.days.find((d) => d.date === draft.delivery_date);
        if (draft.delivery_date && (!day || !day.slots.includes(draft.delivery_time))) {
          update({ delivery_date: day ? draft.delivery_date : '', delivery_time: '' }); // chosen slot no longer valid
        }
      })
      .catch((e) => alive && setSlots({ loading: false, days: [], earliest: null, error: e.message }));
    return () => { alive = false; };
  }, [draft.cake_type, cakeId, draft.weight_kg]); // eslint-disable-line react-hooks/exhaustive-deps

  const day = slots.days.find((d) => d.date === draft.delivery_date);
  const est = estimate(draft, { shop, menu });
  const dl = shop.policies.delivery;
  const nearCharge = est.cakePrice >= dl.near_threshold ? dl.near_at_or_above : dl.near_below;
  const field = (name, label, props = {}) => (
    <Field id={name} label={label} error={errors[name]} optional={props.optional} hint={props.hint}>
      {props.multiline
        ? <textarea id={name} rows={props.rows ?? 2} maxLength={props.maxLength} className={inputCls(errors[name])} value={draft[name]} onChange={(e) => update({ [name]: e.target.value })} />
        : <input id={name} maxLength={props.maxLength} inputMode={props.inputMode} autoComplete={props.autoComplete} type={props.type ?? 'text'}
            className={inputCls(errors[name])} value={draft[name]} onChange={(e) => update({ [name]: e.target.value })}
            aria-invalid={!!errors[name]} aria-describedby={errors[name] ? `${name}-error` : undefined} />}
    </Field>
  );

  return (
    <section aria-labelledby="details-title" className="space-y-5">
      <h2 id="details-title" className="text-xl font-bold">When and where?</h2>

      <div className="space-y-3">
        {slots.earliest && <p className="rounded-xl bg-brand/10 p-3 text-sm">{READY_TEXT[slots.earliest.readiness](menu.timing)}. Earliest: <strong>{dateLong(slots.earliest.date)}, {time12(slots.earliest.time)}</strong>.</p>}
        {slots.loading && <p className="text-ink/60">Finding available times…</p>}
        {slots.error && <p role="alert" className="text-red-700">{slots.error}</p>}

        <fieldset>
          <legend className="mb-1 font-semibold">Delivery date <span className="text-red-700">*</span></legend>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2" role="group" aria-label="Delivery date">
            {slots.days.map((d) => {
              const [wd, dd, mon] = dateLong(d.date).replace(',', '').split(' ');
              const on = d.date === draft.delivery_date;
              return (
                <button key={d.date} type="button" aria-pressed={on} aria-label={dateLong(d.date)}
                  onClick={() => update({ delivery_date: d.date, delivery_time: on ? draft.delivery_time : '' })}
                  className={`flex w-16 shrink-0 flex-col items-center rounded-2xl py-2 ${on ? 'bg-brand text-white' : 'bg-white ring-1 ring-ink/15'}`}>
                  <span className="text-xs">{wd}</span><span className="text-xl font-bold">{dd}</span><span className="text-xs">{mon}</span>
                </button>
              );
            })}
          </div>
          <FieldError id="delivery_date-error" error={errors.delivery_date} />
        </fieldset>

        {day && (
          <fieldset>
            <legend className="mb-1 font-semibold">Delivery time <span className="text-red-700">*</span></legend>
            <div className="grid grid-cols-4 gap-2" role="group" aria-label="Delivery time">
              {day.slots.map((t) => (
                <button key={t} type="button" aria-pressed={draft.delivery_time === t} onClick={() => update({ delivery_time: t })}
                  className={`rounded-xl py-2 text-sm font-semibold ${draft.delivery_time === t ? 'bg-brand text-white' : 'bg-white ring-1 ring-ink/15'}`}>
                  {time12(t)}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <FieldError id="delivery_time-error" error={errors.delivery_time} />
      </div>

      {field('customer_name', 'Your name', { maxLength: 60, autoComplete: 'name' })}
      {field('mobile', 'Mobile number', { maxLength: 16, inputMode: 'tel', type: 'tel', autoComplete: 'tel', hint: '10-digit number. We confirm on WhatsApp.' })}

      <fieldset className="space-y-2">
        <legend className="mb-1 font-semibold">Pickup or home delivery?</legend>
        <div className="grid grid-cols-2 gap-3">
          <Choice selected={draft.fulfilment === 'PICKUP'} onClick={() => update({ fulfilment: 'PICKUP' })}>
            <span className="block font-semibold">Pickup</span><span className="text-sm text-ink/70">Free</span>
          </Choice>
          <Choice selected={draft.fulfilment === 'DELIVERY'} onClick={() => update({ fulfilment: 'DELIVERY' })}>
            <span className="block font-semibold">Home delivery</span><span className="text-sm text-ink/70">From {money(Math.min(dl.near_at_or_above, dl.near_below))}</span>
          </Choice>
        </div>
      </fieldset>

      {draft.fulfilment === 'DELIVERY' && (
        <div className="space-y-4 rounded-2xl bg-white/60 p-3 ring-1 ring-ink/10">
          {field('address', 'Delivery address', { multiline: true, rows: 3, maxLength: 300, autoComplete: 'street-address' })}
          {field('landmark', 'Landmark', { optional: true, maxLength: 100 })}
          <fieldset>
            <legend className="mb-1 font-semibold">Distance from the shop</legend>
            <div className="grid grid-cols-2 gap-3">
              <Choice selected={draft.distance_band === 'NEAR'} onClick={() => update({ distance_band: 'NEAR' })}>
                <span className="block font-semibold">Up to {dl.near_km} km</span><span className="text-sm">{money(nearCharge)}</span>
              </Choice>
              <Choice selected={draft.distance_band === 'FAR'} onClick={() => update({ distance_band: 'FAR' })}>
                <span className="block font-semibold">Above {dl.near_km} km</span><span className="text-sm">{money(dl.far)}</span>
              </Choice>
            </div>
            <p className="mt-1 text-xs text-ink/60">Up to {dl.near_km} km: {money(dl.near_at_or_above)} for orders of {money(dl.near_threshold)} or more, otherwise {money(dl.near_below)}. The shop may correct the distance when confirming.</p>
            <FieldError id="distance_band-error" error={errors.distance_band} />
          </fieldset>
        </div>
      )}

      {field('message_on_cake', 'Message on cake', { optional: true, maxLength: 80, hint: `${draft.message_on_cake.length}/80` })}
      {field('remarks', 'Remarks', { optional: true, multiline: true, maxLength: 500 })}
    </section>
  );
}
