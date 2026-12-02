# Cake shop ordering app

A mobile-app-style website for a cake shop. Customers browse the menu, book a cake for a pickup or delivery time, and send the booking to the shop on WhatsApp. Nothing needs to be installed, though customers can add it to their home screen. The shop manages orders, the menu, prices and rules in an admin panel, and every order is also kept in an Excel file.

This repository is a **template**: every shop-specific detail lives in `config/`. This copy is set up for **RAGA AURA CAKE**. To reuse it for another shop, follow CLAUDE.md section 13.

## What's inside

| Part | Technology |
|---|---|
| Customer app + admin panel | React, Vite, Tailwind CSS (installable PWA) |
| API | Node.js 24, Express, under `/api` |
| Data | SQLite (`better-sqlite3`) — the master copy |
| Excel | `exceljs`, kept in sync automatically |
| Deployment | One Docker image (Express serves the app and the API) |

```
client/          React app (customer screens + /admin), PWA files (pwa.js, public/sw.js)
server/src/      Express API, booking rules, orders, Excel, admin
server/test/     Server tests (they use their own fixture config)
config/          Everything about the shop (see below)
tools/cake-art/  Generator for the starting cake illustrations
data/            Runtime data — not in git (database, Excel, uploads)
```

## Shop configuration (`config/`)

| File | What it holds |
|---|---|
| `shop.config.json` | Name, owner, address, phone/WhatsApp, domain, currency, theme colours (plus optional ice-cream `pastels`: vanilla, pista, strawberry, blueberry, mango), booking-number prefix, Excel file name, UPI details, occasions, and the starting business rules (hours, open days, ready times, sizes, rates, delivery charges, advance %, cancel window) |
| `menu.seed.json` | Starting menu with prices and pictures |
| `media.json` | Bundled pictures and music, with source and licence |
| `*.example.json` | Blank templates for a new shop |

- The business rules and the menu are copied into the database on the **first run only**. After that, the admin panel (Menu and Settings tabs) is where they're changed.
- The app checks the config when it starts and refuses to run with clear messages if something is wrong.
- **UPI:** `payment.upi_id` ending in `@demo` together with `"demo": true` shows a clearly marked demo QR that can't be paid. Put in the real UPI ID and `"demo": false` to accept payments.

## Run it locally

Needs Node.js 22 or newer.

```bash
npm install
cp .env.example .env
npm run hash-password        # type the admin password; paste the two printed lines into .env
npm run dev                  # API on :3000, app on :5173
```

- Customer app: <http://localhost:5173>
- Admin panel: <http://localhost:5173/admin> (username = `ADMIN_USER` in `.env`)

Bookings, the Excel file and uploads go into `./data/`. Delete that folder to start again from the config.

### Tests

```bash
npm test                     # server (node:test) + client (vitest)
```

The server tests run with the clock in UTC on purpose, to prove the booking rules use shop time and don't depend on the server's time zone.

### With Docker (as in production)

```bash
docker compose up --build    # http://localhost:3000
```

Production mode refuses to start without the admin settings in `.env`.

## Environment variables

| Variable | Needed | Meaning |
|---|---|---|
| `ADMIN_USER` | yes | Admin login name |
| `ADMIN_PASSWORD_HASH` | yes | From `npm run hash-password` (bcrypt, base64 — no `$` signs) |
| `JWT_SECRET` | yes | From `npm run hash-password`; at least 32 characters. Changing it logs the admin out |
| `NODE_ENV` | — | `production` in Docker (secure cookies, HSTS, admin settings required) |
| `PORT` | — | Default `3000` |
| `DATA_DIR` | — | Default `./data`; `/app/data` in Docker (a persistent volume) |
| `TZ` | — | `Asia/Kolkata` (for log timestamps; booking rules use the config's UTC offset) |
| `PUBLIC_BASE_URL` | — | Site address used in receipt links; default `https://<domain from config>` |

Never commit `.env`. It's already ignored by git.

## Data and backups

Everything that matters is in the data folder (`/app/data` in Docker):

| Path | What |
|---|---|
| `shop.db` (+ `-wal`, `-shm`) | The database: orders, history, menu, settings |
| `<excel_filename>.xlsx` | Excel copy of the orders (rebuilt from the database at start-up) |
| `uploads/custom/`, `uploads/payments/` | Customers' reference photos and payment screenshots |
| `media/uploads/` | Photos and music the owner uploaded in the Media tab |

### Backups

```bash
npm run backup        # locally
node server/scripts/backup.js        # inside the container (Coolify scheduled task)
```

- Creates `backups/shop-backup-YYYYMMDD-HHMM.tar.gz` in the data folder, or in `BACKUP_DIR` if set. It contains:
  - a consistent copy of the database (SQLite online backup, checked for integrity)
  - the Excel file
  - customer uploads and media uploads
- Backups older than `BACKUP_KEEP_DAYS` (default 14) are deleted.
- Also copy backups off the server. Scheduling, off-server copies and restoring are covered in [DEPLOY.md](DEPLOY.md).

## Deployment

Step-by-step Coolify checklist: [DEPLOY.md](DEPLOY.md). It covers the domain, SSL, environment variables, the persistent volume, auto-deploy, the daily backup task and restore.

## Admin panel (`/admin`)

- **Orders:** filters, confirm, ready/delivered, edit, cancel, rebook, and "Send receipt on WhatsApp"
- **Receipt status:** "Receipt sent" (amber) when you tap Send, "Customer opened receipt" (green) when the customer opens the link, and "Customer received" (solid green) when you tap "Customer received it"
- **Change requests:** customer requests from "Track order"
- **Menu:** prices, on/off, daily stock, new cakes
- **Media:** welcome video for the first page (MP4/MOV/WebM, up to 40 MB), replace pictures, add music, credits list
- **Settings:** hours, rules, charges
- **Customers:** list and Excel export
- **Download Excel**

## Media credits

`MEDIA_CREDITS.md` lists the bundled files. Files the owner uploads are recorded in the app; download the current list from Admin → Media → "Download credits list".
