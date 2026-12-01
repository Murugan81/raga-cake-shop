# RAGA CAKE Shop — Build Prompt for Claude Code (VS Code)

> Paste this whole file into Claude Code in VS Code (Remote-SSH into the VPS), or save it in the repo root as `CLAUDE.md` so every session follows it.
> All owner details are confirmed (1 Dec 2026). Keep prices, charges and time rules in admin settings / config, not hard-coded.

---

## 0. Your task

Build **Phase 1 (backend + working plain UI)** of a cake-ordering web app for RAGA CAKE Shop.
- It must **look and feel like a mobile app** but run in the browser, so customers **never install anything**. It should also work well on a PC.
- Keep code on **GitHub** and deploy on the **Hostinger VPS through Coolify**.
- **Phase 2 (later):** the visual design (animation, 3D, music) will be made in Claude Design and then built on top of this code. In Phase 1, keep the UI clean and simple, and keep components easy to restyle (see section 10).

Work step by step. After each step, commit with a clear message and tell me what's done and what's next.

---

## 1. Business details (show in footer, receipt and "Contact" page)

| Field | Value |
|---|---|
| Shop name | **RAGA CAKE Shop** |
| Owner | **Eswari** |
| Address | 6/60HA, Lakshmi Nagar Main Street, Madurai – 626 001 |
| Opening hours | **9:30 AM – 10:00 PM, open all days** |
| Shop WhatsApp & phone | **+91 95666 12707** (wa.me format: `919566612707`) |

---

## 2. Tech stack and hosting

- **Frontend:** React + Vite + Tailwind CSS. Make it an installable-optional **PWA** (manifest + icons) so it opens full-screen like an app, but installing is never required.
  - Mobile-first layout with a bottom tab bar on phones. On a PC it shows as a centred app column (max ~480px) or a 2-column layout.
