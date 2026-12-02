import { Link } from 'react-router';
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
      <button type="button" onClick={() => window.dispatchEvent(new Event('show-intro'))}
        className="mt-3 block w-full text-xs font-semibold text-brand underline underline-offset-2">Watch the welcome again</button>
      <Link to="/admin/login" className="mt-3 inline-block text-xs font-semibold text-ink/50 underline underline-offset-2">Shop admin sign in</Link>
    </footer>
  );
}
