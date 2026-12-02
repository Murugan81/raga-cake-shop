import { useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useShopData } from '../context/ShopData.jsx';
import { CakeCard } from '../components/CakeCard.jsx';
import { CakeDetailSheet } from '../components/CakeDetailSheet.jsx';
import { useGridKeys } from '../hooks/useGridKeys.js';
import { durationText } from '../lib/format.js';
import { NEW, READY, newArrivals, readyToday } from '../lib/sections.js';

const CUSTOM = 'CUSTOM';

/** Menu: one tab per cake type + Customize. Arrow keys move between cards (PC). */
export default function Menu() {
  const { menu, money, armMusic } = useShopData();
  const [params, setParams] = useSearchParams();
  const types = [...menu.cake_types.map((t) => ({ code: t.code, label: t.label })), { code: CUSTOM, label: menu.custom.label },
    { code: NEW, label: 'New arrivals' }, { code: READY, label: 'Ready today' }];
  const active = types.some((t) => t.code === params.get('type')) ? params.get('type') : types[0].code;
  const [open, setOpen] = useState(null);
  const grid = useRef(null);
  const tabs = useRef([]);
  useGridKeys(grid, { enabled: !open });

  const choose = (code) => setParams({ type: code }, { replace: true });
  const onTabKey = (e, i) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const j = (i + step + types.length) % types.length;
    choose(types[j].code);
    tabs.current[j]?.focus();
  };
  const tap = (cake) => {
    armMusic(); // music may start only after a cake tap (never autoplay)
    setOpen(cake);
  };

  const cakes = active === NEW ? newArrivals(menu.cakes) : active === READY ? readyToday(menu.cakes) : menu.cakes.filter((c) => c.type === active);
  const empty = { [NEW]: 'New cakes are coming soon. Have a look at our other cakes.', [READY]: 'No cakes are ready in the shop right now. Book ahead and we will bake it for you.' }[active]
    ?? 'No cakes in this section right now.';
  const typeLabel = types.find((t) => t.code === active).label;

  return (
    <div className="p-4">
      <h1 className="menu-title mb-3 text-3xl font-black">Menu</h1>
      <div role="tablist" aria-label="Cake types" className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {types.map((t, i) => (
          <button key={t.code} ref={(el) => { tabs.current[i] = el; }} type="button" role="tab" aria-selected={t.code === active}
            tabIndex={t.code === active ? 0 : -1} onClick={() => choose(t.code)} onKeyDown={(e) => onTabKey(e, i)}
            className={`menu-tab shrink-0 rounded-full px-4 py-2 text-sm font-bold ${t.code === active ? 'menu-tab-on bg-brand text-white' : 'bg-white text-ink ring-1 ring-ink/15'}`}>
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" aria-label={typeLabel}>
        {active === CUSTOM ? (
          <section className="space-y-3 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-ink/10">
            {/* "Grand" hero image showing mixed flavours (Phase 2 may replace it with a 3D/animated one) */}
            {menu.custom.image ? (
              <img src={menu.custom.image} alt={`${menu.custom.label}: a tall cake with mixed flavours`} className="aspect-video w-full rounded-2xl object-cover" />
            ) : (
              <div className="grid aspect-video place-items-center rounded-2xl bg-gradient-to-br from-brand/20 via-brand/35 to-brand-dark/50">
                <span className="text-lg font-bold text-white drop-shadow">{menu.custom.label}</span>
              </div>
            )}
            <p>Design your own cake: mix any flavours from our menu, choose the theme, colours and tiers, and share reference photos.</p>
            <ul className="list-inside list-disc text-sm text-ink/80">
              <li><strong>{money(menu.custom.price_per_kg)} per kg</strong>, minimum {menu.custom.min_kg} kg ({menu.custom.step_kg} kg steps)</li>
              <li>Ready in at least {durationText(menu.timing.custom_min_hours * 60)}</li>
              <li>Up to {menu.custom.max_photos} reference photos</li>
            </ul>
            <Link to="/order?type=CUSTOM" className="block rounded-full bg-brand py-3 text-center text-lg font-semibold text-white">
              Design my cake
            </Link>
          </section>
        ) : (
          <>
          {active === READY && cakes.length > 0 && (
            <p className="mb-3 rounded-2xl bg-pista px-3 py-2 text-sm font-semibold text-green-900">Ready in the shop now: the sizes marked "In shop" can be picked up in about {durationText(menu.timing.in_shop_ready_minutes)}.</p>
          )}
          <div ref={grid} className="menu-stage grid grid-cols-2 gap-3">
            {cakes.map((c, i) => <CakeCard key={`${active}-${c.id}`} index={i} tone={i} cake={c} timing={menu.timing} money={money} onTap={tap} />)}
            {!cakes.length && <p className="col-span-2 rounded-2xl bg-white/70 p-4 text-center font-medium text-ink/70">{empty}</p>}
          </div>
          </>
        )}
      </div>
      <p className="mt-4 hidden text-center text-xs text-ink/50 md:block">Tip: use the arrow keys to move between cakes, Enter to open.</p>

      {open && <CakeDetailSheet cake={open} typeLabel={menu.cake_types.find((t) => t.code === open.type)?.label ?? typeLabel} timing={menu.timing} money={money} onClose={() => setOpen(null)} />}
    </div>
  );
}
