// Business settings editor. A change is checked with the same validator as
// config/shop.config.json, so the shop can never be left with broken rules.
import { shop } from '../config.js';
import { DEFAULT_SETTINGS, getSettings, setSetting } from '../settings.js';
import { validateShopConfig } from '../shop-config.js';
import { OrderError } from '../orders/common.js';

export function adminSettings(db) {
  return { settings: getSettings(db), defaults: DEFAULT_SETTINGS };
}

/** Change some settings: { key: newValue, ... }. All-or-nothing. */
export function updateSettings(db, changes = {}) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes) || !Object.keys(changes).length) {
    throw new OrderError('Nothing to change');
  }
  const unknown = Object.keys(changes).filter((k) => !(k in DEFAULT_SETTINGS));
  if (unknown.length) throw new OrderError(`Unknown settings: ${unknown.join(', ')}`);
  const current = getSettings(db);
  const next = { ...current, ...changes };
  // Cake types can be edited (labels, weights) but not added or removed here: the menu depends on them.
  const codes = (o) => Object.keys(o ?? {}).sort().join(',');
  if ('cake_types' in changes && codes(changes.cake_types) !== codes(current.cake_types)) {
    throw new OrderError('Cake types cannot be added or removed here', { cake_types: `Keep: ${Object.keys(current.cake_types).join(', ')}` });
  }
  try {
    validateShopConfig({ ...shop, settings: next });
  } catch (err) {
    const problems = err.message.split('\n').slice(1).map((l) => l.replace(/^\s*-\s*/, '')).filter((l) => l.startsWith('settings.'));
    throw new OrderError('Some settings are not valid', Object.fromEntries(problems.map((p) => {
      const [path, ...msg] = p.split(':');
      return [path.replace(/^settings\./, ''), msg.join(':').trim()];
    })));
  }
  db.transaction(() => {
    for (const [k, v] of Object.entries(changes)) setSetting(db, k, v);
  })();
  return adminSettings(db);
}
