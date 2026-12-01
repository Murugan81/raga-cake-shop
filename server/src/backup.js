// Daily backup of everything in the data folder that matters (README "Data and backups").
// The database is copied with SQLite's online backup API, so it is consistent even while
// the shop is taking orders. Result: one shop-backup-YYYYMMDD-HHMM.tar.gz per run.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import Database from 'better-sqlite3';

const pad = (n) => String(n).padStart(2, '0');

/** 'YYYYMMDD-HHMM' in shop time */
function stamp(now, offsetMinutes) {
  const d = new Date(now.getTime() + offsetMinutes * 60_000);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`;
}

/**
 * @returns {{ file, size, orders, removed: string[] }}
 */
export async function runBackup({ dataDir, backupDir = path.join(dataDir, 'backups'), keepDays = 14, excelFile, offsetMinutes = 0, now = new Date() }) {
  const name = `shop-backup-${stamp(now, offsetMinutes)}`;
  const work = path.join(backupDir, `.${name}.tmp`);
  fs.rmSync(work, { recursive: true, force: true });
  fs.mkdirSync(work, { recursive: true });
  try {
    // 1. consistent database snapshot
    const src = new Database(path.join(dataDir, 'shop.db'), { readonly: true, fileMustExist: true });
    try {
      await src.backup(path.join(work, 'shop.db'));
    } finally {
      src.close();
    }
    // a single self-contained file: switch the copy out of WAL mode (no -wal/-shm side files)
    const check = new Database(path.join(work, 'shop.db'));
    check.pragma('journal_mode = DELETE');
    const orders = check.prepare('SELECT COUNT(*) AS n FROM orders').get().n;
    const ok = check.pragma('integrity_check', { simple: true });
    check.close();
    if (ok !== 'ok') throw new Error(`Backup database failed its integrity check: ${ok}`);

    // 2. files
    if (excelFile && fs.existsSync(excelFile)) fs.copyFileSync(excelFile, path.join(work, path.basename(excelFile)));
    for (const rel of ['uploads', path.join('media', 'uploads')]) {
      const from = path.join(dataDir, rel);
      if (fs.existsSync(from)) fs.cpSync(from, path.join(work, rel), { recursive: true });
    }
    fs.writeFileSync(path.join(work, 'BACKUP.json'), JSON.stringify({ created_at: now.toISOString(), orders }, null, 2));

    // 3. one archive (tar is part of the base image)
    const file = path.join(backupDir, `${name}.tar.gz`);
    execFileSync('tar', ['-czf', file, '-C', work, '.']);
    fs.rmSync(work, { recursive: true, force: true });

    // 4. keep the last `keepDays` days
    const cutoff = now.getTime() - keepDays * 86_400_000;
    const removed = [];
    for (const f of fs.readdirSync(backupDir)) {
      if (!/^shop-backup-\d{8}-\d{4}\.tar\.gz$/.test(f) || f === path.basename(file)) continue;
      const full = path.join(backupDir, f);
      if (fs.statSync(full).mtimeMs < cutoff) {
        fs.rmSync(full);
        removed.push(f);
      }
    }
    return { file, size: fs.statSync(file).size, orders, removed };
  } catch (err) {
    fs.rmSync(work, { recursive: true, force: true });
    throw err;
  }
}
