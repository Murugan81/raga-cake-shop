// Ordered schema migrations. Never edit a migration that has shipped — add a new one.
// Allowed values for cake types and occasions come from config, so they are
// checked in the app, not with CHECK constraints here.
// Applied version is tracked in SQLite's PRAGMA user_version.
// Money is stored as whole rupees (INTEGER). Timestamps are ISO-8601 UTC; delivery
// date/time are shop-time calendar values ('YYYY-MM-DD', 'HH:MM').
export const migrations = [
  /* 1: initial schema */ `
  CREATE TABLE settings (
    key         TEXT PRIMARY KEY,
    value       TEXT NOT NULL,                       -- JSON
    updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  CREATE TABLE cakes (
    id              INTEGER PRIMARY KEY,
    name            TEXT NOT NULL,
    type            TEXT NOT NULL,                   -- key of settings.cake_types
    description     TEXT NOT NULL DEFAULT '',
    included        TEXT NOT NULL DEFAULT '',        -- "What's included"
    eggless         INTEGER NOT NULL DEFAULT 0 CHECK (eggless IN (0,1)),
    photo           TEXT,                             -- path under /media
    photo_is_stock  INTEGER NOT NULL DEFAULT 1 CHECK (photo_is_stock IN (0,1)),
    active          INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
    sort_order      INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

  CREATE TABLE cake_prices (
    cake_id    INTEGER NOT NULL REFERENCES cakes(id) ON DELETE CASCADE,
    weight_kg  REAL    NOT NULL CHECK (weight_kg > 0),
    price      INTEGER NOT NULL CHECK (price >= 0),
    PRIMARY KEY (cake_id, weight_kg)
  );

  -- Ready-made pieces in the shop per day, for limited-stock weights (set by admin each day)
  CREATE TABLE daily_stock (
    cake_id    INTEGER NOT NULL REFERENCES cakes(id) ON DELETE CASCADE,
    weight_kg  REAL    NOT NULL,
    day        TEXT    NOT NULL,                      -- YYYY-MM-DD (shop time)
    qty        INTEGER NOT NULL CHECK (qty >= 0),
    PRIMARY KEY (cake_id, weight_kg, day)
  );

  CREATE TABLE serial_counters (
    day   TEXT PRIMARY KEY,                           -- YYMMDD (shop time)
    last  INTEGER NOT NULL
  );

  CREATE TABLE orders (
    id                  INTEGER PRIMARY KEY,
    serial              TEXT NOT NULL UNIQUE,         -- <PREFIX>-YYMMDD-###
    receipt_token       TEXT NOT NULL UNIQUE,         -- for /receipt/<serial>?k=<token>
    status              TEXT NOT NULL DEFAULT 'PENDING'
                        CHECK (status IN ('PENDING','CONFIRMED','READY','DELIVERED','CANCELLED','REBOOKED')),
    booked_at           TEXT NOT NULL,
    occasion            TEXT NOT NULL,                -- code from config occasions
    occasion_other      TEXT,
    cake_type           TEXT NOT NULL,                -- settings.cake_types key or CUSTOM
    cake_id             INTEGER REFERENCES cakes(id) ON DELETE SET NULL,
    cake_name           TEXT NOT NULL,                -- snapshot at booking time
    weight_kg           REAL NOT NULL CHECK (weight_kg > 0),
    from_shop_stock     INTEGER NOT NULL DEFAULT 0 CHECK (from_shop_stock IN (0,1)),
    custom_details      TEXT,                          -- JSON: flavours, design, theme, tiers, eggless, photos, notes
    customer_name       TEXT NOT NULL,
    mobile              TEXT NOT NULL,                 -- 10 digits
    delivery_date       TEXT NOT NULL,
    delivery_time       TEXT NOT NULL,
    fulfilment          TEXT NOT NULL CHECK (fulfilment IN ('PICKUP','DELIVERY')),
    address             TEXT,
    landmark            TEXT,
    distance_band       TEXT CHECK (distance_band IN ('NEAR','FAR')),
    message_on_cake     TEXT,
    remarks             TEXT,
    cake_price          INTEGER NOT NULL CHECK (cake_price >= 0),
    delivery_charge     INTEGER NOT NULL DEFAULT 0 CHECK (delivery_charge >= 0),
    est_total           INTEGER NOT NULL CHECK (est_total >= 0),
    final_total         INTEGER CHECK (final_total >= 0),     -- set when admin confirms
    advance_amount      INTEGER CHECK (advance_amount >= 0),
    advance_paid        INTEGER NOT NULL DEFAULT 0 CHECK (advance_paid IN (0,1)),
    payment_screenshot  TEXT,
    admin_notes         TEXT,
    confirmed_at        TEXT,
    created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX idx_orders_delivery_date ON orders(delivery_date);
  CREATE INDEX idx_orders_status        ON orders(status);
  CREATE INDEX idx_orders_mobile        ON orders(mobile);
  CREATE INDEX idx_orders_booked_at     ON orders(booked_at);

  CREATE TABLE order_history (
    id        INTEGER PRIMARY KEY,
    order_id  INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    actor     TEXT NOT NULL CHECK (actor IN ('CUSTOMER','ADMIN','SYSTEM')),
    action    TEXT NOT NULL,                          -- CREATED, CONFIRMED, STATUS, EDIT, ...
    changes   TEXT                                    -- JSON { field: [old, new] }
  );
  CREATE INDEX idx_history_order ON order_history(order_id);

  -- Customer requests from "Track order"; admin approves or rejects
  CREATE TABLE change_requests (
    id           INTEGER PRIMARY KEY,
    order_id     INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    kind         TEXT NOT NULL CHECK (kind IN ('CANCEL','CHANGE','REBOOK')),
    details      TEXT,                                -- JSON
    status       TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','APPROVED','REJECTED')),
    created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    resolved_at  TEXT
  );
  CREATE INDEX idx_change_requests_status ON change_requests(status);
  `,

  /* 2: cancel / rebook details, admin note on change requests */ `
  ALTER TABLE orders ADD COLUMN cancelled_at  TEXT;
  ALTER TABLE orders ADD COLUMN cancel_reason TEXT;
  ALTER TABLE orders ADD COLUMN refund_amount INTEGER CHECK (refund_amount >= 0);  -- advance to give back
  ALTER TABLE orders ADD COLUMN rebooked_from TEXT;                                -- serial of the old order
  ALTER TABLE orders ADD COLUMN rebooked_to   TEXT;                                -- serial of the new order
  ALTER TABLE change_requests ADD COLUMN admin_note TEXT;
  `,

  /* 3: files the owner uploads in the admin Media tab (photos, music) */ `
  CREATE TABLE media_files (
    id          INTEGER PRIMARY KEY,
    kind        TEXT NOT NULL CHECK (kind IN ('IMAGE','MUSIC')),
    slot        TEXT,                                 -- 'cake:<id>', 'custom-hero' (images); NULL for music
    file        TEXT NOT NULL,                        -- path under /media, e.g. uploads/ab12.jpg
    title       TEXT NOT NULL DEFAULT '',
    source      TEXT NOT NULL DEFAULT '',
    licence     TEXT NOT NULL DEFAULT '',
    active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  CREATE INDEX idx_media_slot ON media_files(slot);
  `,

  /* 4: did the customer get the receipt? (see receiptState in orders/admin-actions.js) */ `
  ALTER TABLE orders ADD COLUMN receipt_sent_at     TEXT;  -- shop tapped "Send receipt on WhatsApp" (latest)
  ALTER TABLE orders ADD COLUMN receipt_viewed_at   TEXT;  -- customer opened the receipt link
  ALTER TABLE orders ADD COLUMN receipt_received_at TEXT;  -- shop marked "customer received it"
  `,

  /* 5: "New arrival" flag, set in Admin -> Menu (welcome-screen box + menu section) */ `
  ALTER TABLE cakes ADD COLUMN is_new INTEGER NOT NULL DEFAULT 0 CHECK (is_new IN (0,1));
  `,

  /* 6: cakes marked "new" in menu.seed.json that were already added (each is added only once) */ `
  CREATE TABLE seed_additions (
    name      TEXT PRIMARY KEY COLLATE NOCASE,
    added_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  `,

  /* 7: media_files may also hold the welcome-screen VIDEO (SQLite can't change a CHECK: copy the table) */ `
  CREATE TABLE media_files_new (
    id          INTEGER PRIMARY KEY,
    kind        TEXT NOT NULL CHECK (kind IN ('IMAGE','MUSIC','VIDEO')),
    slot        TEXT,
    file        TEXT NOT NULL,
    title       TEXT NOT NULL DEFAULT '',
    source      TEXT NOT NULL DEFAULT '',
    licence     TEXT NOT NULL DEFAULT '',
    active      INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
    created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );
  INSERT INTO media_files_new SELECT id, kind, slot, file, title, source, licence, active, created_at FROM media_files;
  DROP TABLE media_files;
  ALTER TABLE media_files_new RENAME TO media_files;
  CREATE INDEX idx_media_slot ON media_files(slot);
  `,
];

export function migrate(db) {
  const current = db.pragma('user_version', { simple: true });
  for (let v = current; v < migrations.length; v++) {
    db.transaction(() => {
      db.exec(migrations[v]);
      db.pragma(`user_version = ${v + 1}`);
    })();
  }
  return migrations.length;
}
