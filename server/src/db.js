import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from './config.js';

fs.mkdirSync(config.dataDir, { recursive: true });

export const db = new Database(path.join(config.dataDir, 'raga.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// Schema (tables for cakes, orders, history, settings) is added in the next step.
