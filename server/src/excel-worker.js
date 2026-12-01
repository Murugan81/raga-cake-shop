// Runs in a worker thread: read-only snapshot of the DB -> raga-orders.xlsx.
import { parentPort, workerData } from 'node:worker_threads';
import Database from 'better-sqlite3';
import { writeExcelFile } from './excel.js';

const db = new Database(workerData.dbPath, { readonly: true, fileMustExist: true });
try {
  await writeExcelFile(db, workerData.file);
} catch (err) {
  parentPort.postMessage({ error: err.message });
} finally {
  db.close();
}
