import { Link } from 'react-router';
import { useShopData } from '../context/ShopData.jsx';
import { Icon, WhatsAppIcon } from '../components/Icon.jsx';
import { telHref, whatsappHref } from '../components/ChatButtons.jsx';
import { hoursText, openDaysText } from '../lib/format.js';

/** Welcome screen (CLAUDE.md section 5.1). */
export default function Home() {
  const { shop, menu } = useShopData();
  return (
    <div className="space-y-6 p-4">
      <section className="rounded-3xl bg-gradient-to-br from-brand to-brand-dark p-6 text-white shadow">
        {shop.logo && <img src={shop.logo} alt="" className="mb-3 h-16 w-16 rounded-2xl bg-white object-contain p-1" />}
        <p className="text-sm uppercase tracking-widest text-white/80">Welcome to</p>
        <h1 className="text-3xl font-bold leading-tight">{shop.name}</h1>
        <p className="mt-3 flex items-center gap-2 text-white/90">
          <Icon name="clock" size={18} />
          {openDaysText(shop.hours.open_days)} · {hoursText(shop.hours)}
        </p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <a href={whatsappHref(shop.whatsapp, 'Hello! ')} target="_blank" rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 rounded-full bg-whatsapp py-3 font-semibold">
            <WhatsAppIcon /> WhatsApp
          </a>
          <a href={telHref(shop.phone)} className="flex items-center justify-center gap-2 rounded-full bg-white py-3 font-semibold text-brand">
            <Icon name="phone" size={20} /> Call
          </a>
        </div>
      </section>

      <Link to="/order" className="block rounded-2xl bg-white p-5 text-center shadow-sm ring-1 ring-ink/10">
        <span className="block text-xl font-bold text-brand">Order a cake</span>
        <span className="text-sm text-ink/70">Choose occasion, cake and delivery time</span>
      </Link>

      <section aria-labelledby="types-title">
        <h2 id="types-title" className="mb-3 text-lg font-bold">Our cakes</h2>
        <div className="grid grid-cols-2 gap-3">
          {menu.cake_types.map((t) => (
            <Link key={t.code} to={`/menu?type=${t.code}`} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-ink/10">
              <span className="block font-semibold">{t.label}</span>
              <span className="text-sm text-ink/60">{t.weights.length} sizes</span>
            </Link>
          ))}
          <Link to="/menu?type=CUSTOM" className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-ink/10">
            <span className="block font-semibold">{menu.custom.label}</span>
            <span className="text-sm text-ink/60">Your own design</span>
          </Link>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 text-center text-sm font-semibold">
        <Link to="/track" className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-ink/10">Track / change order</Link>
        <Link to="/faq" className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-ink/10">Questions (FAQ)</Link>
      </div>
    </div>
  );
}
