import { useShopData } from '../context/ShopData.jsx';
import { hoursText, openDaysText } from '../lib/format.js';

export function Footer() {
  const { shop } = useShopData();
  if (!shop) return null;
  return (
    <footer className="mt-8 print:hidden border-t border-ink/10 px-4 py-6 text-center text-sm text-ink/70">
      <p className="font-semibold text-ink">{shop.name}</p>
      <p>{shop.address}</p>
      <p>{openDaysText(shop.hours.open_days)} · {hoursText(shop.hours)}</p>
      <p>{shop.phone}</p>
    </footer>
  );
}
