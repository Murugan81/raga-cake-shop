import { Link } from 'react-router';
import { useShopData } from '../context/ShopData.jsx';
import { Icon, WhatsAppIcon } from '../components/Icon.jsx';
import { telHref, whatsappHref } from '../components/ChatButtons.jsx';
import { SpinningCake } from '../components/SpinningCake.jsx';
import { hoursText, openDaysText } from '../lib/format.js';

// Ice-cream colours for the cards, in turn
const TONES = ['bg-strawberry', 'bg-pista', 'bg-blueberry', 'bg-mango', 'bg-vanilla'];

/**
 * Shop name, letter by letter, with a shimmer. One block per line (config shop.welcome_lines);
 * the letters keep popping in one after another across the lines. Screen readers get the plain text.
 */
function AnimatedName({ lines }) {
  let n = 0; // letter counter across all lines, for the delays
  return (
    <h1 aria-label={lines.join(' ')} className="text-center text-4xl font-black leading-tight tracking-wide">
      {lines.map((line, l) => (
        <span key={l} aria-hidden="true" className="block">
          {line.split(' ').map((word, w) => (
            <span key={w} className="inline-block whitespace-nowrap px-1">
              {[...word].map((ch, i) => (
                <span key={i} className="shop-title-letter" style={{ animationDelay: `${n++ * 0.07}s, 0s` }}>{ch}</span>
              ))}
            </span>
          ))}
        </span>
      ))}
    </h1>
  );
}

/** Welcome screen (CLAUDE.md section 5.1). */
export default function Home() {
  const { shop, menu } = useShopData();
  return (
    <div className="space-y-6 p-4">
      <section className="rounded-3xl bg-white/70 p-5 shadow ring-1 ring-white backdrop-blur">
        {shop.logo && <img src={shop.logo} alt="" className="mx-auto mb-3 h-16 w-16 rounded-2xl bg-white object-contain p-1" />}
        <p className="text-center text-sm font-semibold uppercase tracking-widest text-brand-dark/80">Welcome to</p>
        <AnimatedName lines={shop.welcome_lines?.length ? shop.welcome_lines : [shop.name]} />
        <SpinningCake />
        <p className="mt-2 flex items-center justify-center gap-2 text-sm font-semibold text-ink/80">
          <Icon name="clock" size={18} />
          {openDaysText(shop.hours.open_days)} · {hoursText(shop.hours)}
        </p>
      </section>

      <Link to="/order" className="block rounded-2xl bg-brand p-5 text-center text-white shadow-md">
        <span className="block text-xl font-extrabold">Order a cake</span>
        <span className="text-sm text-white/90">Choose occasion, cake and delivery time</span>
      </Link>

      <section aria-labelledby="types-title">
        <h2 id="types-title" className="mb-3 text-lg font-extrabold text-brand-dark">Our cakes</h2>
        <div className="grid grid-cols-2 gap-3">
          {menu.cake_types.map((t, i) => (
            <Link key={t.code} to={`/menu?type=${t.code}`} className={`rounded-2xl p-4 shadow-sm ring-1 ring-ink/10 ${TONES[i % TONES.length]}`}>
              <span className="block font-bold">{t.label}</span>
              <span className="text-sm font-medium text-ink/70">{t.weights.length} sizes</span>
            </Link>
          ))}
          <Link to="/menu?type=CUSTOM" className={`rounded-2xl p-4 shadow-sm ring-1 ring-ink/10 ${TONES[menu.cake_types.length % TONES.length]}`}>
            <span className="block font-bold">{menu.custom.label}</span>
            <span className="text-sm font-medium text-ink/70">Your own design</span>
          </Link>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 text-center text-sm font-bold">
        <Link to="/track" className="rounded-2xl bg-blueberry p-3 shadow-sm ring-1 ring-ink/10">Track / change order</Link>
        <Link to="/faq" className="rounded-2xl bg-mango p-3 shadow-sm ring-1 ring-ink/10">Questions (FAQ)</Link>
      </div>

      <section aria-labelledby="contact-title" className="rounded-2xl bg-white/70 p-4 shadow-sm ring-1 ring-ink/10">
        <h2 id="contact-title" className="mb-3 text-center font-extrabold text-brand-dark">Any doubt? Talk to us</h2>
        <div className="grid grid-cols-2 gap-3">
          <a href={whatsappHref(shop.whatsapp, 'Hello! ')} target="_blank" rel="noopener noreferrer"
            className="flex items-center justify-center gap-2 rounded-full bg-whatsapp py-3 font-bold text-white">
            <WhatsAppIcon /> WhatsApp
          </a>
          <a href={telHref(shop.phone)} className="flex items-center justify-center gap-2 rounded-full bg-white py-3 font-bold text-brand ring-1 ring-brand/30">
            <Icon name="phone" size={20} /> Call
          </a>
        </div>
      </section>
    </div>
  );
}
