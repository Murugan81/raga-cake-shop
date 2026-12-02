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

const SKIN = '#d9a066';
const HAIR = '#3b2418';
const fill = (c) => ({ fill: c });

/** Friendly face + party hat, shared by both children. Local coords: feet at (0,0). */
function Head({ hat, children }) {
  return (
    <g>
      {children /* hair behind the head */}
      <circle cx="0" cy="-78" r="16" style={fill(SKIN)} />
      <path d="M-15 -82c2-12 26-14 30 0c-6-5-12-7-15-7s-9 2-15 7z" style={fill(HAIR)} />
      <circle cx="-5.5" cy="-77" r="2.2" style={fill('#2b1a14')} />
      <circle cx="5.5" cy="-77" r="2.2" style={fill('#2b1a14')} />
      <circle cx="-4.8" cy="-77.8" r="0.7" style={fill('#ffffff')} />
      <circle cx="6.2" cy="-77.8" r="0.7" style={fill('#ffffff')} />
      <ellipse cx="-10" cy="-71" rx="3.4" ry="2" style={{ fill: '#ff8a80', opacity: 0.7 }} />
      <ellipse cx="10" cy="-71" rx="3.4" ry="2" style={{ fill: '#ff8a80', opacity: 0.7 }} />
      <path d="M-4.5 -70.5q4.5 4.5 9 0" style={{ fill: 'none', stroke: '#7b3f2a', strokeWidth: 1.6, strokeLinecap: 'round' }} />
      {/* party hat */}
      <path d="M-10 -91L0 -117L10 -91z" style={fill(hat)} />
      <path d="M-6.5 -100L6.5 -100M-3.6 -108L3.6 -108" style={{ stroke: '#ffffff', strokeWidth: 2.2, strokeLinecap: 'round' }} />
      <circle cx="0" cy="-118" r="3.6" style={fill('#ffffff')} />
    </g>
  );
}

/** Girl with pigtails holding a balloon (left side). */
function Girl({ reduced }) {
  return (
    <g transform="translate(46 186)">
      <ellipse cx="0" cy="0" rx="22" ry="4" style={{ fill: '#000', opacity: 0.12 }} />
      <g style={reduced ? undefined : { animation: 'kid-hop 2.4s ease-in-out infinite' }}>
        {/* balloon on a string, bobbing */}
        <g style={reduced ? undefined : { animation: 'balloon-bob 3s ease-in-out infinite', transformBox: 'fill-box', transformOrigin: '50% 100%' }}>
          <path d="M-22 -66q-6 -24 -8 -48" style={{ fill: 'none', stroke: '#8d6e63', strokeWidth: 1 }} />
          <ellipse cx="-30" cy="-128" rx="12" ry="15" style={fill('#7e57c2')} />
          <ellipse cx="-34" cy="-134" rx="3" ry="5" style={{ fill: '#ffffff', opacity: 0.5 }} />
          <path d="M-32 -113h4l-2 3z" style={fill('#7e57c2')} />
        </g>
        <rect x="-8" y="-26" width="6" height="22" rx="3" style={fill(SKIN)} />
        <rect x="2" y="-26" width="6" height="22" rx="3" style={fill(SKIN)} />
        <ellipse cx="-5" cy="-3" rx="5" ry="3" style={fill('#880e4f')} />
        <ellipse cx="5" cy="-3" rx="5" ry="3" style={fill('#880e4f')} />
        <path d="M-19 -22L-9 -62H9L19 -22q-19 6 -38 0z" style={fill('#f06292')} />
        <path d="M-19 -22q19 6 38 0" style={{ fill: 'none', stroke: '#ffffff', strokeWidth: 2 }} />
        <circle cx="-6" cy="-40" r="1.8" style={fill('#ffffff')} />
        <circle cx="5" cy="-48" r="1.8" style={fill('#ffffff')} />
        <circle cx="8" cy="-32" r="1.8" style={fill('#ffffff')} />
        <path d="M-9 -58L-22 -68" style={{ stroke: SKIN, strokeWidth: 5, strokeLinecap: 'round' }} />
        <path d="M9 -58L16 -38" style={{ stroke: SKIN, strokeWidth: 5, strokeLinecap: 'round' }} />
        <Head hat="#ffb300">
          <circle cx="-17" cy="-80" r="6" style={fill(HAIR)} />
          <circle cx="17" cy="-80" r="6" style={fill(HAIR)} />
          <path d="M-21 -87l4 4-4 4zM21 -87l-4 4 4 4z" style={fill('#ec407a')} />
        </Head>
      </g>
    </g>
  );
}

