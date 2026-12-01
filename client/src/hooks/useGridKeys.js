import { useEffect } from 'react';

// Keyboard arrows for a grid/list of items marked with data-nav-item (PC use):
// ← → previous/next, ↑ ↓ the item above/below (by screen position), Home/End first/last.
// Enter/Space open the item (they are <button>s). Never steals keys while typing in a field.
const TYPING = 'input, textarea, select, [contenteditable="true"]';
const INTERACTIVE = 'a[href], button, input, select, textarea, summary, [contenteditable="true"], [tabindex]:not([tabindex="-1"])';

function itemBelowOrAbove(items, current, dir) {
  const r = current.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  let best = null;
  let bestScore = Infinity;
  for (const el of items) {
    if (el === current) continue;
    const e = el.getBoundingClientRect();
    const dy = dir > 0 ? e.top - r.top : r.top - e.top;
    if (dy <= 1) continue; // must be on a lower / higher row
    const score = dy * 1000 + Math.abs(e.left + e.width / 2 - cx);
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  return best;
}

export function moveFocus(container, key, active = document.activeElement) {
  const items = [...container.querySelectorAll('[data-nav-item]')].filter((el) => !el.disabled);
  if (!items.length) return null;
  const i = items.indexOf(active);
  let next = null;
  if (i === -1) next = items[0]; // nothing focused yet: start at the first item
  else if (key === 'ArrowRight') next = items[i + 1];
  else if (key === 'ArrowLeft') next = items[i - 1];
  else if (key === 'Home') next = items[0];
  else if (key === 'End') next = items.at(-1);
  else if (key === 'ArrowDown' || key === 'ArrowUp') {
    next = itemBelowOrAbove(items, active, key === 'ArrowDown' ? 1 : -1);
    // no layout info (or single column): fall back to next/previous
    if (!next && items.every((el) => el.getBoundingClientRect().top === 0)) next = items[i + (key === 'ArrowDown' ? 1 : -1)];
  }
  if (next) {
    next.focus();
    next.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
  }
  return next ?? null;
}

const KEYS = ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'];

/** Attach arrow-key navigation to `ref` (also works when focus is on the page itself). */
export function useGridKeys(ref, { enabled = true } = {}) {
  useEffect(() => {
    if (!enabled) return undefined;
    const onKey = (e) => {
      const box = ref.current;
      if (!box || !KEYS.includes(e.key) || e.altKey || e.ctrlKey || e.metaKey) return;
      const active = document.activeElement;
      if (active?.closest(TYPING) || active?.closest('[role="dialog"]') || active?.closest('[role="tablist"]')) return;
      const inside = box.contains(active);
      // focus on the page itself or on non-interactive content (e.g. a step heading focused for screen readers)
      const onPage = !active || active === document.body || !active.matches(INTERACTIVE);
      if (!inside && !onPage) return;
      if (moveFocus(box, e.key, inside ? active : null)) e.preventDefault();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [ref, enabled]);
}
