// Generates original cake illustrations (SVG) for the starting menu.
// Own work: no third-party images, no licence needed. Real shop photos can replace
// them later (admin Media tab). Run:  node tools/cake-art/generate.mjs
// Output: client/public/media/cakes/<slug>.svg (square 800x800) and custom-hero.svg (16:9).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/public/media/cakes');

// ---------- helpers ----------
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
const f = (n) => Math.round(n * 10) / 10;

// A cylinder-shaped cake: centre x, top y, radius x, ellipse ry, height
function cylinder(id, { cx, top, rx, ry, h }, look) {
  const left = cx - rx;
  const right = cx + rx;
  const bottom = top + h;
  const body = `M${left},${top} L${left},${bottom} A${rx},${ry} 0 0 0 ${right},${bottom} L${right},${top} Z`;
  const bands = (look.bands ?? []).map(([from, to, color]) => {
    const y0 = top + h * from;
    const y1 = top + h * to;
    return `<path d="M${left},${f(y0)} A${rx},${ry} 0 0 0 ${right},${f(y0)} L${right},${f(y1)} A${rx},${ry} 0 0 1 ${left},${f(y1)} Z" fill="${color}"/>`;
  }).join('');
  return {
    defs: `
      <clipPath id="${id}-clip"><path d="${body}"/></clipPath>
      <linearGradient id="${id}-shade" x1="0" x2="1">
        <stop offset="0" stop-color="#000" stop-opacity=".28"/><stop offset=".22" stop-color="#000" stop-opacity=".04"/>
        <stop offset=".6" stop-color="#fff" stop-opacity=".10"/><stop offset=".85" stop-color="#000" stop-opacity=".08"/>
        <stop offset="1" stop-color="#000" stop-opacity=".32"/>
      </linearGradient>
      <radialGradient id="${id}-top" cx=".45" cy=".4" r=".7">
        <stop offset="0" stop-color="${look.topLight ?? look.top}"/><stop offset="1" stop-color="${look.top}"/>
      </radialGradient>`,
    svg: `
      <path d="${body}" fill="${look.body}"/>
      <g clip-path="url(#${id}-clip)">${bands}<rect x="${left}" y="${top - ry}" width="${rx * 2}" height="${h + ry * 2}" fill="url(#${id}-shade)"/></g>
      <ellipse cx="${cx}" cy="${top}" rx="${rx}" ry="${ry}" fill="url(#${id}-top)"/>`,
    geo: { cx, top, rx, ry, h, bottom },
  };
}

// Drips hanging from the front rim
function drips(g, color, r, count = 14) {
  let out = `<path d="M${g.cx - g.rx},${g.top} A${g.rx},${g.ry} 0 0 0 ${g.cx + g.rx},${g.top} L${g.cx + g.rx},${g.top + 16} A${g.rx},${g.ry} 0 0 1 ${g.cx - g.rx},${g.top + 16} Z" fill="${color}"/>`;
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const ang = Math.PI * (1 - t);
    const x = g.cx + g.rx * Math.cos(ang);
    const y = g.top + g.ry * Math.sin(ang);
    const k = g.rx / 235;
    const len = (25 + r() * 70 * Math.sin(ang)) * k;
    const w = (18 + r() * 10) * k;
    out += `<rect x="${f(x - w / 2)}" y="${f(y)}" width="${f(w)}" height="${f(len)}" rx="${f(w / 2)}" fill="${color}"/>`;
  }
  return out;
}

// Point on the top surface: radius 0..1, angle
const onTop = (g, rad, ang) => [g.cx + g.rx * rad * Math.cos(ang), g.top + g.ry * rad * Math.sin(ang)];

