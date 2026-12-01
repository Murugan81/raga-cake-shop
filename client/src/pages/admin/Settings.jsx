import { useEffect, useState } from 'react';
import { adminApi } from '../../lib/adminApi.js';
import { useAdmin } from './AdminShell.jsx';
import { useShopData } from '../../context/ShopData.jsx';
import { inputCls } from '../../components/order/ui.jsx';

const DAYS = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']];
// Defined outside the page so inputs inside keep focus while typing.
function Box({ title, children }) {
  return <section className="space-y-3 rounded-2xl bg-white p-4 ring-1 ring-ink/10"><h2 className="font-bold">{title}</h2>{children}</section>;
}
const kgList = (s) => s.split(',').map((x) => Number(x.trim())).filter((x) => x > 0);

/** Business rules editor. Saved only if the whole set is valid (checked by the server). */
export default function Settings() {
  const { run } = useAdmin();
  const { reload, money } = useShopData();
  const [orig, setOrig] = useState(null);
  const [s, setS] = useState(null);
  const [state, setState] = useState({ busy: false, error: null, fields: {}, ok: null });
  useEffect(() => {
    run(() => adminApi.settings()).then((r) => { setOrig(r.settings); setS(structuredClone(r.settings)); }).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!s) return <p className="p-6 text-center text-ink/60">Loading…</p>;

  const set = (k, v) => setS((x) => ({ ...x, [k]: v }));
  const setIn = (k, sub, v) => setS((x) => ({ ...x, [k]: { ...x[k], [sub]: v } }));
  const num = (v) => (v === '' ? '' : Number(v));
  const changed = Object.fromEntries(Object.entries(s).filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(orig[k])));
  const err = (k) => state.fields[k];

  const save = async () => {
    setState({ busy: true, error: null, fields: {}, ok: null });
    try {
      const r = await run(() => adminApi.updateSettings(changed));
      setOrig(r.settings);
      setS(structuredClone(r.settings));
      reload();
      setState({ busy: false, error: null, fields: {}, ok: 'Settings saved. Customers see the new rules right away.' });
    } catch (e) {
      setState({ busy: false, error: e.message, fields: e.data?.fields ?? {}, ok: null });
    }
  };

  const N = ({ label, k, sub, step = 1, hint }) => {
    const value = sub ? s[k][sub] : s[k];
    const e = err(sub ? `${k}.${sub}` : k);
    return (
      <label className="block text-sm font-semibold">{label}
        <input type="number" step={step} min="0" className={`${inputCls(e)} mt-1 font-normal`} value={value}
          onChange={(ev) => (sub ? setIn(k, sub, num(ev.target.value)) : set(k, num(ev.target.value)))} />
        {hint && <span className="block font-normal text-ink/60">{hint}</span>}
        {e && <span className="block font-normal text-red-700">{e}</span>}
      </label>
    );
  };

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Settings</h1>
      <div className="grid gap-4 md:grid-cols-2">
        <Box title="Opening hours">
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm font-semibold">Opens<input type="time" className={`${inputCls(err('open_time/close_time'))} mt-1`} value={s.open_time} onChange={(e) => set('open_time', e.target.value)} /></label>
            <label className="text-sm font-semibold">Closes<input type="time" className={`${inputCls(err('open_time/close_time'))} mt-1`} value={s.close_time} onChange={(e) => set('close_time', e.target.value)} /></label>
          </div>
          {err('open_time/close_time') && <p className="text-sm text-red-700">{err('open_time/close_time')}</p>}
          <fieldset><legend className="text-sm font-semibold">Open days</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {DAYS.map(([d, label]) => (
                <label key={d} className="flex items-center gap-1 text-sm"><input type="checkbox" className="accent-brand" checked={s.open_days.includes(d)}
                  onChange={(e) => set('open_days', e.target.checked ? [...s.open_days, d] : s.open_days.filter((x) => x !== d))} />{label}</label>
              ))}
            </div>
            {err('open_days') && <p className="text-sm text-red-700">{err('open_days')}</p>}
          </fieldset>
          <div className="grid grid-cols-2 gap-2">
            {N({ label: 'Slot length (minutes)', k: 'slot_minutes' })}
            {N({ label: 'Book up to (days ahead)', k: 'max_advance_days' })}
          </div>
        </Box>

        <Box title="Ready-time rules">
          <div className="grid grid-cols-2 gap-2">
            {N({ label: 'In shop: ready in (minutes)', k: 'in_shop_ready_minutes' })}
            {N({ label: 'Freshly made: needs (hours)', k: 'long_prep_hours' })}
            {N({ label: 'Custom cake: needs (hours)', k: 'custom_min_hours' })}
            {N({ label: 'Default daily stock', k: 'limited_stock_default', hint: 'Limited-stock pieces when today’s count is not set' })}
          </div>
        </Box>

        <Box title="Money">
          <div className="grid grid-cols-2 gap-2">
            {N({ label: 'Advance (%)', k: 'advance_percent' })}
            {N({ label: 'Free cancel window (hours)', k: 'cancel_window_hours' })}
          </div>
          <h3 className="pt-2 text-sm font-bold">Home delivery</h3>
          <div className="grid grid-cols-2 gap-2">
            {N({ label: 'Near = up to (km)', k: 'delivery', sub: 'near_km', step: 0.5 })}
            {N({ label: 'Order value limit', k: 'delivery', sub: 'near_threshold' })}
            {N({ label: `Near, order ≥ limit`, k: 'delivery', sub: 'near_at_or_above' })}
            {N({ label: 'Near, order below limit', k: 'delivery', sub: 'near_below' })}
            {N({ label: 'Far', k: 'delivery', sub: 'far' })}
          </div>
          <p className="text-xs text-ink/60">Now: up to {s.delivery.near_km} km {money(s.delivery.near_at_or_above)} for orders of {money(s.delivery.near_threshold)}+, else {money(s.delivery.near_below)}; above: {money(s.delivery.far)}.</p>
        </Box>

        <Box title={s.custom_cake.label}>
          <div className="grid grid-cols-2 gap-2">
            {N({ label: 'Price per kg', k: 'custom_cake', sub: 'price_per_kg' })}
            {N({ label: 'Minimum kg', k: 'custom_cake', sub: 'min_kg', step: 0.5 })}
            {N({ label: 'Step (kg)', k: 'custom_cake', sub: 'step_kg', step: 0.5 })}
            {N({ label: 'Maximum kg', k: 'custom_cake', sub: 'max_kg', step: 0.5 })}
            {N({ label: 'Max flavours', k: 'custom_cake', sub: 'max_flavours' })}
            {N({ label: 'Max photos', k: 'custom_cake', sub: 'max_photos' })}
          </div>
        </Box>

        <Box title="Cake sizes">
          {Object.entries(s.cake_types).map(([code, t]) => (
            <fieldset key={code} className="space-y-2 rounded-xl bg-surface p-3">
              <legend className="font-semibold">{t.label}</legend>
              {[['weights', 'Sizes (kg)'], ['in_shop_weights', 'Ready in shop'], ['limited_stock_weights', 'Few pieces (daily stock)']].map(([sub, label]) => (
                <label key={sub} className="block text-sm">{label}
                  <input className={inputCls(err(`cake_types.${code}.${sub}`))} defaultValue={t[sub].join(', ')} aria-label={`${t.label} ${label}`}
                    onBlur={(e) => set('cake_types', { ...s.cake_types, [code]: { ...t, [sub]: kgList(e.target.value) } })} />
                  {err(`cake_types.${code}.${sub}`) && <span className="text-red-700">{err(`cake_types.${code}.${sub}`)}</span>}
                </label>
              ))}
            </fieldset>
          ))}
          <p className="text-xs text-ink/60">Comma-separated, e.g. 0.5, 1, 2. A new size needs a price for each cake in the Menu tab before customers can pick it.</p>
        </Box>
      </div>

      <div className="sticky bottom-0 space-y-2 bg-surface/95 py-3 backdrop-blur">
        {state.error && <p role="alert" className="font-medium text-red-700">{state.error}</p>}
        {state.ok && <p role="status" className="font-medium text-green-800">{state.ok}</p>}
        <button type="button" disabled={!Object.keys(changed).length || state.busy} onClick={save}
          className="w-full rounded-full bg-brand py-3 text-lg font-semibold text-white disabled:opacity-50">
          {state.busy ? 'Saving…' : Object.keys(changed).length ? `Save ${Object.keys(changed).length} change${Object.keys(changed).length > 1 ? 's' : ''}` : 'No changes'}
        </button>
      </div>
    </div>
  );
}
