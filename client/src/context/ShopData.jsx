import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { makeMoney } from '../lib/format.js';

// Loads the shop details (/api/shop) and menu (/api/menu) for the whole app, and loads them
// again when the customer comes back to the app, so new prices, cakes or a new video show up.
const STALE_MS = 30_000;
const ShopDataContext = createContext(null);

export function ShopDataProvider({ children }) {
  const [state, setState] = useState({ shop: null, menu: null, error: null, loading: true });
  const [musicArmed, setMusicArmed] = useState(false); // music may only start after a menu-cake tap

  const loadedAt = useRef(0);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const [shop, menu] = await Promise.all([api.shop(), api.menu()]);
      loadedAt.current = Date.now();
      setState({ shop, menu, error: null, loading: false });
    } catch (error) {
      setState((s) => ({ ...s, error, loading: false }));
    }
  }, []);

  useEffect(() => {
    load();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - loadedAt.current > STALE_MS) load();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [load]);

  const value = useMemo(() => ({
    ...state,
    reload: load,
    money: state.shop ? makeMoney(state.shop.currency_symbol, state.shop.language) : (n) => String(n),
    musicArmed,
    armMusic: () => setMusicArmed(true),
  }), [state, load, musicArmed]);

  return <ShopDataContext.Provider value={value}>{children}</ShopDataContext.Provider>;
}

export function useShopData() {
  const ctx = useContext(ShopDataContext);
  if (!ctx) throw new Error('useShopData must be used inside <ShopDataProvider>');
  return ctx;
}
