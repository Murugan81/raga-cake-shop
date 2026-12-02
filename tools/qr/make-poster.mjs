// Printable QR poster for the shop website, from config/shop.config.json (works for any shop).
// Run:  node tools/qr/make-poster.mjs
// Output: marketing/shop-qr-poster.png (A-size poster, 1200x1600) and marketing/shop-qr.png (plain QR, 1000x1000)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadShopConfig } from '../../server/src/shop-config.js';

const require = createRequire(path.resolve('client/package.json'));
const QRCode = require('qrcode');
const { Resvg } = require('@resvg/resvg-js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'marketing');
const cfg = loadShopConfig();
const url = `https://${cfg.shop.domain}`;
const t = cfg.theme;
const p = t.pastels ?? {};
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// QR as SVG path, high error correction so it still scans when printed small or a bit dirty
const qrSvg = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'H', margin: 0, color: { dark: t.brand_dark, light: '#0000' } });
const viewBox = qrSvg.match(/viewBox="([^"]+)"/)[1];
const inner = qrSvg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');

const lines = cfg.shop.welcome_lines ?? [cfg.shop.name];
const font = "font-family=\"'DejaVu Sans', 'Segoe UI', Roboto, Arial, sans-serif\"";
const poster = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1600" viewBox="0 0 1200 1600">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${p.strawberry ?? t.background}"/><stop offset=".5" stop-color="${p.vanilla ?? t.background}"/><stop offset="1" stop-color="${p.pista ?? t.background}"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="1600" fill="url(#bg)"/>
  ${lines.map((l, i) => `<text x="600" y="${190 + i * 120}" text-anchor="middle" ${font} font-size="${i ? 96 : 120}" font-weight="900" fill="${t.brand}">${esc(l)}</text>`).join('\n  ')}
  <text x="600" y="${190 + lines.length * 120 + 10}" text-anchor="middle" ${font} font-size="54" font-weight="700" fill="${t.ink}">Scan to order your cake</text>
  <rect x="250" y="${300 + lines.length * 120}" width="700" height="700" rx="48" fill="#fff" stroke="${t.brand}" stroke-width="10"/>
  <svg x="300" y="${350 + lines.length * 120}" width="600" height="600" viewBox="${viewBox}" shape-rendering="crispEdges">${inner}</svg>
  <text x="600" y="${1080 + lines.length * 120}" text-anchor="middle" ${font} font-size="46" font-weight="700" fill="${t.brand_dark}">${esc(cfg.shop.domain)}</text>
  <text x="600" y="${1150 + lines.length * 120}" text-anchor="middle" ${font} font-size="38" fill="${t.ink}">WhatsApp / Call: ${esc(cfg.shop.phone)}</text>
</svg>`;

const plain = await QRCode.toBuffer(url, { errorCorrectionLevel: 'H', margin: 2, width: 1000, color: { dark: t.brand_dark, light: '#ffffff' } });

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'shop-qr-poster.png'), new Resvg(poster, { font: { loadSystemFonts: true, defaultFontFamily: 'DejaVu Sans', sansSerifFamily: 'DejaVu Sans' } }).render().asPng());
fs.writeFileSync(path.join(OUT, 'shop-qr.png'), plain);
console.log(`QR for ${url} -> marketing/shop-qr-poster.png, marketing/shop-qr.png`);
