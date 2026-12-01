// Starting menu from CLAUDE.md section 3. Only inserted when the cakes table is
// empty, so admin edits are never overwritten. Prices: 1 kg = 2x, 1.5 kg = 3x, 2 kg = 4x the 1/2 kg price.
const MENU = [
  // Regular: 1/2, 1, 2 kg
  { type: 'REGULAR', name: 'Black Forest', half: 450,
    description: 'Classic chocolate sponge with fresh cream and cherries.',
    included: 'Chocolate sponge, whipped cream, cherries, chocolate shavings' },
  { type: 'REGULAR', name: 'White Forest', half: 450,
    description: 'Vanilla sponge layered with cream and white chocolate.',
    included: 'Vanilla sponge, whipped cream, white chocolate shavings, cherries' },
  { type: 'REGULAR', name: 'Butterscotch', half: 400,
    description: 'Soft sponge with butterscotch cream and crunchy praline.',
    included: 'Vanilla sponge, butterscotch cream, caramel praline, caramel drizzle' },
  { type: 'REGULAR', name: 'Pineapple', half: 400,
    description: 'Light sponge with fresh cream and pineapple.',
    included: 'Vanilla sponge, whipped cream, pineapple pieces, pineapple syrup' },
  { type: 'REGULAR', name: 'Chocolate Truffle', half: 500,
    description: 'Rich chocolate cake covered in smooth ganache.',
    included: 'Chocolate sponge, dark chocolate ganache, chocolate truffle layer' },
  { type: 'REGULAR', name: 'Strawberry', half: 450,
    description: 'Pink strawberry cream on a soft vanilla sponge.',
    included: 'Vanilla sponge, strawberry cream, strawberry glaze' },
  { type: 'REGULAR', name: 'Vanilla', half: 400,
    description: 'Simple, soft vanilla cake with fresh cream.',
    included: 'Vanilla sponge, whipped cream, vanilla frosting' },

  // Signature: 1/2, 1, 1.5 kg
  { type: 'SIGNATURE', name: 'Red Velvet', half: 650,
    description: 'Velvety red sponge with cream cheese frosting.',
    included: 'Red velvet sponge, cream cheese frosting, red velvet crumbs' },
  { type: 'SIGNATURE', name: 'Cashew Nut', half: 700,
    description: 'Rich cake loaded with roasted cashews.',
    included: 'Butter sponge, cashew cream, roasted cashew topping' },
  { type: 'SIGNATURE', name: 'Badam (Almond)', half: 700,
    description: 'Almond cake with almond cream and flakes.',
    included: 'Almond sponge, almond cream, toasted almond flakes' },
  { type: 'SIGNATURE', name: 'Wine Cake', half: 750,
    description: 'Traditional rich plum wine cake with soaked fruits.',
    included: 'Wine-soaked dried fruits, nuts, spiced plum cake' },
  { type: 'SIGNATURE', name: 'Fruit & Nut', half: 550,
    description: 'Soft cake packed with dried fruits and nuts.',
    included: 'Butter sponge, raisins, tutti-frutti, cashews, almonds' },
];

const MULTIPLIER = { 0.5: 1, 1: 2, 1.5: 3, 2: 4 };

export function seedMenu(db, settings) {
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM cakes').get();
  if (n > 0) return 0;

  const insertCake = db.prepare(
    `INSERT INTO cakes (name, type, description, included, sort_order)
     VALUES (@name, @type, @description, @included, @sort_order)`
  );
  const insertPrice = db.prepare('INSERT INTO cake_prices (cake_id, weight_kg, price) VALUES (?, ?, ?)');

  db.transaction(() => {
    MENU.forEach((cake, i) => {
      const { lastInsertRowid } = insertCake.run({ ...cake, sort_order: i + 1 });
      for (const w of settings.weights[cake.type]) insertPrice.run(lastInsertRowid, w, cake.half * MULTIPLIER[w]);
    });
  })();
  return MENU.length;
}