const TOPPING = {
  rosette: (x, y, s, c = '#fff8ee') => `<g transform="translate(${f(x)} ${f(y)}) scale(${s} ${s * 0.8})"><circle r="24" fill="${c}"/><circle r="24" fill="none" stroke="#000" stroke-opacity=".08" stroke-width="3"/><path d="M-12,-4 q12,-14 24,0 q-12,10 -24,0z" fill="#000" opacity=".07"/><circle cx="-6" cy="-8" r="6" fill="#fff" opacity=".7"/></g>`,
  cherry: (x, y, s) => `<g transform="translate(${f(x)} ${f(y)}) scale(${s})"><path d="M2,-14 q10,-26 26,-30" stroke="#5a3a1a" stroke-width="3" fill="none"/><circle r="16" fill="#b3122e"/><circle r="16" fill="url(#gloss)"/><circle cx="-5" cy="-6" r="4" fill="#fff" opacity=".8"/></g>`,
  shaving: (x, y, s, c = '#3b2116', r) => `<rect x="${f(x)}" y="${f(y)}" width="${f(14 * s)}" height="${f(5 * s)}" rx="2" fill="${c}" transform="rotate(${Math.round(r() * 180)} ${f(x)} ${f(y)})"/>`,
  crumb: (x, y, s, c) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(4 * s)}" fill="${c}"/>`,
  pineapple: (x, y, s) => `<g transform="translate(${f(x)} ${f(y)}) scale(${s})"><path d="M-16,8 L0,-14 L16,8 Z" fill="#f6c33a" stroke="#d99a14" stroke-width="2"/><path d="M-8,0 l8,6 l8,-6" stroke="#d99a14" stroke-width="2" fill="none"/></g>`,
  strawberry: (x, y, s) => `<g transform="translate(${f(x)} ${f(y)}) scale(${s})"><path d="M0,22 C-22,6 -20,-14 0,-12 C20,-14 22,6 0,22Z" fill="#e0283f"/><path d="M-10,-12 l10,-8 l10,8 l-10,-3z" fill="#3c9a3c"/><g fill="#ffe08a"><circle cx="-6" cy="0" r="1.6"/><circle cx="6" cy="2" r="1.6"/><circle cx="0" cy="9" r="1.6"/><circle cx="-2" cy="-5" r="1.6"/></g><path d="M-8,-6 q4,-4 8,-2" stroke="#fff" stroke-opacity=".6" stroke-width="2" fill="none"/></g>`,
  cashew: (x, y, s, _c, r) => `<path transform="translate(${f(x)} ${f(y)}) rotate(${Math.round(r() * 360)}) scale(${s})" d="M-14,0 C-14,-14 10,-16 14,-4 C10,-8 -2,-6 -4,4 C-6,12 -14,10 -14,0Z" fill="#e8c88f" stroke="#b98d4c" stroke-width="2"/>`,
  almond: (x, y, s, _c, r) => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(13 * s)}" ry="${f(6 * s)}" fill="#f1dcb5" stroke="#c49a62" stroke-width="1.5" transform="rotate(${Math.round(r() * 180)} ${f(x)} ${f(y)})"/>`,
  fruit: (x, y, s, c) => `<rect x="${f(x)}" y="${f(y)}" width="${f(9 * s)}" height="${f(9 * s)}" rx="2" fill="${c}"/>`,
  sprinkle: (x, y, s, c, r) => `<rect x="${f(x)}" y="${f(y)}" width="${f(10 * s)}" height="${f(3.5 * s)}" rx="1.7" fill="${c}" transform="rotate(${Math.round(r() * 180)} ${f(x)} ${f(y)})"/>`,
  gold: (x, y, s) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(2.6 * s)}" fill="#e7c25b"/>`,
  rose: (x, y, s, c = '#d81b60') => `<g transform="translate(${f(x)} ${f(y)}) scale(${s} ${s * 0.8})"><path d="M-30,6 q-10,-18 8,-16 q-2,12 -8,16z M30,6 q10,-18 -8,-16 q2,12 8,16z" fill="#4c9a3e"/><circle r="24" fill="${c}"/><circle r="24" fill="#000" opacity=".12"/><circle cx="-2" cy="-2" r="19" fill="${c}"/><path d="M-12,-2 a12,12 0 1 1 12,12 a8,8 0 1 1 -8,-8 a4,4 0 1 1 4,4" fill="none" stroke="#000" stroke-opacity=".22" stroke-width="2.4" stroke-linecap="round"/><circle cx="-8" cy="-10" r="5" fill="#fff" opacity=".35"/></g>`,
  petal: (x, y, s, c = '#ec407a', r) => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(8 * s)}" ry="${f(4.5 * s)}" fill="${c}" opacity=".9" transform="rotate(${Math.round(r() * 180)} ${f(x)} ${f(y)})"/>`,
  honeycomb: (x, y, s) => `<g transform="translate(${f(x)} ${f(y)}) scale(${s} ${s * 0.75})">${[[0, 0], [26, 0], [13, 22], [-13, 22], [-26, 0], [-13, -22], [13, -22]].map(([hx, hy]) => `<path transform="translate(${hx} ${hy})" d="M-13,0 L-6.5,-11 L6.5,-11 L13,0 L6.5,11 L-6.5,11Z" fill="#f5b82e" stroke="#c8841a" stroke-width="2.5"/><path transform="translate(${hx} ${hy})" d="M-6,-4 L-2,-8 L4,-7" stroke="#fff" stroke-opacity=".55" stroke-width="2" fill="none"/>`).join('')}</g>`,
  pista: (x, y, s, _c, r) => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(8 * s)}" ry="${f(3 * s)}" fill="#8bbf4a" stroke="#5f8f2a" stroke-width="1" transform="rotate(${Math.round(r() * 180)} ${f(x)} ${f(y)})"/>`,
  saffron: (x, y, s, _c, r) => `<path d="M${f(x)},${f(y)} q${f(6 * s)},${f(-5 * s)} ${f(14 * s)},${f(-2 * s)}" stroke="#d84315" stroke-width="${f(1.8 * s)}" fill="none" stroke-linecap="round" transform="rotate(${Math.round(r() * 180)} ${f(x)} ${f(y)})"/>`,
};

