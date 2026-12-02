import { useEffect, useState } from 'react';
import { adminApi } from '../../lib/adminApi.js';
import { useAdmin } from './AdminShell.jsx';
import { useShopData } from '../../context/ShopData.jsx';
import { CakeImage } from '../../components/CakeImage.jsx';
import { inputCls } from '../../components/order/ui.jsx';
import { dateLong, weightLabel } from '../../lib/format.js';

/** Menu manager: prices, details, on/off, today's limited stock, add cakes. */
export default function MenuManager() {
  const { run } = useAdmin();
  const { reload } = useShopData();
  const [data, setData] = useState(null);
  const [adding, setAdding] = useState(null);
  const load = () => run(() => adminApi.menu()).then(setData).catch(() => {});
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const saved = async () => { await load(); reload(); }; // customer screens use the new menu right away

  if (!data) return <p className="p-6 text-center text-ink/60">Loading…</p>;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Menu</h1>
        <p className="text-sm text-ink/70">Stock counts are for {dateLong(data.stock_day)}. Switch a cake off to hide it from customers (old orders keep it).</p>
      </div>
      {data.cake_types.map((t) => (
        <section key={t.code} aria-labelledby={`type-${t.code}`} className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 id={`type-${t.code}`} className="text-lg font-bold">{t.label}</h2>
            <button type="button" className="rounded-full bg-brand px-4 py-1.5 text-sm font-semibold text-white" onClick={() => setAdding(t.code)}>Add cake</button>
          </div>
          {adding === t.code && <CakeForm type={t} onClose={() => setAdding(null)} onSaved={async () => { setAdding(null); await saved(); }} />}
          <div className="grid gap-3 md:grid-cols-2">
            {data.cakes.filter((c) => c.type === t.code).map((c) => <CakeRow key={`${c.id}-${c.updated_at}`} cake={c} type={t} onSaved={saved} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

function useSave() {
  const [state, setState] = useState({ busy: false, error: null, fields: {}, ok: null });
  const save = async (fn, ok) => {
    setState({ busy: true, error: null, fields: {}, ok: null });
    try {
      await fn();
      setState({ busy: false, error: null, fields: {}, ok });
      return true;
    } catch (e) {
      setState({ busy: false, error: e.message, fields: e.data?.fields ?? {}, ok: null });
      return false;
    }
  };
  return [state, save];
}

function CakeRow({ cake: c, type, onSaved }) {
  const { run } = useAdmin();
  const [open, setOpen] = useState(false);
  const [prices, setPrices] = useState(() => Object.fromEntries(type.weights.map((w) => [w, c.prices[w] ?? ''])));
  const [details, setDetails] = useState({ name: c.name, description: c.description, included: c.included, eggless: c.eggless });
  const [stock, setStock] = useState(() => Object.fromEntries(Object.entries(c.stock).map(([w, q]) => [w, q ?? ''])));
  const [state, save] = useSave();

  const changedPrices = Object.fromEntries(Object.entries(prices).filter(([w, p]) => p !== '' && Number(p) !== c.prices[w]).map(([w, p]) => [w, Math.round(Number(p))]));
  const changedDetails = Object.fromEntries(Object.entries(details).filter(([k, v]) => v !== c[k]));
  const dirty = Object.keys(changedPrices).length || Object.keys(changedDetails).length;

  return (
    <article className={`space-y-3 rounded-2xl bg-white p-3 ring-1 ${c.active ? 'ring-ink/10' : 'opacity-70 ring-ink/10'}`} aria-label={c.name}>
      <div className="flex items-center gap-3">
        <div className="w-14 shrink-0 overflow-hidden rounded-lg"><CakeImage src={c.photo} name={c.name} /></div>
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold">{c.name}</h3>
          {c.missing_prices.length > 0 && <p className="text-xs font-semibold text-amber-800">Needs a price for {c.missing_prices.map(weightLabel).join(', ')} (not offered until set)</p>}
        </div>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" role="switch" className="h-5 w-5 accent-brand" checked={c.active} aria-label={`${c.name} on the menu`}
            onChange={(e) => save(() => run(() => adminApi.updateCake(c.id, { active: e.target.checked })), null).then((ok) => ok && onSaved())} />
          {c.active ? 'On' : 'Off'}
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" role="switch" className="h-5 w-5 accent-brand" checked={!!c.is_new} aria-label={`${c.name} is a new arrival`}
            onChange={(e) => save(() => run(() => adminApi.updateCake(c.id, { is_new: e.target.checked })), null).then((ok) => ok && onSaved())} />
          New
        </label>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {type.weights.map((w) => (
          <label key={w} className="text-sm">{weightLabel(w)}
            <input type="number" min="0" step="1" aria-label={`${c.name} price ${weightLabel(w)}`} className={inputCls(state.fields[`prices.${w}`])}
              value={prices[w]} onChange={(e) => setPrices((p) => ({ ...p, [w]: e.target.value }))} />
          </label>
        ))}
      </div>

      {Object.keys(stock).length > 0 && (
        <div className="flex flex-wrap items-end gap-2 rounded-xl bg-surface p-2">
          {Object.keys(stock).map((w) => (
            <label key={w} className="text-sm">In shop today ({weightLabel(Number(w))})
              <span className="mt-1 flex gap-2">
                <input type="number" min="0" max="999" aria-label={`${c.name} stock ${weightLabel(Number(w))}`} className={`${inputCls()} w-20`} placeholder="0"
                  value={stock[w]} onChange={(e) => setStock((x) => ({ ...x, [w]: e.target.value }))} />
                <button type="button" className="rounded-xl bg-ink px-3 text-sm font-semibold text-white"
                  onClick={() => save(() => run(() => adminApi.setStock({ cake_id: c.id, weight_kg: Number(w), qty: Math.round(Number(stock[w] || 0)) })), 'Stock saved.').then((ok) => ok && onSaved())}>
                  Set
                </button>
              </span>
            </label>
          ))}
        </div>
      )}

      <button type="button" className="text-sm font-semibold text-brand" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide details' : 'Edit name & details'}</button>
      {open && (
        <div className="space-y-2">
          <label className="block text-sm">Name<input className={inputCls(state.fields.name)} value={details.name} onChange={(e) => setDetails({ ...details, name: e.target.value })} /></label>
          <label className="block text-sm">Description<textarea rows={2} className={inputCls(state.fields.description)} value={details.description} onChange={(e) => setDetails({ ...details, description: e.target.value })} /></label>
          <label className="block text-sm">What's included<textarea rows={2} className={inputCls(state.fields.included)} value={details.included} onChange={(e) => setDetails({ ...details, included: e.target.value })} /></label>
          <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5 accent-brand" checked={details.eggless} onChange={(e) => setDetails({ ...details, eggless: e.target.checked })} />Eggless</label>
        </div>
      )}

      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}{Object.keys(state.fields).length ? `: ${Object.entries(state.fields).map(([k, v]) => `${k} ${v}`).join(' · ')}` : ''}</p>}
      {state.ok && <p role="status" className="text-sm text-green-800">{state.ok}</p>}
      {dirty ? (
        <button type="button" disabled={state.busy} className="w-full rounded-full bg-brand py-2 font-semibold text-white disabled:opacity-60"
          onClick={() => save(() => run(() => adminApi.updateCake(c.id, { ...changedDetails, ...(Object.keys(changedPrices).length && { prices: changedPrices }) })), 'Saved.').then((ok) => ok && onSaved())}>
          {state.busy ? 'Saving…' : `Save ${c.name}`}
        </button>
      ) : null}
    </article>
  );
}

function CakeForm({ type, onClose, onSaved }) {
  const { run } = useAdmin();
  const [v, setV] = useState({ name: '', description: '', included: '', eggless: false, prices: Object.fromEntries(type.weights.map((w) => [w, ''])) });
  const [state, save] = useSave();
  const submit = (e) => {
    e.preventDefault();
    const prices = Object.fromEntries(Object.entries(v.prices).filter(([, p]) => p !== '').map(([w, p]) => [w, Math.round(Number(p))]));
    save(() => run(() => adminApi.createCake({ type: type.code, name: v.name.trim(), description: v.description, included: v.included, eggless: v.eggless, prices })), null)
      .then((ok) => ok && onSaved());
  };
  return (
    <form onSubmit={submit} className="space-y-2 rounded-2xl bg-white p-4 ring-2 ring-brand/30" aria-label={`New ${type.label}`}>
      <h3 className="font-bold">New {type.label.replace(/s$/, '').toLowerCase()}</h3>
      <label className="block text-sm">Name<input required className={inputCls(state.fields.name)} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
      <div className="grid grid-cols-3 gap-2">
        {type.weights.map((w) => (
          <label key={w} className="text-sm">Price {weightLabel(w)}
            <input type="number" min="0" required className={inputCls(state.fields[`prices.${w}`])} value={v.prices[w]} onChange={(e) => setV({ ...v, prices: { ...v.prices, [w]: e.target.value } })} />
          </label>
        ))}
      </div>
      <label className="block text-sm">Description<textarea rows={2} className={inputCls()} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></label>
      <label className="block text-sm">What's included<textarea rows={2} className={inputCls()} value={v.included} onChange={(e) => setV({ ...v, included: e.target.value })} /></label>
      <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="h-5 w-5 accent-brand" checked={v.eggless} onChange={(e) => setV({ ...v, eggless: e.target.checked })} />Eggless</label>
      <p className="text-xs text-ink/60">The cake gets a placeholder picture until a photo is added (Media tab, next step).</p>
      {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
      <div className="flex gap-2">
        <button type="button" onClick={onClose} className="flex-1 rounded-full py-2 font-semibold ring-1 ring-ink/20">Close</button>
        <button type="submit" disabled={state.busy} className="flex-[2] rounded-full bg-brand py-2 font-semibold text-white disabled:opacity-60">Add cake</button>
      </div>
    </form>
  );
}
