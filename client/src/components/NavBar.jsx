import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router';
import { Icon } from './Icon.jsx';
import { useShopData } from '../context/ShopData.jsx';

// The app opens full-screen (no browser buttons), so it has its own:
// ← back, → forward, ↑ top of page, ↓ bottom of page, ⟳ refresh, home.
const MAX_KEY = 'nav-max-idx';

function readMax() {
  try {
    return Number(sessionStorage.getItem(MAX_KEY)) || 0;
  } catch {
    return 0;
  }
}

/** homePath: where ⌂ goes ('/' for customers, '/admin' in the admin panel). */
export function NavBar({ homePath = '/', title }) {
  const navigate = useNavigate();
  const location = useLocation();
  const navType = useNavigationType();
  const { shop } = useShopData();
  const idx = window.history.state?.idx ?? 0;
  const [maxIdx, setMaxIdx] = useState(readMax);

  // Forward is possible only after going back (a new page clears the forward history).
  useEffect(() => {
    const next = navType === 'PUSH' ? idx : Math.max(maxIdx, idx);
    if (next !== maxIdx) setMaxIdx(next);
    try {
      sessionStorage.setItem(MAX_KEY, String(next));
    } catch {
      /* private mode: forward button just stays available less often */
    }
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const btn = 'grid h-10 w-10 place-items-center rounded-full text-ink hover:bg-brand/10 active:bg-brand/20 disabled:opacity-30 disabled:hover:bg-transparent focus-visible:outline-2 focus-visible:outline-brand';

  return (
    <header className="sticky top-0 z-30 print:hidden border-b border-ink/10 bg-strawberry/95 backdrop-blur">
      <nav aria-label="Page navigation" className="flex items-center gap-0.5 px-1 py-1">
        <button type="button" className={btn} aria-label="Back" onClick={() => navigate(-1)} disabled={idx <= 0}>
          <Icon name="back" />
        </button>
        <button type="button" className={btn} aria-label="Forward" onClick={() => navigate(1)} disabled={idx >= maxIdx}>
          <Icon name="forward" />
        </button>
        <Link to={homePath} className="mx-1 min-w-0 flex-1 truncate text-center text-base font-bold text-brand">
          {title ?? shop?.short_name ?? ''}
        </Link>
        <button type="button" className={btn} aria-label="Scroll to top" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
          <Icon name="up" />
        </button>
        <button type="button" className={btn} aria-label="Scroll to bottom"
          onClick={() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })}>
          <Icon name="down" />
        </button>
        <button type="button" className={btn} aria-label="Refresh" onClick={() => window.location.reload()}>
          <Icon name="refresh" />
        </button>
        <button type="button" className={btn} aria-label="Home" onClick={() => navigate(homePath)} disabled={location.pathname === homePath}>
          <Icon name="home" />
        </button>
      </nav>
    </header>
  );
}
