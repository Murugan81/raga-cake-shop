import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** UPI deep link (opens GPay / PhonePe / Paytm...). Amount optional (custom cakes: shop confirms the price first). */
export function upiLink(payment, { amount, note } = {}) {
  const q = [`pa=${encodeURIComponent(payment.upi_id)}`, `pn=${encodeURIComponent(payment.upi_name)}`, `cu=${payment.currency}`];
  if (amount) q.push(`am=${Number(amount).toFixed(2)}`);
  if (note) q.push(`tn=${encodeURIComponent(note)}`);
  return `upi://pay?${q.join('&')}`;
}

/** Shop's UPI QR + "Pay with UPI app" button for the advance (optional for the customer). */
export function UpiPay({ payment, amount, note, money, children }) {
  const [qr, setQr] = useState(null);
  const link = payment ? upiLink(payment, { amount, note }) : null;
  useEffect(() => {
    if (!link) return;
    QRCode.toDataURL(link, { margin: 1, width: 240 }).then(setQr).catch(() => setQr(null));
  }, [link]);
  if (!payment) return null;
  // Demo mode: the QR is shown for the look only; paying is impossible and clearly said so.
  if (payment.demo) {
    return (
      <section aria-labelledby="upi-title" className="space-y-3 rounded-2xl bg-white p-4 text-center ring-2 ring-amber-400">
        <h2 id="upi-title" className="text-lg font-bold">Pay the advance by UPI</h2>
        <p className="rounded-xl bg-amber-100 p-2 font-bold text-amber-950">DEMO – online payment is not active yet. Please do not pay here; the shop will tell you how to pay on WhatsApp.</p>
        <div className="relative mx-auto h-48 w-48">
          {qr && <img src={qr} alt="Demo UPI QR code (not for payment)" className="h-48 w-48 opacity-40" />}
          <span className="absolute inset-0 grid place-items-center text-3xl font-black tracking-widest text-amber-700" aria-hidden="true">DEMO</span>
        </div>
      </section>
    );
  }
  return (
    <section aria-labelledby="upi-title" className="space-y-3 rounded-2xl bg-white p-4 text-center ring-1 ring-ink/10">
      <h2 id="upi-title" className="text-lg font-bold">Pay the advance by UPI <span className="font-normal text-ink/60">(optional)</span></h2>
      {amount ? <p>Advance: <strong>{money(amount)}</strong></p> : <p className="text-sm text-ink/70">The shop will confirm the amount on WhatsApp.</p>}
      {qr && <img src={qr} alt={`UPI QR code for ${payment.upi_id}`} className="mx-auto h-48 w-48" />}
      <p className="text-sm">UPI ID: <strong className="select-all">{payment.upi_id}</strong></p>
      <a href={link} className="inline-block rounded-full bg-brand px-5 py-2 font-semibold text-white">Pay with UPI app</a>
      {children}
    </section>
  );
}
