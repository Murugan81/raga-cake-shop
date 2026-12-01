import { config, shop } from './config.js';
import { db } from './db/index.js';
import { createApp } from './app.js';
import { createExcelSync } from './excel.js';

// Rebuild the Excel file at start-up so it always matches the DB
// (also recreates it if it was deleted or a previous write failed).
const excel = createExcelSync(db);
excel.schedule();

createApp(db, { excel }).listen(config.port, () => {
  console.log(`${shop.shop.name} server on http://localhost:${config.port} (${config.env})`);
});
