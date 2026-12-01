import path from 'node:path';

// All runtime settings come from environment variables (see .env.example).
// Prices, charges and time rules will live in the DB "settings" table (editable in admin).
export const config = {
  port: Number(process.env.PORT) || 3000,
  env: process.env.NODE_ENV || 'development',
  dataDir: path.resolve(process.env.DATA_DIR || './data'),
  shopWhatsapp: process.env.SHOP_WHATSAPP || '919566612707',
  cancelWindowHours: Number(process.env.CANCEL_WINDOW_HOURS) || 3,
};
