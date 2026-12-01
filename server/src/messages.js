// WhatsApp texts and wa.me links (CLAUDE.md sections 5 and 6). Built on the server so
// every screen sends exactly the same wording. *text* = bold in WhatsApp.
import { config, shop } from './config.js';
import { CUSTOM_TYPE } from './shop-config.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const OFFSET_MS = shop.locale.utc_offset_minutes * 60_000;
const number = new Intl.NumberFormat(shop.locale.language, { maximumFractionDigits: 0 });

export const money = (n) => `${shop.locale.currency_symbol}${number.format(n ?? 0)}`;
export const time12 = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
/** '2026-12-02' -> 'Wed, 2 Dec 2026' */
export const dateLong = (ymd) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
/** UTC ISO timestamp -> shop-time 'Wed, 2 Dec 2026, 1:00 PM' */
export const momentLong = (iso) => {
  const d = new Date(Date.parse(iso) + OFFSET_MS).toISOString();
  return `${dateLong(d.slice(0, 10))}, ${time12(d.slice(11, 16))}`;
};
const kg = (w) => `${w} kg`;
const mobileShow = (m) => (m?.length === 10 ? `${m.slice(0, 5)} ${m.slice(5)}` : m);

/** https://wa.me/<digits>?text=... */
export function waLink(number, text) {
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}
/** Customer's 10-digit mobile -> wa.me number with country code. */
export const customerWa = (mobile) => `${shop.locale.phone_country_code}${mobile}`;

export const receiptLink = (o) => `${config.publicBaseUrl}/receipt/${o.serial}?k=${o.receipt_token}`;

const parse = (c) => (typeof c === 'string' ? JSON.parse(c) : c);

/** Readable labels for an order (occasion, type, pickup/delivery). */
export function orderLabels(o, s) {
  const occ = shop.occasions.find((x) => x.code === o.occasion);
  const type = o.cake_type === CUSTOM_TYPE ? s.custom_cake.label : s.cake_types[o.cake_type]?.label ?? o.cake_type;
  return {
    occasion: o.occasion_other ? `${occ?.label ?? o.occasion}: ${o.occasion_other}` : occ?.label ?? o.occasion,
    type,
    fulfilment: o.fulfilment === 'PICKUP' ? 'Pickup from shop'
      : `Home delivery (${o.distance_band === 'FAR' ? 'above' : 'up to'} ${s.delivery.near_km} km)`,
    delivery: `${dateLong(o.delivery_date)}, ${time12(o.delivery_time)}`,
  };
}

function customLines(o) {
  const c = parse(o.custom_details ?? o.custom);
  if (!c) return [];
  return [
    `Flavours: ${(c.flavours ?? []).join(' + ')}`,
    c.design && `Design: ${c.design}`,
    c.theme && `Theme / colours: ${c.theme}`,
    `Tiers: ${c.tiers ?? 1}`,
    `Eggless: ${c.eggless ? 'Yes' : 'No'}`,
    (c.photos?.length || c.photo_count) && `Reference photos: ${c.photos?.length ?? c.photo_count} uploaded`,
    c.notes && `Notes: ${c.notes}`,
  ].filter(Boolean);
}

function cancelRule(o, s) {
  const until = momentLong(new Date(Date.parse(o.booked_at) + s.cancel_window_hours * 3_600_000).toISOString());
  return `Free cancel / change within ${s.cancel_window_hours} hours of booking (until ${until}). After that, please contact us on WhatsApp; paid amounts are not refunded.`;
}

/** Customer -> shop: the full booking, sent right after booking. */
export function orderSummaryText(o, s) {
  const L = orderLabels(o, s);
  const advance = Math.ceil((o.est_total * s.advance_percent) / 100);
  return [
    `🎂 *New cake booking – ${shop.shop.name}*`,
    `Booking no: *${o.serial}*`,
    '',
    `Name: ${o.customer_name}`,
    `Mobile: ${mobileShow(o.mobile)}`,
    `Occasion: ${L.occasion}`,
    `Cake: ${o.cake_name} (${L.type})`,
    `Weight: ${kg(o.weight_kg)}`,
    ...customLines(o),
    o.message_on_cake && `Message on cake: ${o.message_on_cake}`,
    `Delivery: *${L.delivery}*`,
    L.fulfilment,
    o.fulfilment === 'DELIVERY' && `Address: ${o.address}${o.landmark ? ` (Landmark: ${o.landmark})` : ''}`,
    o.remarks && `Remarks: ${o.remarks}`,
    '',
    `Cake: ${money(o.cake_price)}`,
    o.delivery_charge ? `Delivery charge: ${money(o.delivery_charge)}` : null,
    `*Estimated total: ${money(o.est_total)}*`,
    `Advance (${s.advance_percent}%): ${money(advance)}`,
    '',
    'Please confirm my booking. Thank you!',
    cancelRule(o, s),
  ].filter((l) => l !== null && l !== undefined && l !== false).join('\n');
}

/** Shop -> customer: the booking receipt with its secret link, sent after confirming. */
export function receiptText(o, s) {
  const L = orderLabels(o, s);
  const total = o.final_total ?? o.est_total;
  const advance = o.advance_amount ?? Math.ceil((total * s.advance_percent) / 100);
  const paid = o.advance_paid ? advance : 0;
  return [
    `🎂 *${shop.shop.name}* – Booking Receipt`,
    `Welcome & Thank you, ${o.customer_name}!`,
    '',
    `Booking no: *${o.serial}*`,
    `Cake: ${o.cake_name} (${L.type}), ${kg(o.weight_kg)}`,
    o.message_on_cake && `Message on cake: ${o.message_on_cake}`,
    `Delivery: *${L.delivery}*`,
    o.fulfilment === 'DELIVERY' ? `${L.fulfilment}: ${o.address}` : L.fulfilment,
    '',
    `Total: ${money(total)}`,
    `Advance: ${money(advance)} ${o.advance_paid ? '(paid ✅)' : '(not paid yet)'}`,
    `Balance at handover: *${money(total - paid)}*`,
    '',
    `🧾 Your receipt: ${receiptLink(o)}`,
    'Show this receipt at pickup.',
    cancelRule(o, s),
    '',
    `${shop.shop.name} · ${shop.shop.phone}`,
  ].filter((l) => l !== null && l !== undefined && l !== false).join('\n');
}

/** Link the customer taps to send their booking to the shop. */
export const customerToShopLink = (o, s) => waLink(shop.shop.whatsapp, orderSummaryText(o, s));
/** Link the admin taps to send the receipt to the customer. */
export const shopToCustomerLink = (o, s) => waLink(customerWa(o.mobile), receiptText(o, s));
/** Plain "chat with us" link, optionally about one booking. */
export const shopChatLink = (serial) => waLink(shop.shop.whatsapp, serial ? `Hello, about my booking ${serial}: ` : 'Hello! ');
