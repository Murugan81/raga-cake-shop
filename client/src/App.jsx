import { useEffect, useState } from 'react';

const time12 = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const days = (d) => (d.length === 7 ? 'Open all days' : `Open ${d.map((x) => x[0].toUpperCase() + x.slice(1)).join(', ')}`);

// Placeholder screen — confirms frontend, Tailwind, theme and API are wired up.
// All shop details come from /api/shop (config/shop.config.json).
export default function App() {
  const [shop, setShop] = useState(null);
  const [health, setHealth] = useState(null);

  useEffect(() => {
    fetch('/api/shop').then((r) => r.json()).then(setShop).catch(() => setShop(false));
    fetch('/api/health').then((r) => r.json()).then(setHealth).catch(() => setHealth({ status: 'down' }));
  }, []);

  return (
    <div className="mx-auto flex min-h-dvh max-w-[480px] flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-3xl font-bold text-brand">{shop ? shop.name : shop === false ? 'Offline' : '…'}</h1>
      {shop && (
        <p>
          {days(shop.hours.open_days)} · {time12(shop.hours.open_time)} – {time12(shop.hours.close_time)}
        </p>
      )}
      <p className="text-sm opacity-70">
        API: {health ? `${health.status}${health.db ? ' · DB ok' : ''}` : 'checking…'}
      </p>
    </div>
  );
}
