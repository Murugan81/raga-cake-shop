import { shop } from '../config.js';
import { loadMenuSeed } from '../shop-config.js';

// Starting menu from config/menu.seed.json. Only inserted when the cakes table is
// empty, so admin edits are never overwritten.
// Cakes marked "new": true are the exception: they are also added ONCE to a shop that
// already has a menu, flagged as New arrivals. seed_additions remembers them, so a cake
// the owner later renames or switches off is never added again.
function inserter(db) {
  const insertCake = db.prepare(
    `INSERT INTO cakes (name, type, description, included, eggless, photo, sort_order, is_new)
     VALUES (@name, @type, @description, @included, @eggless, @photo, @sort_order, @is_new)`
  );
  const insertPrice = db.prepare('INSERT INTO cake_prices (cake_id, weight_kg, price) VALUES (?, ?, ?)');
  return (cake, sortOrder) => {
    const { lastInsertRowid } = insertCake.run({
      name: cake.name,
      type: cake.type,
      description: cake.description ?? '',
      included: cake.included ?? '',
      eggless: cake.eggless ? 1 : 0,
      photo: cake.photo ?? null,
      sort_order: sortOrder,
      is_new: cake.new ? 1 : 0,
    });
    for (const [weight, price] of Object.entries(cake.prices)) insertPrice.run(lastInsertRowid, Number(weight), price);
  };
}
const remember = (db, name) => db.prepare('INSERT OR IGNORE INTO seed_additions (name) VALUES (?)').run(name);

export function seedMenu(db, menu = loadMenuSeed(shop)) {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM cakes').get();
  if (n > 0) return addNewSeedCakes(db, menu);

  const insert = inserter(db);
  db.transaction(() => {
    menu.cakes.forEach((cake, i) => {
      insert(cake, i + 1);
      if (cake.new) remember(db, cake.name);
    });
  })();
  return menu.cakes.length;
}

/** Add the seed's "new" cakes that this shop hasn't had yet. Returns how many were added. */
export function addNewSeedCakes(db, menu = loadMenuSeed(shop)) {
  const insert = inserter(db);
  const known = db.prepare('SELECT 1 FROM seed_additions WHERE name = ?');
  const exists = db.prepare('SELECT 1 FROM cakes WHERE name = ? COLLATE NOCASE');
  let added = 0;
  db.transaction(() => {
    for (const cake of menu.cakes) {
      if (!cake.new || known.get(cake.name)) continue;
      if (!exists.get(cake.name)) {
        const { m } = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM cakes').get();
        insert(cake, m + 1);
        added++;
      }
      remember(db, cake.name); // also when the owner already made a cake with that name
    }
  })();
  return added;
}
