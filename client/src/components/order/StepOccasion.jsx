import { useRef } from 'react';
import { Choice, Field, FieldError, inputCls } from './ui.jsx';
import { useGridKeys } from '../../hooks/useGridKeys.js';

export function StepOccasion({ draft, update, errors, shop }) {
  const list = useRef(null);
  useGridKeys(list);
  const occ = shop.occasions.find((o) => o.code === draft.occasion);
  return (
    <section aria-labelledby="occ-title" className="space-y-4">
      <h2 id="occ-title" className="text-xl font-bold">What is the occasion?</h2>
      <div ref={list} className="grid gap-3" role="group" aria-label="Occasion">
        {shop.occasions.map((o, i) => (
          <Choice key={o.code} tone={i} selected={draft.occasion === o.code} onClick={() => update({ occasion: o.code })}>
            <span className="text-lg font-extrabold">{o.label}</span>
          </Choice>
        ))}
      </div>
      <FieldError id="occasion-error" error={errors.occasion} />
      {occ?.needs_text && (
        <Field id="occasion_other" label="Which celebration?" error={errors.occasion_other}>
          <input id="occasion_other" className={inputCls(errors.occasion_other)} maxLength={60} autoFocus
            placeholder={occ.placeholder ?? ''} value={draft.occasion_other} onChange={(e) => update({ occasion_other: e.target.value })} />
        </Field>
      )}
    </section>
  );
}
