# Deploy on Coolify

Checklist for putting the app live at **https://ragacake.niviragalabs.tech** using the Coolify on this VPS. It takes about 15 minutes.

Already done and checked:
- The domain points to this VPS (189.72.184.238), through the wildcard DNS.
- Coolify 4 is running here, with its Traefik proxy, which issues the SSL certificate.
- The code is on GitHub: `Murugan81/raga-cake-shop`, branch `main`.

## 1. Create the admin login secrets (on the VPS)

```bash
cd ~/projects/raga-cake-shop
npm run hash-password
```

Type the admin password twice. It's hidden while you type and needs at least 10 characters. Keep the password in a password manager.

The command prints two lines:

```
ADMIN_PASSWORD_HASH=...
JWT_SECRET=...
```

Keep them for step 3. Never put them in git.

## 2. Create the app in Coolify

1. Open Coolify → **Projects** → **+ Add**. Name it `raga-cake-shop`. Open its **production** environment.
2. **+ New** → **Private Repository (with GitHub App)**.
   - Connect the GitHub account that owns `Murugan81/raga-cake-shop`. If it's already connected, pick it.
   - The GitHub App gives **automatic deploys on every push to `main`**. It works for public repos too.
   - The **Public Repository** option also works, but then auto-deploy needs a GitHub webhook (see step 6).
3. Choose the repository `raga-cake-shop`, branch **`main`**.
4. **Build Pack:** **Dockerfile**. The Dockerfile is in the repo root.
5. **Ports Exposes:** `3000`.
6. **Domains:** `https://ragacake.niviragalabs.tech`

## 3. Environment variables

In the app → **Environment Variables**, add:

| Name | Value |
|---|---|
| `ADMIN_USER` | your admin login name, e.g. `eswari` |
| `ADMIN_PASSWORD_HASH` | the line from step 1 (after the `=`) |
| `JWT_SECRET` | the line from step 1 (after the `=`) |
| `TZ` | `Asia/Kolkata` |

`NODE_ENV=production`, `PORT=3000` and `DATA_DIR=/app/data` are already set in the Dockerfile.

The app **refuses to start** if the admin variables are missing or wrong. The deployment log then says exactly which one.

## 4. Persistent storage (important)

App → **Persistent Storage** (sometimes shown as "Storages") → **+ Add** → **Volume**:

| Field | Value |
|---|---|
| Name | `raga-data` |
| Destination path | `/app/data` |

Everything is stored here: the database, the Excel file, photos and backups. Without this volume, every redeploy would start empty.

## 5. Deploy and check

1. Click **Deploy** and watch the log. The build takes a few minutes the first time.
2. Check these work:
   - <https://ragacake.niviragalabs.tech/api/health> shows `{"status":"ok","db":true,...}`
   - <https://ragacake.niviragalabs.tech>: the customer app, showing RAGA AURA CAKE
   - <https://ragacake.niviragalabs.tech/admin>: log in with `ADMIN_USER` and your password
3. **Test that data survives a redeploy:**
   1. Place a test booking.
   2. Click **Redeploy** in Coolify.
   3. Check the booking is still in Admin → Orders.
   4. Cancel the test booking in Admin.

## 6. Auto-deploy on push

- **With the GitHub App (step 2):** turn on **Auto Deploy** in the app's settings, if it isn't on already.
- **With Public Repository:**
  1. In Coolify, open the app → **Webhooks** and copy the GitHub webhook URL. Set a secret.
  2. On GitHub, open the repo → Settings → Webhooks → Add webhook.
  3. Paste the URL, set content type `application/json`, the same secret, and the "push" event.

## 7. Daily backup

App → **Scheduled Tasks** → **+ Add**:

| Field | Value |
|---|---|
| Name | `daily-backup` |
| Command | `node server/scripts/backup.js` |
| Frequency | `30 2 * * *` (every day at 02:30) |

- Each run creates `/app/data/backups/shop-backup-YYYYMMDD-HHMM.tar.gz`, containing:
  - a safe copy of the database, taken while the app is running
  - the Excel file
  - customer photos and payment screenshots
  - your uploaded media
- The last 14 days are kept. Change that with the `BACKUP_KEEP_DAYS` environment variable.
- **Off-server copy:** these backups live on the same disk as the app. Copy them somewhere else daily, the same way the n8n backup is copied (for example an n8n workflow that uploads the newest file to Google Drive).
  - To have the backups written to a host folder that your existing backup already collects, add a second storage: a bind mount of that host folder to `/backups`.
  - Then set `BACKUP_DIR=/backups`.

To run a backup now: app → **Terminal**, then:

```bash
node server/scripts/backup.js
```

## 8. After going live

- **UPI:** the payment QR is in **demo** mode and can't be paid. When you have the real UPI ID:
  1. In `config/shop.config.json`, set `"upi_id": "<your-id>"` and `"demo": false`.
  2. Commit and push. Auto-deploy updates the site.
- **Real shop photos:** Admin → Media → **Replace photo**.
- **Prices, rules, stock:** Admin → **Menu** and **Settings**. No redeploy is needed.

## Forgot the admin password

The login page has a **Forgot password?** link with these steps:

1. On the VPS, in `~/projects/raga-cake-shop`, run `npm run hash-password` and type the new password.
2. In Coolify, open the app → **Environment Variables**. Replace `ADMIN_PASSWORD_HASH` and `JWT_SECRET` with the two new lines.
3. Click **Redeploy**. Orders and settings aren't affected.

## Restore from a backup

1. In Coolify, **Stop** the app.
2. App → **Terminal** isn't available while the app is stopped. Instead, use a one-off container on the VPS that mounts the same volume. The volume name is shown under Persistent Storage:

   ```bash
   docker run --rm -v <volume-name>:/data -v /path/to/backup-folder:/b alpine \
     sh -c 'cd /data && rm -f shop.db shop.db-wal shop.db-shm && tar -xzf /b/shop-backup-YYYYMMDD-HHMM.tar.gz'
   ```

3. **Start** the app again. The Excel file is rebuilt from the restored database automatically.
