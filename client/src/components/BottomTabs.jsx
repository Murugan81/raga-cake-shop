import { NavLink } from 'react-router';
import { Icon } from './Icon.jsx';

const TABS = [
  { to: '/', label: 'Home', icon: 'home', end: true },
  { to: '/menu', label: 'Menu', icon: 'cake' },
  { to: '/order', label: 'Order', icon: 'menu' },
  { to: '/track', label: 'Track', icon: 'search' },
  { to: '/contact', label: 'Contact', icon: 'info' },
];

// App-style bottom tab bar (phones and PC: the app is one centred column).
export function BottomTabs() {
  return (
    <nav aria-label="Main" className="sticky bottom-0 z-30 print:hidden border-t border-ink/10 bg-pista/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className="grid grid-cols-5">
        {TABS.map((t) => (
          <li key={t.to}>
            <NavLink to={t.to} end={t.end}
              className={({ isActive }) => `flex flex-col items-center gap-0.5 py-2 text-xs ${isActive ? 'font-extrabold text-brand-dark' : 'font-semibold text-ink/70 hover:text-ink'}`}>
              <Icon name={t.icon} size={22} />
              {t.label}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
