import { useEffect, useState } from 'react';

// Fixed list so the sprinkle "rain" looks the same on every visit (and in tests).
// left = % across, d = delay (s), t = fall time (s), c = colour, k = shape.
const SPRINKLES = [
  { left: 6, d: 0, t: 3.2, c: 'var(--color-strawberry)', k: 'bar' },
  { left: 14, d: 1.4, t: 2.8, c: '#ffffff', k: 'ice' },
  { left: 22, d: 0.6, t: 3.6, c: 'var(--color-pista)', k: 'bar' },
  { left: 30, d: 2.1, t: 3.0, c: 'var(--color-mango)', k: 'dot' },
  { left: 38, d: 0.3, t: 3.4, c: '#ffffff', k: 'ice' },
  { left: 46, d: 1.8, t: 2.9, c: 'var(--color-blueberry)', k: 'bar' },
  { left: 54, d: 0.9, t: 3.3, c: 'var(--color-strawberry)', k: 'dot' },
  { left: 62, d: 2.4, t: 3.1, c: '#ffffff', k: 'ice' },
  { left: 70, d: 0.2, t: 3.5, c: 'var(--color-mango)', k: 'bar' },
  { left: 78, d: 1.2, t: 2.7, c: 'var(--color-pista)', k: 'dot' },
  { left: 86, d: 2.7, t: 3.2, c: '#ffffff', k: 'ice' },
  { left: 93, d: 0.7, t: 3.0, c: 'var(--color-blueberry)', k: 'bar' },
];

function useReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(query).matches);
  useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return undefined;
    const on = () => setReduced(m.matches);
    m.addEventListener?.('change', on);
    return () => m.removeEventListener?.('change', on);
  }, []);
  return reduced;
}

function Sprinkle({ s }) {
  const style = { left: `${s.left}%`, animationDelay: `${s.d}s`, animationDuration: `${s.t}s` };
  if (s.k === 'ice') {
    // a little "ice" flake
    return (
      <svg className="sprinkle" style={style} width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
        <g style={{ stroke: '#ffffff' }} strokeWidth="1.6" strokeLinecap="round">
          <path d="M6 1v10M1.7 3.5l8.6 5M1.7 8.5l8.6-5" />
        </g>
      </svg>
    );
  }
  return (
    <span className="sprinkle rounded-full shadow-sm" aria-hidden="true"
      style={{ ...style, background: s.c, width: s.k === 'bar' ? 4 : 7, height: s.k === 'bar' ? 11 : 7 }} />
  );
}

/**
 * Small cake turning on a stand, with sprinkles and ice flakes falling around it.
 * The turning is drawn by sliding the decorations sideways under a shaded overlay
 * (looks 3-D, stays readable). Respects "reduce motion".
 */
export function SpinningCake() {
  const reduced = useReducedMotion();
  const slide = (from, to, dur) => (reduced ? null
    : <animateTransform attributeName="patternTransform" type="translate" from={from} to={to} dur={dur} repeatCount="indefinite" />);
  return (
    <div className="relative mx-auto h-44 w-full max-w-xs overflow-hidden" data-testid="spinning-cake">
      {!reduced && SPRINKLES.map((s) => <Sprinkle key={s.left} s={s} />)}
      <div className="relative mx-auto mt-3 w-40" style={reduced ? undefined : { animation: 'cake-bob 3s ease-in-out infinite' }}>
        <svg viewBox="0 0 160 150" role="img" aria-label="Cake" className="w-full drop-shadow-md">
          <defs>
            <pattern id="sc-dots" width="24" height="40" patternUnits="userSpaceOnUse">
              <circle cx="6" cy="14" r="3.2" style={{ fill: 'var(--color-brand)' }} />
              <circle cx="18" cy="27" r="3.2" style={{ fill: '#ffffff' }} />
              {slide('0 0', '24 0', '1.6s')}
            </pattern>
            <pattern id="sc-drips" width="20" height="80" patternUnits="userSpaceOnUse">
              <path d="M0 0h20v6c-3 0-3 9-6 9s-2-9-5-9-3 5-5 5-2-5-4-5z" style={{ fill: 'var(--color-strawberry)' }} />
              {slide('0 0', '20 0', '1.3s')}
            </pattern>
            <linearGradient id="sc-shade" x1="0" x2="1">
              <stop offset="0" stopColor="#000" stopOpacity="0.28" />
              <stop offset="0.3" stopColor="#000" stopOpacity="0" />
              <stop offset="0.7" stopColor="#fff" stopOpacity="0.12" />
              <stop offset="1" stopColor="#000" stopOpacity="0.28" />
            </linearGradient>
          </defs>
          {/* stand */}
          <ellipse cx="80" cy="138" rx="66" ry="9" style={{ fill: 'var(--color-blueberry)' }} />
          <ellipse cx="80" cy="134" rx="66" ry="9" style={{ fill: '#ffffff' }} />
          {/* bottom tier */}
          <path d="M22 98v32a58 10 0 0 0 116 0V98z" style={{ fill: 'var(--color-pista)' }} />
          <path d="M22 98v32a58 10 0 0 0 116 0V98z" fill="url(#sc-dots)" />
          <path d="M22 98v32a58 10 0 0 0 116 0V98z" fill="url(#sc-shade)" />
          <ellipse cx="80" cy="98" rx="58" ry="10" style={{ fill: 'var(--color-vanilla)' }} />
          {/* top tier */}
          <path d="M42 62v30a38 8 0 0 0 76 0V62z" style={{ fill: 'var(--color-vanilla)' }} />
          <path d="M42 62v30a38 8 0 0 0 76 0V62z" fill="url(#sc-drips)" />
          <path d="M42 62v30a38 8 0 0 0 76 0V62z" fill="url(#sc-shade)" />
          <ellipse cx="80" cy="62" rx="38" ry="8" style={{ fill: 'var(--color-strawberry)' }} />
          {/* cherries going round on top */}
          {[0, 1, 2].map((i) => (
            reduced
              ? <circle key={i} r="4.5" cx={62 + i * 18} cy="61" style={{ fill: 'var(--color-brand-dark)' }} />
              : (
                <circle key={i} r="4.5" cx="0" cy="0" style={{ fill: 'var(--color-brand-dark)' }}>
                  <animateMotion dur="3s" begin={`${-i}s`} repeatCount="indefinite" path="M80 66a30 5 0 1 1 0.1 0" />
                </circle>
              )
          ))}
          {/* candle */}
          <rect x="77" y="34" width="6" height="24" rx="2" style={{ fill: 'var(--color-mango)' }} />
          <path d="M80 22c4 5 4 9 0 11c-4-2-4-6 0-11z" fill="#ff9800" />
        </svg>
      </div>
    </div>
  );
}