/** Boy waving, holding a gift (right side). */
function Boy({ reduced }) {
  return (
    <g transform="translate(294 186)">
      <ellipse cx="0" cy="0" rx="22" ry="4" style={{ fill: '#000', opacity: 0.12 }} />
      <g style={reduced ? undefined : { animation: 'kid-hop 2.4s ease-in-out 1.2s infinite' }}>
        <rect x="-8" y="-26" width="6" height="22" rx="3" style={fill(SKIN)} />
        <rect x="2" y="-26" width="6" height="22" rx="3" style={fill(SKIN)} />
        <ellipse cx="-5" cy="-3" rx="5" ry="3" style={fill('#3949ab')} />
        <ellipse cx="5" cy="-3" rx="5" ry="3" style={fill('#3949ab')} />
        <rect x="-14" y="-36" width="28" height="13" rx="4" style={fill('#5c6bc0')} />
        <rect x="-14" y="-62" width="28" height="30" rx="9" style={fill('#43a047')} />
        <path d="M-6 -62l6 6 6-6" style={{ fill: 'none', stroke: '#ffffff', strokeWidth: 2 }} />
        {/* gift in the other hand */}
        <path d="M-12 -56L-20 -40" style={{ stroke: SKIN, strokeWidth: 5, strokeLinecap: 'round' }} />
        <rect x="-34" y="-46" width="16" height="14" rx="2" style={fill('#e91e63')} />
        <rect x="-27.5" y="-46" width="3" height="14" style={fill('#ffd54f')} />
        <path d="M-26 -46c-6-7-9 0 0 0c6-7 9 0 0 0z" style={{ fill: 'none', stroke: '#ffd54f', strokeWidth: 2 }} />
        {/* waving arm */}
        <g style={reduced ? undefined : { animation: 'kid-wave 1s ease-in-out infinite alternate', transformBox: 'fill-box', transformOrigin: '0% 100%' }}>
          <path d="M12 -56L24 -78" style={{ stroke: SKIN, strokeWidth: 5, strokeLinecap: 'round' }} />
          <circle cx="25" cy="-80" r="4" style={fill(SKIN)} />
        </g>
        <Head hat="#29b6f6" />
      </g>
    </g>
  );
}

/** Party flags across the top. */
function Bunting() {
  const colours = ['#f06292', '#ffb300', '#66bb6a', '#7e57c2', '#29b6f6'];
  const flags = Array.from({ length: 11 }, (_, i) => {
    const x = 70 + i * 20;
    const y = 10 + 12 * Math.sin((Math.PI * (x - 60)) / 220); // follow the sagging rope
    return <path key={i} d={`M${x - 7} ${y}L${x + 7} ${y}L${x} ${y + 13}z`} style={fill(colours[i % colours.length])} />;
  });
  return (
    <g>
      <path d="M60 10Q170 34 280 10" style={{ fill: 'none', stroke: '#a1887f', strokeWidth: 1.2 }} />
      {flags}
    </g>
  );
}

/**
 * Party scene: a 3-D-looking cake turning on a cake stand, a girl with a balloon
 * and a boy waving on either side, flags above and sprinkles / ice flakes falling.
 * The turning is drawn by sliding the decorations sideways under a shaded overlay.
 * Respects "reduce motion".
 */