// Scatter toppings over the top surface; sorted back-to-front for depth
function scatter(g, r, kind, n, { rad = [0, 0.85], scale = 1, colors = [undefined] } = {}) {
  const items = [];
  for (let i = 0; i < n; i++) {
    const rr = rad[0] + (rad[1] - rad[0]) * Math.sqrt(r());
    const [x, y] = onTop(g, rr, r() * Math.PI * 2);
    items.push([y, TOPPING[kind](x, y, scale * (g.rx / 235) * (0.85 + r() * 0.3), colors[i % colors.length], r)]);
  }
  return items;
}
function ring(g, kind, n, rad = 0.82, scale = 1, color) {
  const items = [];
  for (let i = 0; i < n; i++) {
    const [x, y] = onTop(g, rad, (i / n) * Math.PI * 2);
    items.push([y, TOPPING[kind](x, y, scale * (g.rx / 235), color)]);
  }
  return items;
}
const drawSorted = (items) => items.sort((a, b) => a[0] - b[0]).map((x) => x[1]).join('');

function drizzle(g, color, r, lines = 5) {
  let out = '';
  for (let i = 0; i < lines; i++) {
    const y = g.top - g.ry * 0.6 + (i + 0.5) * (g.ry * 1.2 / lines);
    const span = g.rx * Math.sqrt(Math.max(0, 1 - ((y - g.top) / g.ry) ** 2)) * 0.85;
    let d = `M${f(g.cx - span)},${f(y)}`;
    const steps = 8;
    for (let k = 1; k <= steps; k++) d += ` Q${f(g.cx - span + (k - 0.5) * (2 * span / steps))},${f(y + (k % 2 ? -10 : 10) * (0.6 + r() * 0.6))} ${f(g.cx - span + k * (2 * span / steps))},${f(y)}`;
    out += `<path d="${d}" stroke="${color}" stroke-width="5" fill="none" stroke-linecap="round" opacity=".9"/>`;
  }
  return out;
}

function frame(w, h, bg, inner) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">
  <defs>
    <radialGradient id="bg" cx=".5" cy=".38" r=".75"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></radialGradient>
    <radialGradient id="gloss" cx=".35" cy=".3" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/></radialGradient>
    <radialGradient id="plate" cx=".5" cy=".4" r=".6"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e9e4de"/></radialGradient>
    ${inner.defs}
  </defs>
  <rect width="${w}" height="${h}" fill="url(#bg)"/>
  ${inner.svg}
