import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { adminApi } from '../../lib/adminApi.js';
import { useAdmin } from './AdminShell.jsx';
import { useShopData } from '../../context/ShopData.jsx';
import { inputCls } from '../../components/order/ui.jsx';
import { shopDateTime } from '../../lib/shopTime.js';

/** Customers, built automatically from orders (one row per mobile number). */
export default function Customers() {
  const { run } = useAdmin();
  const { shop, money } = useShopData();
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  useEffect(() => {
    run(() => adminApi.customers(search)).then(setData).catch(() => {});
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Customers</h1>
        <a href="/api/admin/customers.xlsx" className="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white">Export to Excel</a>
      </div>
      <form role="search" onSubmit={(e) => { e.preventDefault(); setSearch(q.trim()); }}>
        <label htmlFor="cust-search" className="sr-only">Search customers</label>
        <input id="cust-search" className={inputCls()} placeholder="Search name or mobile" value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      {data && <p className="text-sm text-ink/60">{data.total} customer{data.total === 1 ? '' : 's'}</p>}
      <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-ink/10">
        <table className="w-full text-left text-sm">
          <thead className="bg-surface"><tr>
            <th className="p-3">Name</th><th className="p-3">Mobile</th><th className="p-3">Orders</th><th className="p-3">Last booking</th><th className="p-3">Delivered value</th>
          </tr></thead>
          <tbody>
            {data?.customers.map((c) => (
              <tr key={c.mobile} className="border-t border-ink/10">
                <td className="p-3 font-semibold">{c.name}</td>
                <td className="p-3"><a className="text-brand" href={`tel:${c.mobile}`}>{c.mobile}</a></td>
                <td className="p-3">{c.order_count}{c.active_orders !== c.order_count ? ` (${c.active_orders} active)` : ''}</td>
                <td className="p-3">{shopDateTime(c.last_booked_at, shop.utc_offset_minutes)} · <Link className="text-brand" to={`/admin/orders/${c.last_serial}`}>{c.last_serial}</Link></td>
                <td className="p-3">{money(c.delivered_value)}</td>
              </tr>
            ))}
            {data?.customers.length === 0 && <tr><td colSpan={5} className="p-6 text-center text-ink/60">No customers yet.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
