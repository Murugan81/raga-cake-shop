import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { dateLong, durationText, time12 } from '../lib/format.js';
import { FieldError } from './order/ui.jsx';

const READY_TEXT = {
  IN_SHOP: (t) => `Available in shop – ready in about ${durationText(t.in_shop_ready_minutes)}`,
  LONG_PREP: (t) => `Freshly made – needs ${durationText(t.long_prep_hours * 60)} (next day if that is after closing)`,
  CUSTOM: (t) => `Custom cake – needs at least ${durationText(t.custom_min_hours * 60)}`,
};

/**
 * Date + time chooser that only offers valid slots (from /api/availability, i.e. the
 * server's booking rules). Clears a chosen slot that is no longer valid.
 */
export function SlotPicker({ type, cakeId, weight, date, time, onChange, timing, errors = {} }) {
  const [slots, setSlots] = useState({ loading: true, days: [], earliest: null, error: null });

  useEffect(() => {
    let alive = true;
    setSlots((s) => ({ ...s, loading: true, error: null }));
    api.availability(type, cakeId, weight)
      .then((r) => {
        if (!alive) return;
        setSlots({ loading: false, days: r.days, earliest: r.earliest, error: null });
        const day = r.days.find((d) => d.date === date);
        if (date && (!day || !day.slots.includes(time))) onChange({ delivery_date: day ? date : '', delivery_time: '' });
      })
      .catch((e) => alive && setSlots({ loading: false, days: [], earliest: null, error: e.message }));
    return () => { alive = false; };
  }, [type, cakeId, weight]); // eslint-disable-line react-hooks/exhaustive-deps

  const day = slots.days.find((d) => d.date === date);
  return (
    <div className="space-y-3">
      {slots.earliest && <p className="rounded-xl bg-brand/10 p-3 text-sm">{READY_TEXT[slots.earliest.readiness](timing)}. Earliest: <strong>{dateLong(slots.earliest.date)}, {time12(slots.earliest.time)}</strong>.</p>}
      {slots.loading && <p className="text-ink/60">Finding available times…</p>}
      {slots.error && <p role="alert" className="text-red-700">{slots.error}</p>}
      <fieldset>
        <legend className="mb-1 font-semibold">Delivery date <span className="text-red-700">*</span></legend>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2" role="group" aria-label="Delivery date">
          {slots.days.map((d) => {
            const [wd, dd, mon] = dateLong(d.date).replace(',', '').split(' ');
            const on = d.date === date;
            return (
              <button key={d.date} type="button" aria-pressed={on} aria-label={dateLong(d.date)}
                onClick={() => onChange({ delivery_date: d.date, delivery_time: on ? time : '' })}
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
              <button key={t} type="button" aria-pressed={time === t} onClick={() => onChange({ delivery_time: t })}
                className={`rounded-xl py-2 text-sm font-semibold ${time === t ? 'bg-brand text-white' : 'bg-white ring-1 ring-ink/15'}`}>
                {time12(t)}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      <FieldError id="delivery_time-error" error={errors.delivery_time} />
    </div>
  );
}
