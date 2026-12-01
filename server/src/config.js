import path from 'node:path';
import { loadShopConfig } from './shop-config.js';

/** The shop's details and default rules, from config/shop.config.json (validated at start-up). */
export const shop = loadShopConfig();

/** Runtime settings from environment variables (see .env.example). */
export const config = {
  port: Number(process.env.PORT) || 3000,
  env: process.env.NODE_ENV || 'development',
  dataDir: path.resolve(process.env.DATA_DIR || './data'),
  // Public address of the site, used in receipt links sent on WhatsApp.
  // Defaults to https://<shop.domain>; set PUBLIC_BASE_URL to override (e.g. local testing).
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || `https://${shop.shop.domain}`).replace(/\/+$/, ''),
};
