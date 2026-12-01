import { config, shop } from './config.js';
import { db } from './db/index.js';
import { createApp } from './app.js';
import { createExcelSync } from './excel.js';
import { loadAuthConfig } from './auth.js';

// Admin login must be configured in production; in development the app runs without it.
const auth = loadAuthConfig();
if (!auth.enabled) {
  const msg = `Admin login disabled:\n  - ${auth.problems.join('\n  - ')}`;
  if (config.env === 'production') {
    console.error(msg);
    process.exit(1);
  }
  console.warn(msg);
}

// Rebuild the Excel file at start-up so it always matches the DB
// (also recreates it if it was deleted or a previous write failed).
const excel = createExcelSync(db);
excel.schedule();

createApp(db, { excel, auth }).listen(config.port, () => {
  console.log(`${shop.shop.name} server on http://localhost:${config.port} (${config.env})`);
});
