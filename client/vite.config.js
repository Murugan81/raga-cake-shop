import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { loadShopConfig } from '../server/src/shop-config.js';
import { pwaPlugin } from './pwa.js';

// Shop name + theme colours come from config/shop.config.json (restart `vite` after editing it).
const shop = loadShopConfig();
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function shopConfig() {
  const t = shop.theme;
  return {
    name: 'shop-config',
    transformIndexHtml(html) {
      return {
        html: html.replaceAll('%SHOP_NAME%', esc(shop.shop.name)).replaceAll('%SHOP_LANG%', esc(shop.locale.language)),
        tags: [
          { tag: 'meta', attrs: { name: 'theme-color', content: t.brand }, injectTo: 'head' },
          {
            // Values are validated (hex colours, safe font list) by shop-config.js
            tag: 'style',
            children: `:root{--shop-brand:${t.brand};--shop-brand-dark:${t.brand_dark};--shop-background:${t.background};--shop-ink:${t.ink};--shop-whatsapp:${t.whatsapp};--shop-font-sans:${t.font_sans}${Object.entries(t.pastels ?? {}).map(([k, v]) => `;--shop-${k}:${v}`).join('')}}`,
            injectTo: 'head-prepend',
          },
        ],
      };
    },
  };
}

export default defineConfig({
  plugins: [shopConfig(), pwaPlugin(shop), react(), tailwindcss()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./test/setup.js'],
  },
  server: {
    host: true,
    port: 5173,
    // In dev, forward API calls to the Express server
    proxy: { '/api': 'http://localhost:3000' },
  },
});
