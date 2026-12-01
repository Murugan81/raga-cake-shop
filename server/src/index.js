import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { config } from './config.js';
import { db } from './db/index.js';
import { getPublicMenu } from './menu.js';
import { getAvailability } from './availability.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientDist = path.resolve(__dirname, '../../client/dist');

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));

// ---- API ----
app.get('/api/health', (_req, res) => {
  const { ok } = db.prepare('SELECT 1 AS ok').get();
  res.json({ status: 'ok', db: ok === 1, time: new Date().toISOString() });
});

app.get('/api/menu', (_req, res) => {
  res.json(getPublicMenu(db));
});

// Valid delivery slots for a cake + weight, e.g. /api/availability?type=REGULAR&cake_id=1&weight=2
app.get('/api/availability', (req, res) => {
  const { type, cake_id, weight } = req.query;
  const result = getAvailability(db, {
    type: typeof type === 'string' ? type.toUpperCase() : undefined,
    cakeId: cake_id === undefined ? undefined : Number(cake_id),
    weightKg: weight === undefined ? undefined : Number(weight),
  });
  if (result.error) return res.status(400).json(result);
  res.json(result);
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// ---- Frontend (built React app) ----
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  // SPA fallback: any non-API route returns index.html
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
}

app.listen(config.port, () => {
  console.log(`RAGA CAKE Shop server on http://localhost:${config.port} (${config.env})`);
});
