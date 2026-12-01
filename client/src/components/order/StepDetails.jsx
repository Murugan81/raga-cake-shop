import { Choice, Field, FieldError, inputCls } from './ui.jsx';
import { SlotPicker } from '../SlotPicker.jsx';
import { CUSTOM, estimate } from '../../lib/order.js';

export function StepDetails({ draft, update, errors, shop, menu, money }) {
  const cakeId = draft.cake_type === CUSTOM ? null : draft.cake_id;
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

      <SlotPicker type={draft.cake_type} cakeId={cakeId} weight={draft.weight_kg} date={draft.delivery_date} time={draft.delivery_time}
        onChange={update} timing={menu.timing} errors={errors} />

      {field('customer_name', 'Your name', { maxLength: 60, autoComplete: 'name' })}
      {field('mobile', 'Mobile number', { maxLength: 16, inputMode: 'tel', type: 'tel', autoComplete: 'tel', hint: '10-digit number. We confirm on WhatsApp.' })}

      <fieldset className="space-y-2">
        <legend className="mb-1 font-semibold">Pickup or home delivery?</legend>
        <div className="grid grid-cols-2 gap-3">
          <Choice tone={0} selected={draft.fulfilment === 'PICKUP'} onClick={() => update({ fulfilment: 'PICKUP' })}>
            <span className="block font-extrabold">Pickup</span><span className="text-sm text-ink/70">Free</span>
          </Choice>
          <Choice tone={1} selected={draft.fulfilment === 'DELIVERY'} onClick={() => update({ fulfilment: 'DELIVERY' })}>
            <span className="block font-extrabold">Home delivery</span><span className="text-sm text-ink/70">From {money(Math.min(dl.near_at_or_above, dl.near_below))}</span>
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
              <Choice tone={2} selected={draft.distance_band === 'NEAR'} onClick={() => update({ distance_band: 'NEAR' })}>
                <span className="block font-extrabold">Up to {dl.near_km} km</span><span className="text-sm">{money(nearCharge)}</span>
              </Choice>
              <Choice tone={3} selected={draft.distance_band === 'FAR'} onClick={() => update({ distance_band: 'FAR' })}>
                <span className="block font-extrabold">Above {dl.near_km} km</span><span className="text-sm">{money(dl.far)}</span>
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
