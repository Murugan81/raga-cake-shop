import { Link } from 'react-router';
import { useShopData } from '../context/ShopData.jsx';
import { Icon, WhatsAppIcon } from '../components/Icon.jsx';
import { telHref, whatsappHref } from '../components/ChatButtons.jsx';
import { SpinningCake } from '../components/SpinningCake.jsx';
import { WelcomeVideo } from '../components/WelcomeVideo.jsx';
import { hoursText, openDaysText } from '../lib/format.js';
import { NEW, READY, newArrivals, readyToday } from '../lib/sections.js';

// Ice-cream colours for the boxes, in turn (classes in index.css)
const TILES = ['tile-strawberry', 'tile-pista', 'tile-blueberry', 'tile-mango'];
const ICONS = ['🎂', '⭐', '🍰', '🧁'];

/** A colourful box that lifts, shines and squeezes when touched. */
function Tile({ to, tone, icon, title, sub, index, className = '', children }) {
  return (
    <Link to={to} onTouchStart={() => {}} /* lets iPhones show the :active squeeze */
      className={`tile ${tone} block rounded-2xl p-4 shadow-sm ring-1 ring-white/60 ${className}`} style={{ animationDelay: `${index * 0.08}s` }}>
      <span className="tile-icon mb-1 block text-3xl" aria-hidden="true">{icon}</span>
      <span className="block text-base font-extrabold">{title}</span>
      <span className="text-sm font-semibold text-ink/70">{sub}</span>
      {children}
    </Link>
  );
}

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
  const k = menu.cake_types.length; // boxes before Customize
  const fresh = newArrivals(menu.cakes).length;
  const ready = readyToday(menu.cakes).length;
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

      {shop.video && <WelcomeVideo video={shop.video} />}

      <Link to="/order" className="block rounded-2xl bg-brand p-5 text-center text-white shadow-md">
        <span className="block text-xl font-extrabold">Order a cake</span>
        <span className="text-sm text-white/90">Choose occasion, cake and delivery time</span>
      </Link>

      <section aria-labelledby="types-title">
        <h2 id="types-title" className="mb-3 text-lg font-extrabold text-brand-dark">Our cakes</h2>
        <div className="grid grid-cols-2 gap-3">
          {menu.cake_types.map((t, i) => (
            <Tile key={t.code} index={i} to={`/menu?type=${t.code}`} tone={TILES[i % TILES.length]} icon={ICONS[i % ICONS.length]}
              title={t.label} sub={`${t.weights.length} sizes`} />
          ))}
          <Tile index={k} to="/menu?type=CUSTOM" tone="tile-blueberry" icon="🎨" title={menu.custom.label} sub="Your own design" />
          <Tile index={k + 1} to={`/menu?type=${NEW}`} tone="tile-mango" icon="✨" title="New arrivals"
            sub={fresh ? `${fresh} new cake${fresh === 1 ? '' : 's'}` : 'Coming soon'} />
          {/* last box: centred when the row would be half empty */}
          <Tile index={k + 2} to={`/menu?type=${READY}`} tone="tile-ready" icon="🎉" title="Today ready cakes"
            sub={ready ? `${ready} cake${ready === 1 ? '' : 's'} ready now` : 'Book ahead today'}
            className={(k + 3) % 2 ? 'col-span-2 w-[calc(50%-0.375rem)] justify-self-center' : ''}>
            {ready > 0 && <span className="tile-live absolute right-3 top-3 h-3 w-3 rounded-full bg-green-600" aria-hidden="true" />}
          </Tile>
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
