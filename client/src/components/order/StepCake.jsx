import { useRef } from 'react';
import { FieldError, toneBg } from './ui.jsx';
import { CakeImage } from '../CakeImage.jsx';
import { useGridKeys } from '../../hooks/useGridKeys.js';

export function StepCake({ draft, choose, errors, menu, money }) {
  const grid = useRef(null);
  useGridKeys(grid);
  const cakes = menu.cakes.filter((c) => c.type === draft.cake_type);
  const label = menu.cake_types.find((t) => t.code === draft.cake_type)?.label;
  const pick = (c) => choose(c.id === draft.cake_id ? {} : { cake_id: c.id, weight_kg: null, delivery_date: '', delivery_time: '' });
  return (
    <section aria-labelledby="cake-title" className="space-y-4">
      <h2 id="cake-title" className="text-xl font-bold">Choose your {label?.toLowerCase() ?? 'cake'}</h2>
      <div ref={grid} className="grid grid-cols-2 gap-3" role="group" aria-label="Cake">
        {cakes.map((c, i) => (
          <button key={c.id} type="button" data-nav-item aria-pressed={draft.cake_id === c.id} onClick={() => pick(c)}
            className={`relative overflow-hidden rounded-2xl text-left shadow-sm focus-visible:outline-3 focus-visible:outline-brand ${toneBg(i)} ${draft.cake_id === c.id ? 'ring-4 ring-brand shadow-md' : 'ring-1 ring-ink/15'}`}>
            {draft.cake_id === c.id && <span aria-hidden="true" className="absolute right-2 top-2 z-10 grid h-7 w-7 place-items-center rounded-full bg-brand text-sm font-black text-white shadow">✓</span>}
            <CakeImage src={c.photo} name={c.name} />
            <span className="block p-2 font-extrabold leading-tight">{c.name}</span>
            <span className="block px-2 pb-2 text-sm font-bold text-brand-dark">from {money(Math.min(...c.prices.map((p) => p.price)))}</span>
          </button>
        ))}
      </div>
      <FieldError id="cake_id-error" error={errors.cake_id} />
    </section>
  );
}
