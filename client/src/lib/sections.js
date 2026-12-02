// Extra menu sections besides the cake types. Codes are lower-case so they can never
// clash with a cake-type code (those are CAPITALS, see shop-config.js).
export const NEW = 'new';
export const READY = 'ready';

/** Cake has at least one weight ready in the shop now (in-shop weight, still in stock). */
export const readyNow = (cake) => cake.prices.some((p) => p.ready === 'IN_SHOP');

export const newArrivals = (cakes) => cakes.filter((c) => c.is_new);
export const readyToday = (cakes) => cakes.filter(readyNow);
