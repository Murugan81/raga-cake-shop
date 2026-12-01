import { useRef } from 'react';
import { FieldError } from './ui.jsx';
import { CakeImage } from '../CakeImage.jsx';
import { useGridKeys } from '../../hooks/useGridKeys.js';

export function StepCake({ draft, update, errors, menu, money }) {
  const grid = useRef(null);
  useGridKeys(grid);
  const cakes = menu.cakes.filter((c) => c.type === draft.cake_type);
  const label = menu.cake_types.find((t) => t.code === draft.cake_type)?.label;
  const pick = (c) => update(c.id === draft.cake_id ? {} : { cake_id: c.id, weight_kg: null, delivery_date: '', delivery_time: '' });
  return (
    <section aria-labelledby="cake-title" className="space-y-4">
      <h2 id="cake-title" className="text-xl font-bold">Choose your {label?.toLowerCase() ?? 'cake'}</h2>
      <div ref={grid} className="grid grid-cols-2 gap-3" role="group" aria-label="Cake">
        {cakes.map((c) => (
          <button key={c.id} type="button" data-nav-item aria-pressed={draft.cake_id === c.id} onClick={() => pick(c)}
            className={`overflow-hidden rounded-2xl bg-white text-left ring-1 focus-visible:outline-3 focus-visible:outline-brand ${draft.cake_id === c.id ? 'ring-4 ring-brand' : 'ring-ink/15'}`}>
            <CakeImage src={c.photo} name={c.name} />
            <span className="block p-2 font-semibold leading-tight">{c.name}</span>
            <span className="block px-2 pb-2 text-sm text-ink/70">from {money(Math.min(...c.prices.map((p) => p.price)))}</span>
          </button>
        ))}
      </div>
      <FieldError id="cake_id-error" error={errors.cake_id} />
    </section>
  );
}
