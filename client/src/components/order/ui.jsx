// Small form building blocks for the booking steps (easy to restyle in Phase 2).
export function FieldError({ id, error }) {
  if (!error) return null;
  return <p id={id} role="alert" className="mt-1 text-sm font-medium text-red-700">{error}</p>;
}

export function Field({ id, label, hint, error, children, optional }) {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-semibold">
        {label} {optional && <span className="font-normal text-ink/50">(optional)</span>}
      </label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-ink/60">{hint}</p>}
      <FieldError id={`${id}-error`} error={error} />
    </div>
  );
}

export const inputCls = (error) =>
  `w-full rounded-xl border bg-white px-3 py-2.5 text-base outline-none focus:ring-2 focus:ring-brand ${error ? 'border-red-600' : 'border-ink/20'}`;

// Ice-cream colours, used in turn for the options (from config theme.pastels)
export const TONES = ['bg-strawberry', 'bg-pista', 'bg-blueberry', 'bg-mango', 'bg-vanilla'];
export const toneBg = (i = 0) => TONES[i % TONES.length];

/** A big tappable option (radio-like): coloured, bold, with a tick when chosen. */
export function Choice({ selected, onClick, children, className = '', tone = 0, ...rest }) {
  return (
    <button type="button" data-nav-item aria-pressed={selected} onClick={onClick} {...rest}
      className={`choice relative rounded-2xl p-4 text-left font-bold shadow-sm focus-visible:outline-3 focus-visible:outline-brand ${toneBg(tone)} ${selected ? 'choice-on ring-4 ring-brand shadow-md' : 'ring-1 ring-ink/15 hover:ring-2 hover:ring-brand/40'} ${className}`}>
      {selected && (
        <span aria-hidden="true" className="absolute -right-2 -top-2 grid h-7 w-7 place-items-center rounded-full bg-brand text-sm font-black text-white shadow">✓</span>
      )}
      {children}
    </button>
  );
}

export function StepNav({ onBack, onNext, nextLabel = 'Next', busy = false, nextDisabled = false }) {
  return (
    <div className="sticky bottom-[4.5rem] z-10 mt-8 flex gap-3 rounded-full bg-white/40 p-2 backdrop-blur-md">
      {onBack && (
        <button type="button" onClick={onBack} className="flex-1 rounded-full bg-white py-3 font-semibold shadow-sm ring-1 ring-ink/20">Back</button>
      )}
      {onNext && (
        <button type="button" onClick={onNext} disabled={busy || nextDisabled}
          className="flex-[2] rounded-full bg-brand py-3 text-lg font-semibold text-white shadow-md disabled:opacity-60">
          {busy ? 'Please wait…' : nextLabel}
        </button>
      )}
    </div>
  );
}
