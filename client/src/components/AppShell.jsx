import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router';
import { NavBar } from './NavBar.jsx';
import { BottomTabs } from './BottomTabs.jsx';
import { ChatButtons } from './ChatButtons.jsx';
import { Footer } from './Footer.jsx';
import { MusicToggle } from './MusicToggle.jsx';
import { useShopData } from '../context/ShopData.jsx';

// Mobile-app layout: one centred column (max 480px) on every screen size.
export function AppShell() {
  const { pathname } = useLocation();
  const { error, loading, shop, reload } = useShopData();

  useEffect(() => {
    window.scrollTo(0, 0); // each new page starts at the top
  }, [pathname]);

  return (
    <div className="icecream-bg mx-auto flex min-h-dvh max-w-[480px] flex-col shadow-sm sm:my-0 sm:border-x sm:border-ink/10">
      <NavBar />
      <main id="main" className="flex-1">
        {error && !shop ? (
          <div role="alert" className="m-4 rounded-2xl bg-brand/10 p-4 text-center">
            <p className="font-semibold">Could not load the shop. Check your internet connection.</p>
            <button type="button" onClick={reload} className="mt-3 rounded-full bg-brand px-5 py-2 font-semibold text-white">Try again</button>
          </div>
        ) : loading && !shop ? (
          <p className="p-8 text-center text-ink/60">Loading…</p>
        ) : (
          <Outlet />
        )}
        <Footer />
      </main>
      <MusicToggle />
      {pathname !== '/' && <ChatButtons raised={pathname === '/order'} />}{/* the welcome screen has its own at the bottom */}
      <BottomTabs />
    </div>
  );
}
