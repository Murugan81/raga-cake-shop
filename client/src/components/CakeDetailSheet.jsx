import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { CakeImage } from './CakeImage.jsx';
import { ReadyBadge } from './ReadyBadge.jsx';
import { Cake3DViewer } from './Cake3DViewer.jsx';
import { Icon } from './Icon.jsx';
import { weightLabel } from '../lib/format.js';

/** Bottom sheet with a cake's details. Esc or the ✕ closes it; focus returns to the card. */
export function CakeDetailSheet({ cake, typeLabel, timing, money, onClose }) {
  const closeBtn = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    closeBtn.current?.focus();
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      before?.focus?.();
    };
  }, [onClose]);

  return (
    <div className="sheet-backdrop fixed inset-0 z-40 flex items-end justify-center bg-ink/40" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="cake-sheet-title" onClick={(e) => e.stopPropagation()}
        className="sheet-cinema max-h-[90dvh] w-full max-w-[480px] overflow-y-auto rounded-t-3xl bg-surface pb-[env(safe-area-inset-bottom)]">
        <div className="relative">
          <div className="overflow-hidden rounded-t-3xl"><CakeImage src={cake.photo} name={cake.name} className="sheet-kenburns max-h-72" /></div>
          <button ref={closeBtn} type="button" onClick={onClose} aria-label="Close"
            className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-full bg-white/90 shadow">
            <Icon name="close" />
          </button>
        </div>
        <Cake3DViewer cake={cake} />
        <div className="space-y-3 p-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-brand">{typeLabel}</p>
            <h2 id="cake-sheet-title" className="text-2xl font-bold">{cake.name}</h2>
            {cake.eggless && <span className="rounded-full bg-green-100 px-2 text-xs font-semibold text-green-800">Eggless</span>}
          </div>
          {cake.description && <p>{cake.description}</p>}
          {cake.included && (
            <div>
              <h3 className="font-semibold">What's included</h3>
              <p className="text-ink/80">{cake.included}</p>
            </div>
          )}
          <table className="w-full text-left">
            <caption className="sr-only">Prices</caption>
            <tbody>
              {cake.prices.map((p) => (
                <tr key={p.weight_kg} className="border-t border-ink/10">
                  <th scope="row" className="py-2 font-medium">{weightLabel(p.weight_kg)}</th>
                  <td className="py-2"><ReadyBadge price={p} timing={timing} /></td>
                  <td className="py-2 text-right font-semibold">{money(p.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {cake.photo_is_stock && cake.photo && <p className="text-xs text-ink/50">Photo is for illustration.</p>}
          <Link to={`/order?cake=${cake.id}`} className="block rounded-full bg-brand py-3 text-center text-lg font-semibold text-white">
            Book this cake
          </Link>
        </div>
      </div>
    </div>
  );
}
