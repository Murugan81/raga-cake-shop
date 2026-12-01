// Builds the PWA files from config/shop.config.json: manifest + app icons.
// Icons are drawn from shapes (no fonts needed). If shop.logo points to an image
// in client/public, it is placed on the icon instead of the drawn cake.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Resvg } from '@resvg/resvg-js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');

function logoDataUri(logo) {
  if (!logo) return null;
  const file = path.join(PUBLIC, logo.replace(/^\/+/, ''));
  if (!file.startsWith(PUBLIC) || !fs.existsSync(file)) return null;
  const type = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp' }[path.extname(file).toLowerCase()];
  return type ? `data:${type};base64,${fs.readFileSync(file).toString('base64')}` : null;
}

/** Square icon SVG. `safe` = fraction of the size kept clear at the edges (maskable icons need ~0.1+). */
export function iconSvg(theme, { logo = null, safe = 0.12, rounded = true } = {}) {
  const S = 512;
  const p = S * safe;
  const inner = S - 2 * p;
  const k = inner / 360; // the cake below is drawn in a 360x360 box
  const cake = `
    <g transform="translate(${p} ${p}) scale(${k})" fill="none" stroke="#fff" stroke-width="18" stroke-linecap="round" stroke-linejoin="round">
      <path d="M180 40 c-14 20 -14 34 0 44 c14 -10 14 -24 0 -44z" fill="#fff" stroke="none"/>
      <path d="M180 88 v40"/>
      <rect x="110" y="128" width="140" height="70" rx="14" fill="#ffffff22"/>
      <rect x="60" y="198" width="240" height="96" rx="16" fill="#ffffff22"/>
      <path d="M60 236 c30 22 60 22 90 0 s60 -22 90 0 s45 18 60 6"/>
      <path d="M36 318 h288"/>
    </g>`;
  const body = logo
    ? `<image href="${logo}" x="${p}" y="${p}" width="${inner}" height="${inner}" preserveAspectRatio="xMidYMid meet"/>`
    : cake;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${theme.brand}"/><stop offset="1" stop-color="${theme.brand_dark}"/></linearGradient></defs>
  <rect width="${S}" height="${S}" rx="${rounded ? 112 : 0}" fill="${logo ? '#ffffff' : 'url(#g)'}"/>
  ${body}
</svg>`;
}

const png = (svg, size) => new Resvg(svg, { fitTo: { mode: 'width', value: size } }).render().asPng();

/** { 'manifest.webmanifest': Buffer, 'icons/icon-192.png': Buffer, ... } */
export function makePwaAssets(shopConfig) {
  const { shop, theme, locale } = shopConfig;
  const logo = logoDataUri(shop.logo);
  const any = iconSvg(theme, { logo });
  const maskable = iconSvg(theme, { logo, safe: 0.2, rounded: false }); // full-bleed, logo inside the safe zone
  const manifest = {
    name: shop.name,
    short_name: shop.short_name.length > 12 ? shop.short_name.split(' ').slice(0, 2).join(' ') : shop.short_name,
    description: `Order cakes from ${shop.name}`,
    lang: locale.language,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: theme.background,
    theme_color: theme.brand,
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  return {
    'manifest.webmanifest': Buffer.from(JSON.stringify(manifest, null, 2)),
    'icons/icon-192.png': png(any, 192),
    'icons/icon-512.png': png(any, 512),
    'icons/maskable-512.png': png(maskable, 512),
    'apple-touch-icon.png': png(iconSvg(theme, { logo, safe: 0.12, rounded: false }), 180),
    'favicon.svg': Buffer.from(any),
  };
}

/** Vite plugin: serve the files in dev, emit them in the build, add the <head> tags. */
export function pwaPlugin(shopConfig) {
  let assets;
  const get = () => (assets ??= makePwaAssets(shopConfig));
  const TYPES = { '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
  return {
    name: 'shop-pwa',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const key = req.url?.split('?')[0].replace(/^\//, '');
        const file = key && get()[key];
        if (!file) return next();
        res.setHeader('Content-Type', TYPES[path.extname(key)]);
        res.end(file);
      });
    },
    generateBundle() {
      for (const [fileName, source] of Object.entries(get())) this.emitFile({ type: 'asset', fileName, source });
    },
    transformIndexHtml() {
      const t = shopConfig.shop.short_name;
      return [
        { tag: 'link', attrs: { rel: 'manifest', href: '/manifest.webmanifest' }, injectTo: 'head' },
        { tag: 'link', attrs: { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' }, injectTo: 'head' },
        { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'mobile-web-app-capable', content: 'yes' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-capable', content: 'yes' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-status-bar-style', content: 'default' }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: t }, injectTo: 'head' },
      ];
    },
  };
}