- **Backend:** Node.js 20 + Express, REST API under `/api`.
- **Database:** SQLite (better-sqlite3) is the source of truth. Keep the DB file on a **persistent Coolify volume** (`/app/data`).
- **Excel:** use `exceljs` to keep `/app/data/raga-orders.xlsx` in sync (section 7).
- **One Docker image:** Express serves the built frontend plus the API. Include a `Dockerfile` and a `docker-compose.yml` for local testing.
- **GitHub repo:** `Murugan81/raga-cake-shop` (https://github.com/Murugan81/raga-cake-shop.git)
- **Domain:** `https://ragacake.niviragalabs.tech`
  - Wildcard DNS (`*`) already points to the VPS, so you only need to add the domain in Coolify. Let Coolify issue SSL.
- **Coolify setup:**
  - New project `raga-cake-shop`, resource from the GitHub repo (Dockerfile build pack).
  - Persistent volume at `/app/data`.
  - Environment variables: `ADMIN_USER`, `ADMIN_PASSWORD_HASH`, `SHOP_WHATSAPP`, `JWT_SECRET`, `TZ=Asia/Kolkata`.
  - Auto-deploy on push to `main`.
- **Backups:** daily copy of the `data/` folder (DB + Excel), same approach as the n8n backup.

---

## 3. Menu (all items editable from the admin panel)

Each cake has: name, category, short description, **"What's included"** (ingredients / toppings), eggless yes/no, photo, price per allowed weight, and an active flag.

**Pricing rule (fixed prices):**
- Regular ½ kg costs ₹400–500; Signature ½ kg costs ₹550–750.
- Default: 1 kg = 2 × the ½ kg price, 2 kg = 4 × it, and 1.5 kg = 3 × it.
- Every price can be edited per cake in the admin panel.

### A. Occasion: the customer must choose one
1. **Birthday**
2. **Wedding Day**
3. **Other Celebration**: a text box appears ("Anniversary, Baby shower, …")

### B. Cake types (only these 3)

**1. Regular Cakes**: weights **½ kg, 1 kg, 2 kg only**

| # | Cake | Price ½ kg | 1 kg | 2 kg |
|---|---|---|---|---|
| 1 | Black Forest | ₹450 | ₹900 | ₹1,800 |
| 2 | White Forest | ₹450 | ₹900 | ₹1,800 |
| 3 | Butterscotch | ₹400 | ₹800 | ₹1,600 |
| 4 | Pineapple | ₹400 | ₹800 | ₹1,600 |
| 5 | Chocolate Truffle | ₹500 | ₹1,000 | ₹2,000 |
| 6 | Strawberry | ₹450 | ₹900 | ₹1,800 |
| 7 | Vanilla | ₹400 | ₹800 | ₹1,600 |

(Items 3–7 are suggestions; the owner can rename them.)

**2. Signature Cakes**: weights **½ kg, 1 kg, 1.5 kg only**

| # | Cake | Price ½ kg | 1 kg | 1.5 kg |
|---|---|---|---|---|
| 1 | Red Velvet | ₹650 | ₹1,300 | ₹1,950 |
| 2 | Cashew Nut | ₹700 | ₹1,400 | ₹2,100 |
| 3 | Badam (Almond) | ₹700 | ₹1,400 | ₹2,100 |
| 4 | Wine Cake | ₹750 | ₹1,500 | ₹2,250 |
| 5 | Fruit & Nut | ₹550 | ₹1,100 | ₹1,650 |

**3. Customize Cake**
- Customer enters:
  - **weight in kg** (minimum 1 kg, in 0.5 kg steps)
  - **base flavour(s)**, which can **mix any Regular + Signature flavours**
  - design description
  - theme / colours
  - tiers (1 / 2 / 3)
  - message on cake
  - eggless yes/no
  - reference photo upload (max 3 images, 5 MB each)
  - notes
- **Fixed price: ₹800 per kg** (minimum 1 kg = ₹800), shown live as the customer changes the kg. The rate can be edited in admin.
- The Customize page uses a large "grand" hero image that shows mixed flavours.

### C. Menu card display
Each card shows: photo, name, price for each weight, what's included, and an availability badge (see section 4).
On tap, the card opens a detail sheet. Leave an `onTap` animation hook for Phase 2.

---

## 4. Booking time rules (enforce on the server, and show on screen)

Opening hours are 9:30–22:00, all days. Pickup/delivery slots are every 30 minutes, only inside those hours.

| Cake type | Weight | Earliest ready time |
|---|---|---|
| Regular | ½ kg, 1 kg | **Available in shop**: same day, about 30 min after booking |
| Regular | 2 kg | **8 hours**: book in the morning, hand over in the evening. If 8 hours runs past 10 PM, the earliest is **next day** |
| Signature | ½ kg | **Available in shop**: only **1–3 pieces in stock** (admin sets daily stock; when it hits 0, the 8-hour rule applies) |
| Signature | 1 kg, 1.5 kg | **8 hours**, or next day (same rule as above) |
| Customize | any | **Minimum 1 full day (24 hours)** from booking to delivery time |

- The date/time picker only offers valid slots.
- **Delivery date and time are required.**
- Orders placed outside opening hours are accepted, but the timing counts from 9:30 AM the next morning.

---

## 5. Customer flow

1. **Welcome screen**: "Welcome to RAGA CAKE Shop" with shop hours, plus WhatsApp and Call buttons.
2. Choose **Occasion**, then **Cake type**, then **Cake**, then **Weight** (or the custom form).
3. **Booking details** (all validated):
   - Name *
   - Mobile * (10-digit Indian number)
   - Delivery date * and time *
   - **Pickup** (free) or **Home delivery**. For delivery: address *, landmark, and a distance band:
     - Up to 3 km, order ₹1,000 or more: **₹50**
     - Up to 3 km, order below ₹1,000: **₹150**
     - Above 3 km: **₹250**
     - The customer picks the band. The admin can correct it when confirming. All charges can be edited in admin.
   - Message on cake
   - Remarks
4. **Review screen** shows a full summary and an estimated total.
5. **Submit**:
   - The order is saved with status **PENDING**.
   - A **serial number** is created, format `RCS-YYMMDD-###` (resets daily, unique).
   - The order is added to the Excel sheet **"Order Booking"**.
6. **Send to WhatsApp** (large green button with the WhatsApp logo):
   - Opens `https://wa.me/<SHOP_WHATSAPP>?text=<encoded order summary>`, which includes the serial no and all order details.
   - Also offer **"Save as image"**: a summary card as a PNG (html-to-image) the customer can share.
   - No WhatsApp Business API is needed in Phase 1.
7. **Thank-you screen**: "Thank you! Your booking no. RCS-… is received. We will confirm on WhatsApp shortly." Include a **Track / Change order** link.

---

## 6. Shop side (Admin panel at `/admin`, login required)

- Order list with filters: date, status, type.
- Status flow: `PENDING → CONFIRMED → READY → DELIVERED`, plus `CANCELLED` and `REBOOKED`.
- **Confirm order:**
  - Check or adjust the price (required for Custom).
  - Record the **advance: 50% of the total** (cake + delivery). Paying by UPI QR is optional. The thank-you screen shows the shop's UPI QR, and the customer may attach a payment screenshot. The admin marks the advance as Paid / Not paid and the balance is due at handover.
  - Confirm the delivery date/time.
  - The order goes to the **"Booking Confirm"** sheet.
  - A **Booking Receipt** is generated (section 8).
  - **"Send receipt on WhatsApp"** opens `wa.me/<customer mobile>` with the receipt text and the receipt link.
- **Cancel / Rebook / Change cake:**
  - Admin can edit any field. All changes are logged in an `order_history` table.
  - The customer can also request these from "Track order" (serial no + mobile). The request comes in as a *change request* for the admin to approve.
  - **Cancel / change window: 3 hours from booking time** (config `CANCEL_WINDOW_HOURS=3`).
    - Within the window: free cancel or change, and the advance is refunded.
    - After the window: cancel/change is not allowed online; the customer is told to "contact us on WhatsApp", and **paid amounts are not refunded**.
    - Show this rule on the review screen and the receipt.
- Menu manager: add/edit cakes, prices, photos, "what's included", active on/off, daily stock for Signature ½ kg.
- Customer list: auto-built from orders (name, mobile, order count, last order). Export to Excel.
- **Download Excel** button.

---

## 7. Excel workbook (`raga-orders.xlsx`, 2 sheets)

**Sheet 1 – "Order Booking"** (every new order):
Serial No | Booked At | Customer Name | Mobile | Occasion | Cake Type | Cake Name | Weight | Est. Price | Delivery Date | Delivery Time | Pickup/Delivery | Address | Message on Cake | Remarks | Status

**Sheet 2 – "Booking Confirm"** (when admin confirms):
Serial No | Confirmed At | Customer Name | Mobile | Cake Name | Weight | Final Price | Advance | Balance | Delivery Date | Delivery Time | Notes | Status

- SQLite is the master copy. Regenerate or update the sheet rows after every create/confirm/change, using a write queue so two orders never corrupt the file.
- **(Optional, later) Also sync to a Google Sheet** so the owner can see orders live on her phone.

---

## 8. Booking Receipt (web page `/receipt/<serial>` + printable / PNG)

- Header: RAGA CAKE Shop, the address, and **"Welcome & Thank you"**.
- Contents:
  - **Serial No**
  - Customer Name
  - Mobile
  - Occasion
  - Cake Name
  - Type
  - Weight
  - What's included / design notes
  - Message on cake
  - **Price** (advance / balance)
  - **Delivery date & time** (required)
  - Pickup/Delivery
- Footer: shop hours, the WhatsApp button, "Show this receipt at pickup".
- Use an unguessable link: `/receipt/<serial>?k=<token>`.

---

## 9. Help and safety

- A floating **WhatsApp button** on every page ("Any doubt? Chat with us"), plus a Call button and an FAQ page (timings, weights, cancellation, eggless).
- Protect customer data:
  - HTTPS only
  - admin behind login (bcrypt + JWT, rate-limited)
  - receipts only reachable by their token link
  - no customer data in URLs except the wa.me message the customer sends themselves
- Validate all input on the server. Limit the size and type of image uploads.

---

## 10. Hooks to leave for Phase 2 design (do NOT build them fully now)

- Theme tokens in one `theme.css` / Tailwind config, so the Claude Design colours and fonts drop in.
- An animation wrapper component around menu cards (`<CakeCard onTap>`), ready for Framer Motion.
- A `<Cake3DViewer>` placeholder slot on the cake detail sheet, ready for react-three-fiber / a `.glb` model.
- A background-music toggle button:
  - It must **never autoplay**. It plays only after the customer taps a menu cake, and always has a mute button.
  - Use only royalty-free / licensed music (section 12).

---

## 12. Images and music (download on the VPS, store in `/public/media`)

Use only free-licence sources. Record each file's source URL and licence in `MEDIA_CREDITS.md`.
- **Cake photos:** Pexels (pexels.com) or Unsplash (unsplash.com). Both allow free commercial use.
  - Search: "black forest cake", "white forest cake", "butterscotch cake", "pineapple cake", "chocolate truffle cake", "strawberry cake", "vanilla cake", "red velvet cake", "cashew cake", "almond cake", "plum wine cake", "fruit and nut cake", "wedding cake", "birthday cake", "custom designer cake".
  - Pick a matching photo for each cake, crop it to square plus 16:9, and convert it to WebP at about 1200px.
  - Mark these as stock photos in admin. **Replace them with real RAGA shop photos when available.**
- **Background music:** Pixabay Music (pixabay.com/music). Its licence allows free commercial use with no credit needed.
  - Search "acoustic western guitar" / "country instrumental" and pick 1–2 light, happy instrumental tracks (no vocals).
  - Convert to MP3 at 128 kbps, keep each file under 3 MB, and loop softly.
- **Owner review:** after you download the media, list every image and track with a preview in the admin page "Media" tab so the owner can check them.
  - Any the owner rejects can be replaced by **uploading her own photo or music file** in admin. The upload replaces the file; no code change is needed.
  - Update `MEDIA_CREDITS.md` when a file is replaced.

---

## 11. Done when (checklist)

- [ ] Works on a phone (Chrome/Safari) and on a PC, and looks like an app
- [ ] Every booking-time rule in section 4 is enforced on the server
- [ ] A serial number is created and shown on the thank-you screen and the receipt
- [ ] Both Excel sheets update correctly and are downloadable from admin
- [ ] The WhatsApp customer→shop and shop→customer links work with the full order text
- [ ] Cancel / rebook / change works, and history is logged
- [ ] Deployed at the sub-domain with SSL, auto-deploy from GitHub, and the data volume persists after redeploy
- [ ] README explains how to run locally, the env variables, and how to back up
