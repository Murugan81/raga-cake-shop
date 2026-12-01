import { durationText } from '../lib/format.js';

/** Availability badge for one weight (CLAUDE.md section 3C / 4). */
export function ReadyBadge({ price, timing }) {
  if (price.ready === 'IN_SHOP') {
    const few = price.in_shop_stock !== undefined;
    return (
      <span className="rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-semibold text-green-800">
        {few ? `Only ${price.in_shop_stock} in shop` : 'In shop'} · ~{durationText(timing.in_shop_ready_minutes)}
      </span>
    );
  }
  return (
    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
      Needs {durationText(timing.long_prep_hours * 60)}
    </span>
  );
}