export function SpinningCake() {
  const reduced = useReducedMotion();
  const slide = (from, to, dur) => (reduced ? null
    : <animateTransform attributeName="patternTransform" type="translate" from={from} to={to} dur={dur} repeatCount="indefinite" />);
  return (
    <div className="relative mx-auto w-full max-w-sm overflow-hidden" data-testid="spinning-cake">
      {!reduced && SPRINKLES.map((s) => <Sprinkle key={s.left} s={s} />)}
      <svg viewBox="0 0 340 196" role="img" aria-label="Cake with two children celebrating" className="relative w-full">
        <defs>
          <pattern id="sc-dots" width="24" height="40" patternUnits="userSpaceOnUse">
            <circle cx="6" cy="14" r="3.2" style={fill('var(--color-brand)')} />
            <circle cx="18" cy="27" r="3.2" style={fill('#ffffff')} />
            {slide('0 0', '24 0', '1.6s')}
          </pattern>
          <pattern id="sc-drips" width="20" height="80" patternUnits="userSpaceOnUse">
            <path d="M0 0h20v6c-3 0-3 9-6 9s-2-9-5-9-3 5-5 5-2-5-4-5z" style={fill('var(--color-strawberry)')} />
            {slide('0 0', '20 0', '1.3s')}
          </pattern>
          {/* round shading: dark edges, a bright highlight on the left -> looks 3-D */}
          <linearGradient id="sc-shade" x1="0" x2="1">
            <stop offset="0" stopColor="#000" stopOpacity="0.35" />
            <stop offset="0.16" stopColor="#000" stopOpacity="0" />
            <stop offset="0.3" stopColor="#fff" stopOpacity="0.55" />
            <stop offset="0.42" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.8" stopColor="#000" stopOpacity="0.08" />
            <stop offset="1" stopColor="#000" stopOpacity="0.4" />
          </linearGradient>
          <radialGradient id="sc-top" cx="0.38" cy="0.3" r="0.75">
            <stop offset="0" stopColor="#fff" stopOpacity="0.7" />
            <stop offset="0.6" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.12" />
          </radialGradient>
          <linearGradient id="sc-metal" x1="0" x2="1">
            <stop offset="0" stopColor="#b0bec5" />
            <stop offset="0.35" stopColor="#ffffff" />
            <stop offset="1" stopColor="#90a4ae" />
          </linearGradient>
        </defs>

        <Bunting />
        <ellipse cx="170" cy="190" rx="70" ry="5" style={{ fill: '#000', opacity: 0.14 }} />
        <Girl reduced={reduced} />
        <Boy reduced={reduced} />

        <g transform="translate(90 26)" style={reduced ? undefined : { animation: 'cake-bob 3s ease-in-out infinite' }}>
          {/* cake stand: base, stem, plate */}
          <ellipse cx="80" cy="160" rx="30" ry="6" fill="url(#sc-metal)" />
          <path d="M72 140h16l4 20h-24z" fill="url(#sc-metal)" />
          <ellipse cx="80" cy="140" rx="68" ry="10" style={fill('#cfd8dc')} />
          <ellipse cx="80" cy="136" rx="68" ry="10" fill="url(#sc-metal)" />
          {/* bottom tier */}
          <path d="M22 98v32a58 10 0 0 0 116 0V98z" style={fill('var(--color-pista)')} />
          <path d="M22 98v32a58 10 0 0 0 116 0V98z" fill="url(#sc-dots)" />
          <path d="M22 98v32a58 10 0 0 0 116 0V98z" fill="url(#sc-shade)" />
          <ellipse cx="80" cy="98" rx="58" ry="10" style={fill('var(--color-vanilla)')} />
          <ellipse cx="80" cy="98" rx="58" ry="10" fill="url(#sc-top)" />
          <ellipse cx="80" cy="99" rx="40" ry="6.5" style={{ fill: '#000', opacity: 0.12 }} /> {/* shadow of the top tier */}
          {/* top tier */}
          <path d="M42 62v30a38 8 0 0 0 76 0V62z" style={fill('var(--color-vanilla)')} />
          <path d="M42 62v30a38 8 0 0 0 76 0V62z" fill="url(#sc-drips)" />
          <path d="M42 62v30a38 8 0 0 0 76 0V62z" fill="url(#sc-shade)" />
          <ellipse cx="80" cy="62" rx="38" ry="8" style={fill('var(--color-strawberry)')} />
          <ellipse cx="80" cy="62" rx="38" ry="8" fill="url(#sc-top)" />
          {/* cherries going round on top */}
          {[0, 1, 2].map((i) => (
            reduced
              ? <circle key={i} r="4.5" cx={62 + i * 18} cy="61" style={fill('var(--color-brand-dark)')} />
              : (
                <circle key={i} r="4.5" cx="0" cy="0" style={fill('var(--color-brand-dark)')}>
                  <animateMotion dur="3s" begin={`${-i}s`} repeatCount="indefinite" path="M80 66a30 5 0 1 1 0.1 0" />
                </circle>
              )
          ))}
          {/* candle */}
          <rect x="77" y="34" width="6" height="24" rx="2" style={fill('var(--color-mango)')} />
          <rect x="78" y="35" width="1.6" height="22" rx="0.8" style={{ fill: '#fff', opacity: 0.7 }} />
          <circle cx="80" cy="28" r="7" style={{ fill: '#ffcc80', opacity: 0.35 }} />
          <path d="M80 22c4 5 4 9 0 11c-4-2-4-6 0-11z" style={fill('#ff9800')} />
          <path d="M80 26c1.6 2.4 1.6 4.4 0 5.4c-1.6-1-1.6-3 0-5.4z" style={fill('#fff59d')} />
        </g>
      </svg>
    </div>
  );
}
