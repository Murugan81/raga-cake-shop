#!/usr/bin/env node
// Run:  npm run backup            (locally)
//       node server/scripts/backup.js   (inside the container, e.g. a Coolify scheduled task)
// Env:  DATA_DIR (default ./data), BACKUP_DIR (default DATA_DIR/backups), BACKUP_KEEP_DAYS (default 14)
import path from 'node:path';
import { config, shop } from '../src/config.js';
import { runBackup } from '../src/backup.js';

try {
  const r = await runBackup({
    dataDir: config.dataDir,
    backupDir: process.env.BACKUP_DIR ? path.resolve(process.env.BACKUP_DIR) : undefined,
    keepDays: Number(process.env.BACKUP_KEEP_DAYS) || 14,
    excelFile: path.join(config.dataDir, shop.booking.excel_filename),
    offsetMinutes: shop.locale.utc_offset_minutes,
  });
  console.log(`Backup OK: ${r.file} (${(r.size / 1024).toFixed(0)} KB, ${r.orders} orders)${r.removed.length ? `; removed old: ${r.removed.join(', ')}` : ''}`);
} catch (err) {
  console.error(`BACKUP FAILED: ${err.message}`);
  process.exit(1);
}
