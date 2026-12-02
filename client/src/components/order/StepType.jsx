import { useRef } from 'react';
import { Choice, FieldError } from './ui.jsx';
import { useGridKeys } from '../../hooks/useGridKeys.js';
import { CUSTOM } from '../../lib/order.js';
import { weightLabel } from '../../lib/format.js';

export function StepType({ draft, update, choose, errors, menu, money }) {
  const list = useRef(null);
  useGridKeys(list);
  const pick = (code) => {
    if (code === draft.cake_type) return choose({});
    choose({ cake_type: code, cake_id: null, weight_kg: code === CUSTOM ? menu.custom.min_kg : null, delivery_date: '', delivery_time: '' });
  };
  return (
    <section aria-labelledby="type-title" className="space-y-4">
      <h2 id="type-title" className="text-xl font-bold">Choose a cake type</h2>
      <div ref={list} className="grid gap-4" role="group" aria-label="Cake type">
        {menu.cake_types.map((t, i) => (
          <Choice key={t.code} tone={i} selected={draft.cake_type === t.code} onClick={() => pick(t.code)}>
            <span className="block text-lg font-extrabold">{t.label}</span>
            <span className="text-sm font-semibold text-ink/75">{t.weights.map(weightLabel).join(' · ')}</span>
          </Choice>
        ))}
        <Choice tone={menu.cake_types.length} selected={draft.cake_type === CUSTOM} onClick={() => pick(CUSTOM)}>
          <span className="block text-lg font-extrabold">{menu.custom.label}</span>
          <span className="text-sm font-semibold text-ink/75">Your own design · {money(menu.custom.price_per_kg)} per kg · from {menu.custom.min_kg} kg</span>
        </Choice>
      </div>
      <FieldError id="cake_type-error" error={errors.cake_type} />
    </section>
  );
}
