import { config } from './config.js';
import { db } from './db/index.js';
import { createApp } from './app.js';

createApp(db).listen(config.port, () => {
  console.log(`RAGA CAKE Shop server on http://localhost:${config.port} (${config.env})`);
});
