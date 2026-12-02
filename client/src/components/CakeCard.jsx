import { CakeImage } from './CakeImage.jsx';
import { ReadyBadge } from './ReadyBadge.jsx';
import { weightLabel } from '../lib/format.js';
import { toneBg } from './order/ui.jsx';

const MAX_TILT = 12; // degrees

/** 3-D tilt that follows the finger / mouse, written straight to CSS variables (no re-render). */
function tilt(e) {
  const el = e.currentTarget;
  const r = el.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width; // 0..1
  const y = (e.clientY - r.top) / r.height;
  el.style.setProperty('--rx', `${((0.5 - y) * MAX_TILT).toFixed(2)}deg`);
  el.style.setProperty('--ry', `${((x - 0.5) * MAX_TILT).toFixed(2)}deg`);
  el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
  el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
}
function untilt(e) {
  for (const k of ['--rx', '--ry', '--mx', '--my']) e.currentTarget.style.removeProperty(k);
}

/**
 * Menu card. Phase 2 hook: wrap the <button> in a Framer Motion component
 * (e.g. motion.button with whileTap) — `onTap` is the single tap entry point.
 * data-nav-item makes it reachable with the keyboard arrows (useGridKeys).
 */
export function CakeCard({ cake, timing, money, onTap, tone = 0, index = 0 }) {
  return (
    <button type="button" data-nav-item onClick={() => onTap(cake)}
      onPointerMove={tilt} onPointerLeave={untilt} onPointerCancel={untilt}
      style={{ animationDelay: `${Math.min(index, 11) * 0.07}s` }}
      className={`card3d flex flex-col rounded-2xl text-left ${toneBg(tone)} shadow-sm ring-1 ring-ink/10 focus-visible:outline-3 focus-visible:outline-brand`}>
      <span className="card3d-img block overflow-hidden rounded-t-2xl"><CakeImage src={cake.photo} name={cake.name} /></span>
      <span className="card3d-shine" aria-hidden="true" />
      <div className="card3d-body flex flex-1 flex-col gap-1 p-3">
        <h3 className="font-extrabold leading-tight">{cake.name}</h3>
        {cake.is_new && <span className="w-fit rounded-full bg-brand px-2 text-[11px] font-black tracking-wide text-white">NEW</span>}
        {cake.eggless && <span className="w-fit rounded-full bg-green-100 px-2 text-[11px] font-semibold text-green-800">Eggless</span>}
        <ul className="mt-1 space-y-1 text-sm">
          {cake.prices.map((p) => (
            <li key={p.weight_kg} className="flex flex-wrap items-center justify-between gap-x-1">
              <span>{weightLabel(p.weight_kg)}</span>
              <span className="font-semibold">{money(p.price)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-1 flex flex-wrap gap-1">
          {[...new Set(cake.prices.map((p) => `${p.ready}|${p.in_shop_stock ?? ''}`))].map((k) => (
            <ReadyBadge key={k} price={cake.prices.find((p) => `${p.ready}|${p.in_shop_stock ?? ''}` === k)} timing={timing} />
          ))}
        </div>
      </div>
    </button>
  );
}