</svg>
`;
}

function plate(cx, y, rx) {
  return `<ellipse cx="${cx}" cy="${y + 26}" rx="${rx + 10}" ry="${rx * 0.2}" fill="#000" opacity=".10"/>
  <ellipse cx="${cx}" cy="${y}" rx="${rx}" ry="${rx * 0.2}" fill="url(#plate)" stroke="#d9d2ca" stroke-width="2"/>
  <ellipse cx="${cx}" cy="${y - 4}" rx="${rx * 0.8}" ry="${rx * 0.15}" fill="none" stroke="#fff" stroke-width="3" opacity=".8"/>`;
}

// ---------- the menu ----------
const SPONGE_CHOC = '#4a2a1e';
const CREAM = '#fff6ea';
const CAKES = {
  'black-forest': { bg: ['#fbefe9', '#ecd3c8'], body: SPONGE_CHOC, top: '#fff4ea', bands: [[0.28, 0.36, CREAM], [0.6, 0.68, CREAM]],
    deco: (g, r) => [...scatter(g, r, 'shaving', 70, { rad: [0, 0.6], colors: ['#2a160f', '#3d2216'] }), ...ring(g, 'rosette', 10, 0.8, 0.9), ...ring(g, 'cherry', 5, 0.8, 1.1).map(([y, s], i) => [y + 1, s])] },
  'white-forest': { bg: ['#fdf7f2', '#efe2d6'], body: '#f4e3c8', top: '#fffaf3', bands: [[0.28, 0.36, '#fffdf8'], [0.6, 0.68, '#fffdf8']],
    deco: (g, r) => [...scatter(g, r, 'shaving', 70, { rad: [0, 0.6], colors: ['#fffdf6', '#f3e6cf'] }), ...ring(g, 'rosette', 10, 0.8, 0.9), ...ring(g, 'cherry', 5, 0.8, 1.1)] },
  butterscotch: { bg: ['#fdf3e3', '#f1d9b0'], body: '#e9c27a', top: '#f3d08e', topLight: '#fae2ae', bands: [[0.3, 0.37, '#fbe9c6'], [0.62, 0.69, '#fbe9c6']],
    drips: '#c98a2c', deco: (g, r) => [...scatter(g, r, 'crumb', 90, { rad: [0, 0.8], colors: ['#b97a24', '#d9a34f', '#8f5a17'] }), ...ring(g, 'rosette', 8, 0.82, 0.85, '#fbe3b6')],
    extra: (g, r) => drizzle(g, '#b87420', r, 4) },
  pineapple: { bg: ['#fffbea', '#f6e8b5'], body: '#fff3d1', top: '#fffaf0', bands: [[0.3, 0.37, '#f8d96b'], [0.62, 0.69, '#f8d96b']],
    deco: (g, r) => [...scatter(g, r, 'pineapple', 14, { rad: [0, 0.55] }), ...ring(g, 'rosette', 10, 0.82, 0.85), ...ring(g, 'cherry', 4, 0.5, 0.9)] },
  'chocolate-truffle': { bg: ['#f6ebe4', '#dcc4b6'], body: '#3a1f15', top: '#2e170f', topLight: '#55301f', bands: [[0.3, 0.36, '#5b3424'], [0.62, 0.68, '#5b3424']],
    drips: '#2a140c', deco: (g, r) => [...scatter(g, r, 'shaving', 45, { rad: [0, 0.75], colors: ['#6b4030', '#1d0d07'], scale: 1.4 }), ...scatter(g, r, 'gold', 40, { rad: [0, 0.8] })] },
  strawberry: { bg: ['#fff0f3', '#f7cfd8'], body: '#fbd3dc', top: '#f9b6c6', topLight: '#fdd3de', bands: [[0.3, 0.37, '#fff3f6'], [0.62, 0.69, '#fff3f6']],
    drips: '#e8687f', deco: (g, r) => [...scatter(g, r, 'strawberry', 9, { rad: [0, 0.65], scale: 1.1 }), ...ring(g, 'rosette', 10, 0.84, 0.8, '#fff3f6')] },
  vanilla: { bg: ['#fffaf2', '#f2e6d3'], body: '#fbf0dc', top: '#fffaf1', bands: [[0.3, 0.37, '#fff'], [0.62, 0.69, '#fff']],
    deco: (g, r) => [...ring(g, 'rosette', 12, 0.82, 0.85), ...ring(g, 'rosette', 6, 0.4, 0.8), ...scatter(g, r, 'sprinkle', 40, { rad: [0, 0.7], colors: ['#f6a5c0', '#a8d8f0', '#ffe28a', '#b9e4b0'] })] },
  'red-velvet': { bg: ['#fdeff0', '#f0cccf'], body: '#a3142a', top: '#fff7f2', bands: [[0.26, 0.34, '#fff7f2'], [0.58, 0.66, '#fff7f2']],
    deco: (g, r) => [...scatter(g, r, 'crumb', 90, { rad: [0.2, 0.75], colors: ['#a3142a', '#7e0d1f', '#c42a40'], scale: 1.2 }), ...ring(g, 'rosette', 10, 0.84, 0.85, '#fff7f2')] },
  'cashew-nut': { bg: ['#fcf5ea', '#eedcc0'], body: '#d9b27a', top: '#f6e5c7', bands: [[0.3, 0.37, '#f7e9d0'], [0.62, 0.69, '#f7e9d0']],
    deco: (g, r) => [...scatter(g, r, 'cashew', 26, { rad: [0, 0.85], scale: 1.2 })] },
  'badam-almond': { bg: ['#fcf6ec', '#efdfc5'], body: '#e3c595', top: '#f9ecd6', bands: [[0.3, 0.37, '#fbf1e0'], [0.62, 0.69, '#fbf1e0']],
    deco: (g, r) => [...scatter(g, r, 'almond', 60, { rad: [0, 0.88], scale: 1.1 })] },
  'wine-cake': { bg: ['#f8eef0', '#dfc6cc'], body: '#4b1d22', top: '#5c2830', topLight: '#7a3a43', bands: [],
    deco: (g, r) => [...scatter(g, r, 'fruit', 70, { rad: [0, 0.85], colors: ['#7d1f2b', '#c0392b', '#d98e2c', '#5f8a2e', '#3b1012'], scale: 1.2 }), ...scatter(g, r, 'almond', 10, { rad: [0, 0.6] })],
    extra: (g, r) => drizzle(g, '#fff6ef', r, 3) },
  'fruit-nut': { bg: ['#fdf5ea', '#eedac0'], body: '#c99a5f', top: '#f3dfbf', bands: [[0.3, 0.37, '#f6e6cc'], [0.62, 0.69, '#f6e6cc']],
    deco: (g, r) => [...scatter(g, r, 'fruit', 50, { rad: [0, 0.85], colors: ['#e74c3c', '#27ae60', '#f39c12', '#8e44ad'] }), ...scatter(g, r, 'cashew', 10, { rad: [0, 0.8] }), ...scatter(g, r, 'almond', 10, { rad: [0, 0.8] })] },
  // new arrivals (added after the first menu; appended so the older pictures stay the same)
  'rose-cake': { bg: ['#fff0f4', '#f6c9d6'], body: '#f7c4d2', top: '#fde3ea', topLight: '#fff2f6', bands: [[0.3, 0.37, '#fff4f7'], [0.62, 0.69, '#fff4f7']],
    drips: '#e7799c', deco: (g, r) => [...scatter(g, r, 'petal', 26, { rad: [0.25, 0.7], colors: ['#f06292', '#ec407a', '#f8bbd0'] }), ...ring(g, 'rose', 7, 0.8, 0.9, '#d81b60'), [g.top, TOPPING.rose(g.cx, g.top, 1.5, '#c2185b')]] },
  'honey-cake': { bg: ['#fff7e4', '#f3d79c'], body: '#d1913a', top: '#e9a83c', topLight: '#f7d27e',
    bands: [[0.16, 0.2, '#fff2d8'], [0.36, 0.4, '#fff2d8'], [0.56, 0.6, '#fff2d8'], [0.76, 0.8, '#fff2d8']],
    drips: '#c7821c', deco: (g, r) => [...ring(g, 'rosette', 9, 0.84, 0.8, '#fff2d8'), ...scatter(g, r, 'honeycomb', 3, { rad: [0, 0.4], scale: 1.3 }), ...scatter(g, r, 'almond', 10, { rad: [0.45, 0.7] })],
    extra: (g, r) => drizzle(g, '#f6b42c', r, 4) },
  'badam-nuts-mix': { bg: ['#fcf5ea', '#ead6b6'], body: '#c99c62', top: '#f5e4c6', bands: [[0.3, 0.37, '#f8ead2'], [0.62, 0.69, '#f8ead2']],
    deco: (g, r) => [...scatter(g, r, 'almond', 24, { rad: [0, 0.88], scale: 1.1 }), ...scatter(g, r, 'cashew', 16, { rad: [0, 0.85], scale: 1.1 }), ...scatter(g, r, 'pista', 40, { rad: [0, 0.88] })],
    extra: (g, r) => drizzle(g, '#8a5a2b', r, 3) },
  'halwa-cake': { bg: ['#fff4e2', '#f5cf98'], body: '#ee9a3e', top: '#f39a35', topLight: '#ffc777', bands: [[0.3, 0.37, '#ffe2b3'], [0.62, 0.69, '#ffe2b3']],
    deco: (g, r) => [...scatter(g, r, 'cashew', 12, { rad: [0, 0.8], scale: 1.1 }), ...scatter(g, r, 'pista', 40, { rad: [0, 0.85] }), ...scatter(g, r, 'saffron', 30, { rad: [0, 0.8] }), ...scatter(g, r, 'gold', 30, { rad: [0, 0.85] })],
    extra: (g, r) => drizzle(g, '#ffe9a8', r, 3) },
};

function squareCake(slug, c, seed) {
  const r = rng(seed);
  const cyl = cylinder(slug, { cx: 400, top: 290, rx: 310, ry: 95, h: 300 }, c);
  const g = cyl.geo;
  const svg = `${plate(400, g.bottom + 38, 385)}${cyl.svg}${c.drips ? drips(g, c.drips, r) : ''}${c.extra ? c.extra(g, r) : ''}${drawSorted(c.deco(g, r))}`;
  return frame(800, 800, c.bg, { defs: cyl.defs, svg });
}

// 16:9 "grand" hero for Customize Cake: three tiers in three flavours
function customHero() {
  const r = rng(99);
  const tiers = [
    { id: 't1', geo: { cx: 800, top: 560, rx: 330, ry: 80, h: 200 }, look: { body: SPONGE_CHOC, top: '#fff4ea', bands: [[0.3, 0.38, CREAM], [0.62, 0.7, CREAM]] } },
    { id: 't2', geo: { cx: 800, top: 380, rx: 245, ry: 62, h: 180 }, look: { body: '#a3142a', top: '#fff7f2', bands: [[0.3, 0.38, '#fff7f2'], [0.62, 0.7, '#fff7f2']] } },
    { id: 't3', geo: { cx: 800, top: 230, rx: 165, ry: 44, h: 150 }, look: { body: '#fbf0dc', top: '#fffaf1', bands: [[0.3, 0.38, '#fff'], [0.62, 0.7, '#fff']] } },
  ];
  let defs = '';
  let svg = plate(800, 790, 430);
  for (const [i, t] of tiers.entries()) {
    const c = cylinder(t.id, t.geo, t.look);
    defs += c.defs;
    svg += c.svg;
    const g = c.geo;
    if (i === 0) svg += drawSorted([...ring(g, 'rosette', 14, 0.88, 0.9), ...ring(g, 'cherry', 7, 0.88, 1).map(([y, s]) => [y + 0.5, s])]);
    if (i === 1) svg += drips(g, '#fff7f2', r, 12) + drawSorted([...ring(g, 'strawberry', 8, 0.86, 1)]);
    if (i === 2) svg += drawSorted([...scatter(g, r, 'sprinkle', 30, { rad: [0, 0.8], colors: ['#f6a5c0', '#a8d8f0', '#ffe28a'] }), ...ring(g, 'rosette', 8, 0.8, 0.8)]);
  }
  // topper
  svg += `<g transform="translate(800 150)"><path d="M0,-46 L13,-14 L48,-14 L20,7 L30,40 L0,21 L-30,40 L-20,7 L-48,-14 L-13,-14Z" fill="#e7c25b" stroke="#b8902d" stroke-width="3"/><rect x="-3" y="38" width="6" height="40" fill="#b8902d"/></g>`;
  // sparkles in the background only (left and right of the cake)
  for (let i = 0; i < 70; i++) {
    const side = i % 2 ? 1 : -1;
    const x = 800 + side * (470 + r() * 300);
    const y = 60 + r() * 760;
    svg += TOPPING.gold(x, y, 1.6 + r() * 1.4);
  }
  return frame(1600, 900, ['#fff3f5', '#f1d2d9'], { defs, svg });
}

fs.mkdirSync(OUT, { recursive: true });
let seed = 1;
for (const [slug, c] of Object.entries(CAKES)) fs.writeFileSync(path.join(OUT, `${slug}.svg`), squareCake(slug, c, seed++ * 7919));
fs.writeFileSync(path.join(OUT, 'custom-hero.svg'), customHero());
console.log(`Wrote ${Object.keys(CAKES).length + 1} illustrations to ${path.relative(process.cwd(), OUT)}`);
