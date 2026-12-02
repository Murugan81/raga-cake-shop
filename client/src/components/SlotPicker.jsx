import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { dateLong, durationText, time12 } from '../lib/format.js';
import { FieldError } from './order/ui.jsx';

const READY_TEXT = {
  IN_SHOP: (t) => `Available in shop – ready in about ${durationText(t.in_shop_ready_minutes)}`,
  LONG_PREP: (t) => `Freshly made – needs ${durationText(t.long_prep_hours * 60)} (next day if that is after closing)`,
  CUSTOM: (t) => `Custom cake – needs at least ${durationText(t.custom_min_hours * 60)}`,
};
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const ymd = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const monthOf = (date) => date.slice(0, 7); // 'YYYY-MM'
const shiftMonth = (ym, n) => {
  const d = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};
const hourOf = (t) => Number(t.slice(0, 2));
const half = (t) => (hourOf(t) < 12 ? 'AM' : 'PM');
const h12 = (t) => hourOf(t) % 12 || 12;

/**
 * Delivery date + time as two boxes. Date opens a month calendar, time opens a clock
 * face; both can also be typed. Only valid slots can be chosen (from /api/availability,
 * i.e. the server's booking rules). A chosen slot that is no longer valid is cleared.
 */
export function SlotPicker({ type, cakeId, weight, date, time, onChange, timing, errors = {} }) {
  const [slots, setSlots] = useState({ loading: true, days: [], earliest: null, error: null });
  const [open, setOpen] = useState(null); // 'date' | 'time' | null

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
  const pickDate = (d) => {
    onChange({ delivery_date: d, delivery_time: d === date ? time : '' });
    setOpen(d === date && time ? null : 'time'); // go straight on to the time
  };
  const pickTime = (t) => {
    onChange({ delivery_time: t });
    setOpen(null);
  };
  const box = (on, err) => `flex min-w-0 items-center gap-3 rounded-2xl p-3 text-left shadow-sm transition active:scale-95 ${
    on ? 'bg-white ring-4 ring-brand' : `bg-white ${err ? 'ring-2 ring-red-600' : 'ring-1 ring-ink/15'}`} disabled:opacity-50`;

  return (
    <div className="min-w-0 space-y-3">
      {slots.earliest && <p className="rounded-xl bg-brand/10 p-3 text-sm">{READY_TEXT[slots.earliest.readiness](timing)}. Earliest: <strong>{dateLong(slots.earliest.date)}, {time12(slots.earliest.time)}</strong>.</p>}
      {slots.loading && <p className="text-ink/60">Finding available times…</p>}
      {slots.error && <p role="alert" className="text-red-700">{slots.error}</p>}

      <div className="grid grid-cols-2 gap-3">
        <button type="button" aria-expanded={open === 'date'} aria-label={`Delivery date: ${date ? dateLong(date) : 'not chosen'}`}
          disabled={!slots.days.length} onClick={() => setOpen(open === 'date' ? null : 'date')} className={box(open === 'date', errors.delivery_date)}>
          <span aria-hidden="true" className="text-2xl">📅</span>
          <span className="min-w-0">
            <span className="block text-xs font-semibold text-ink/60">Date <span className="text-red-700">*</span></span>
            <span className="block truncate font-extrabold">{date ? dateLong(date).replace(/ \d{4}$/, '') : 'Choose'}</span>
          </span>
        </button>
        <button type="button" aria-expanded={open === 'time'} aria-label={`Delivery time: ${time ? time12(time) : 'not chosen'}`}
          disabled={!day} onClick={() => setOpen(open === 'time' ? null : 'time')} className={box(open === 'time', errors.delivery_time)}>
          <span aria-hidden="true" className="text-2xl">🕒</span>
          <span className="min-w-0">
            <span className="block text-xs font-semibold text-ink/60">Time <span className="text-red-700">*</span></span>
            <span className="block truncate font-extrabold">{time ? time12(time) : day ? 'Choose' : 'Date first'}</span>
          </span>
        </button>
      </div>
      <FieldError id="delivery_date-error" error={errors.delivery_date} />
      <FieldError id="delivery_time-error" error={errors.delivery_time} />

      {open === 'date' && <Calendar days={slots.days} value={date} onPick={pickDate} />}
      {open === 'time' && day && <Clock slots={day.slots} value={time} onPick={pickTime} />}
    </div>
  );
}

