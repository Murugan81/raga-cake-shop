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

/** A big tappable option (radio-like). */
export function Choice({ selected, onClick, children, className = '', ...rest }) {
  return (
    <button type="button" data-nav-item aria-pressed={selected} onClick={onClick} {...rest}
      className={`rounded-2xl p-4 text-left ring-1 transition focus-visible:outline-3 focus-visible:outline-brand ${selected ? 'bg-brand/10 ring-2 ring-brand' : 'bg-white ring-ink/15 hover:ring-ink/30'} ${className}`}>
      {children}
    </button>
  );
}

export function StepNav({ onBack, onNext, nextLabel = 'Next', busy = false, nextDisabled = false }) {
  return (
    <div className="sticky bottom-[4.5rem] z-10 mt-6 flex gap-3 bg-surface/95 py-3 backdrop-blur">
      {onBack && (
        <button type="button" onClick={onBack} className="flex-1 rounded-full bg-white py-3 font-semibold ring-1 ring-ink/20">Back</button>
      )}
      <button type="button" onClick={onNext} disabled={busy || nextDisabled}
        className="flex-[2] rounded-full bg-brand py-3 text-lg font-semibold text-white disabled:opacity-60">
        {busy ? 'Please wait…' : nextLabel}
      </button>
    </div>
  );
}
