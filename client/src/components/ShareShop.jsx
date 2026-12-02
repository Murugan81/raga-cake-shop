import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { WhatsAppIcon } from './Icon.jsx';

/** QR code of this website + download and share buttons, so the shop can pass the link on. */
export function ShareShop({ name }) {
  const url = window.location.origin;
  const [qr, setQr] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    // high error correction: still scans when printed small
    QRCode.toDataURL(url, { errorCorrectionLevel: 'H', margin: 2, width: 600 }).then(setQr).catch(() => setQr(null));
  }, [url]);

  const text = `Order cakes from ${name}: ${url}`;
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: name, text: `Order cakes from ${name}`, url }); } catch { /* closed */ }
      return;
    }
    await navigator.clipboard?.writeText(url);
    setCopied(true);
  };

  return (
    <section aria-labelledby="share-title" className="space-y-3 rounded-3xl bg-white p-5 text-center shadow-sm ring-1 ring-ink/10">
      <h2 id="share-title" className="text-lg font-extrabold text-brand-dark">Share our shop</h2>
      <p className="text-sm text-ink/70">Scan this QR code with a phone camera to open our website.</p>
      {qr && <img src={qr} alt={`QR code for ${url}`} className="mx-auto h-56 w-56 rounded-2xl ring-4 ring-strawberry" />}
      <p className="break-all text-sm font-bold">{url.replace(/^https?:\/\//, '')}</p>
      <div className="grid grid-cols-2 gap-2">
        <a href={qr ?? undefined} download="shop-qr.png" aria-disabled={!qr}
          className="rounded-full bg-brand py-2.5 text-sm font-bold text-white">Download QR</a>
        <button type="button" onClick={share} className="rounded-full bg-mango py-2.5 text-sm font-bold">{copied ? 'Link copied' : 'Share link'}</button>
      </div>
      <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer"
        className="flex items-center justify-center gap-2 rounded-full bg-whatsapp py-2.5 text-sm font-bold text-white">
        <WhatsAppIcon /> Send link on WhatsApp
      </a>
    </section>
  );
}
