import { useRef } from 'react';
import { Choice, Field, FieldError, inputCls } from './ui.jsx';
import { useGridKeys } from '../../hooks/useGridKeys.js';

export function StepOccasion({ draft, update, choose, errors, shop }) {
  const list = useRef(null);
  useGridKeys(list);
  const occ = shop.occasions.find((o) => o.code === draft.occasion);
  return (
    <section aria-labelledby="occ-title" className="space-y-4">
      <h2 id="occ-title" className="text-xl font-bold">What is the occasion?</h2>
      <div ref={list} className="grid gap-5" role="group" aria-label="Occasion">
        {shop.occasions.map((o, i) => (
          <Choice key={o.code} tone={i} selected={draft.occasion === o.code} style={{ animationDelay: `${i * 0.1}s` }}
            className="choice-big flex min-h-24 items-center gap-4 px-5"
            onClick={() => (o.needs_text ? update({ occasion: o.code }) : choose({ occasion: o.code }))}>
            <span aria-hidden="true" className="choice-icon grid h-16 w-16 shrink-0 place-items-center rounded-full bg-white/80 text-4xl shadow-inner">{o.icon ?? '🎉'}</span>
            <span className="flex-1 text-xl font-extrabold">{o.label}</span>
            <span aria-hidden="true" className="text-2xl font-black text-brand/70">›</span>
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