/** Month calendar: only days with free slots can be tapped. */
function Calendar({ days, value, onPick }) {
  const allowed = new Set(days.map((d) => d.date));
  const first = monthOf(days[0].date);
  const last = monthOf(days.at(-1).date);
  const [month, setMonth] = useState(monthOf(value || days[0].date));
  const [typed, setTyped] = useState('');
  const [typeError, setTypeError] = useState(null);

  const y = Number(month.slice(0, 4));
  const m = Number(month.slice(5)) - 1;
  const lead = new Date(Date.UTC(y, m, 1)).getUTCDay();
  const count = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: count }, (_, i) => ymd(y, m, i + 1))];

  const typeDate = (v) => {
    setTyped(v);
    if (!v) return setTypeError(null);
    if (allowed.has(v)) {
      setTypeError(null);
      onPick(v);
    } else setTypeError(`Not available. Choose a day from ${dateLong(days[0].date)} to ${dateLong(days.at(-1).date)}.`);
  };

  return (
    <div className="picker-pop rounded-3xl bg-white p-4 shadow-lg ring-1 ring-ink/10" role="group" aria-label="Choose a delivery date">
      <div className="mb-3 flex items-center justify-between">
        <button type="button" aria-label="Previous month" disabled={month <= first} onClick={() => setMonth(shiftMonth(month, -1))}
          className="grid h-10 w-10 place-items-center rounded-full bg-strawberry text-xl font-black disabled:opacity-30">‹</button>
        <p className="text-lg font-extrabold" aria-live="polite">{MONTHS[m]} {y}</p>
        <button type="button" aria-label="Next month" disabled={month >= last} onClick={() => setMonth(shiftMonth(month, 1))}
          className="grid h-10 w-10 place-items-center rounded-full bg-strawberry text-xl font-black disabled:opacity-30">›</button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEK.map((w) => <span key={w} className="pb-1 text-xs font-bold text-ink/50">{w}</span>)}
        {cells.map((d, i) => {
          if (!d) return <span key={`x${i}`} />;
          const ok = allowed.has(d);
          const on = d === value;
          return (
            <button key={d} type="button" disabled={!ok} aria-pressed={on} aria-label={dateLong(d)} onClick={() => onPick(d)}
              className={`aspect-square rounded-full text-sm font-bold transition active:scale-90 ${
                on ? 'bg-brand text-white shadow' : ok ? 'bg-pista hover:ring-2 hover:ring-brand' : 'text-ink/25'}`}>
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
      <label className="mt-4 block text-sm font-semibold">Or type a date
        <input type="date" className="mt-1 w-full rounded-xl border border-ink/20 bg-white px-3 py-2 text-base"
          min={days[0].date} max={days.at(-1).date} value={typed} onChange={(e) => typeDate(e.target.value)} />
      </label>
      {typeError && <p role="alert" className="mt-1 text-sm font-medium text-red-700">{typeError}</p>}
    </div>
  );
}

/** Clock face: AM/PM, then the hour on the dial, then :00 / :30. Or type the time. */
function Clock({ slots, value, onPick }) {
  const halves = ['AM', 'PM'].filter((h) => slots.some((t) => half(t) === h));
  const [ampm, setAmpm] = useState(value ? half(value) : halves[0]);
  const [hour, setHour] = useState(value ? h12(value) : null);
  const [typed, setTyped] = useState('');
  const [typeError, setTypeError] = useState(null);

  const inHalf = slots.filter((t) => half(t) === ampm);
  const minutesFor = (h) => inHalf.filter((t) => h12(t) === h);
  const chooseHour = (h) => {
    const opts = minutesFor(h);
    if (opts.length === 1) return onPick(opts[0]); // only one time in that hour
    setHour(h);
  };
  const typeTime = (v) => {
    setTyped(v);
    if (!v) return setTypeError(null);
    if (slots.includes(v)) {
      setTypeError(null);
      onPick(v);
    } else setTypeError(`Not available. Choose from ${time12(slots[0])} to ${time12(slots.at(-1))}, every 30 minutes.`);
  };

  const angle = (h) => (h % 12) * 30; // 12 at the top
  return (
    <div className="picker-pop rounded-3xl bg-white p-4 shadow-lg ring-1 ring-ink/10" role="group" aria-label="Choose a delivery time">
      <div className="mb-3 flex justify-center gap-2" role="group" aria-label="Morning or evening">
        {['AM', 'PM'].map((h) => (
          <button key={h} type="button" aria-pressed={ampm === h} disabled={!halves.includes(h)} onClick={() => { setAmpm(h); setHour(null); }}
            className={`rounded-full px-5 py-1.5 font-extrabold disabled:opacity-30 ${ampm === h ? 'bg-brand text-white' : 'bg-blueberry'}`}>{h}</button>
        ))}
      </div>

      <div className="clock-face relative mx-auto aspect-square w-full max-w-64 rounded-full bg-vanilla shadow-inner ring-4 ring-strawberry">
        {hour && (
          <span aria-hidden="true" className="absolute left-1/2 top-1/2 h-[34%] w-1 origin-bottom rounded-full bg-brand transition-transform"
            style={{ transform: `translate(-50%, -100%) rotate(${angle(hour)}deg)` }} />
        )}
        <span aria-hidden="true" className="absolute left-1/2 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand" />
        {[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h) => {
          const ok = minutesFor(h).length > 0;
          const rad = ((angle(h) - 90) * Math.PI) / 180;
          return (
            <button key={h} type="button" disabled={!ok} aria-pressed={hour === h} aria-label={`${h} ${ampm}`} onClick={() => chooseHour(h)}
              style={{ left: `${50 + 40 * Math.cos(rad)}%`, top: `${50 + 40 * Math.sin(rad)}%` }}
              className={`absolute grid h-10 w-10 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full text-base font-extrabold transition active:scale-90 ${
                hour === h ? 'bg-brand text-white shadow' : ok ? 'bg-pista hover:ring-2 hover:ring-brand' : 'text-ink/25'}`}>
              {h}
            </button>
          );
        })}
      </div>

      {hour && (
        <div className="mt-3 flex justify-center gap-2" role="group" aria-label="Minutes">
          {minutesFor(hour).map((t) => (
            <button key={t} type="button" aria-pressed={value === t} onClick={() => onPick(t)}
              className={`rounded-full px-4 py-2 font-extrabold transition active:scale-90 ${value === t ? 'bg-brand text-white' : 'bg-mango'}`}>
              {time12(t)}
            </button>
          ))}
        </div>
      )}

      <label className="mt-4 block text-sm font-semibold">Or type a time
        <input type="time" step={1800} className="mt-1 w-full rounded-xl border border-ink/20 bg-white px-3 py-2 text-base"
          min={slots[0]} max={slots.at(-1)} value={typed} onChange={(e) => typeTime(e.target.value)} />
      </label>
      {typeError && <p role="alert" className="mt-1 text-sm font-medium text-red-700">{typeError}</p>}
    </div>
  );
}
