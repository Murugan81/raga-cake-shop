import { shop } from '../config.js';
import { loadMenuSeed } from '../shop-config.js';

// Starting menu from config/menu.seed.json. Only inserted when the cakes table is
// empty, so admin edits are never overwritten.
export function seedMenu(db) {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM cakes').get();
  if (n > 0) return 0;

  const { cakes } = loadMenuSeed(shop);
  const insertCake = db.prepare(
    `INSERT INTO cakes (name, type, description, included, eggless, photo, sort_order)
     VALUES (@name, @type, @description, @included, @eggless, @photo, @sort_order)`
  );
  const insertPrice = db.prepare('INSERT INTO cake_prices (cake_id, weight_kg, price) VALUES (?, ?, ?)');

  db.transaction(() => {
    cakes.forEach((cake, i) => {
      const { lastInsertRowid } = insertCake.run({
        name: cake.name,
        type: cake.type,
        description: cake.description ?? '',
        included: cake.included ?? '',
        eggless: cake.eggless ? 1 : 0,
        photo: cake.photo ?? null,
        sort_order: i + 1,
      });
      for (const [weight, price] of Object.entries(cake.prices)) insertPrice.run(lastInsertRowid, Number(weight), price);
    });
  })();
  return cakes.length;
}
