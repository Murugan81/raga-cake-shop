import { CakeImage } from './CakeImage.jsx';
import { ReadyBadge } from './ReadyBadge.jsx';
import { weightLabel } from '../lib/format.js';
import { toneBg } from './order/ui.jsx';

/**
 * Menu card. Phase 2 hook: wrap the <button> in a Framer Motion component
 * (e.g. motion.button with whileTap) — `onTap` is the single tap entry point.
 * data-nav-item makes it reachable with the keyboard arrows (useGridKeys).
 */
export function CakeCard({ cake, timing, money, onTap, tone = 0 }) {
  return (
    <button type="button" data-nav-item onClick={() => onTap(cake)}
      className={`flex flex-col overflow-hidden rounded-2xl text-left ${toneBg(tone)} shadow-sm ring-1 ring-ink/10 transition hover:shadow-md focus-visible:outline-3 focus-visible:outline-brand`}>
      <CakeImage src={cake.photo} name={cake.name} />
      <div className="flex flex-1 flex-col gap-1 p-3">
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
