import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { NavBar } from '../../components/NavBar.jsx';
import { AuthError, adminApi } from '../../lib/adminApi.js';
import { useShopData } from '../../context/ShopData.jsx';

const AdminContext = createContext(null);
export const useAdmin = () => useContext(AdminContext);

/** Admin layout: login check, tabs, logout. A 401 anywhere sends the admin to the login page. */
export default function AdminShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const { shop, loading, error } = useShopData();
  const [me, setMe] = useState(null);
  const [pending, setPending] = useState(0);

  const toLogin = useCallback(() => {
    navigate(`/admin/login?next=${encodeURIComponent(location.pathname + location.search)}`, { replace: true });
  }, [navigate, location.pathname, location.search]);

  /** Run an admin API call; on an expired session go to the login page. */
  const run = useCallback(async (fn) => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof AuthError) toLogin();
      throw e;
    }
  }, [toLogin]);

  const refreshPending = useCallback(() => run(() => adminApi.requests()).then((r) => setPending(r.requests.length)).catch(() => {}), [run]);

  useEffect(() => {
    run(() => adminApi.me()).then(setMe).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (me) refreshPending();
  }, [me, location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  const logout = async () => {
    await adminApi.logout().catch(() => {});
    navigate('/admin/login', { replace: true });
  };

  const tab = ({ isActive }) => `rounded-full px-4 py-2 text-sm font-semibold ${isActive ? 'bg-brand text-white' : 'bg-white ring-1 ring-ink/15'}`;
  return (
    <div className="icecream-bg mx-auto min-h-dvh max-w-5xl">
      <NavBar homePath="/admin" title={`${shop?.short_name ?? ''} · Admin`} />
      {!me || loading || (error && !shop) ? (
        <p className="p-8 text-center text-ink/60">{error && !shop ? 'Could not load the shop.' : 'Loading…'}</p>
      ) : (
        <AdminContext.Provider value={{ me, run, refreshPending }}>
          <div className="flex flex-wrap items-center gap-2 px-4 pt-3 print:hidden">
            <NavLink to="/admin" end className={tab}>Orders</NavLink>
            <NavLink to="/admin/requests" className={tab}>
              Change requests {pending > 0 && <span className="ml-1 rounded-full bg-red-600 px-2 text-xs text-white" aria-label={`${pending} waiting`}>{pending}</span>}
            </NavLink>
            <NavLink to="/admin/menu" className={tab}>Menu</NavLink>
            <NavLink to="/admin/media" className={tab}>Media</NavLink>
            <NavLink to="/admin/settings" className={tab}>Settings</NavLink>
            <NavLink to="/admin/customers" className={tab}>Customers</NavLink>
            <span className="ml-auto text-sm text-ink/60">{me.user}</span>
            <button type="button" onClick={logout} className="rounded-full px-3 py-2 text-sm font-semibold ring-1 ring-ink/15">Log out</button>
          </div>
          <main className="p-4"><Outlet /></main>
        </AdminContext.Provider>
      )}
    </div>
  );
}
