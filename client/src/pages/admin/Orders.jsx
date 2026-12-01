import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { adminApi } from '../../lib/adminApi.js';
import { useAdmin } from './AdminShell.jsx';
import { useShopData } from '../../context/ShopData.jsx';
import { ReceiptBadge, StatusBadge, statusText } from '../../components/StatusBadge.jsx';
import { useGridKeys } from '../../hooks/useGridKeys.js';
import { dateLong, time12, weightLabel } from '../../lib/format.js';
import { addDays, shopToday } from '../../lib/shopTime.js';
import { inputCls } from '../../components/order/ui.jsx';

const STATUSES = ['PENDING', 'CONFIRMED', 'READY', 'DELIVERED', 'CANCELLED', 'REBOOKED'];

/** Order list with filters (status, type, dates, search). Filters live in the URL. */
export default function Orders() {
  const { run } = useAdmin();
  const { shop, menu, money } = useShopData();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [q, setQ] = useState(params.get('q') ?? '');
  const list = useRef(null);
  useGridKeys(list);

  const query = Object.fromEntries([...params.entries()].filter(([, v]) => v));
  const key = new URLSearchParams(query).toString();
  useEffect(() => {
    setError(null);
    run(() => adminApi.orders(query)).then(setData).catch((e) => setError(e.message));
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch) => {
    const next = { ...query, ...patch };
    if (!('page' in patch)) delete next.page;
    setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v)));
  };
  const today = shopToday(shop.utc_offset_minutes);
  const quick = [['Today', today, today], ['Tomorrow', addDays(today, 1), addDays(today, 1)], ['Next 7 days', today, addDays(today, 6)]];
  const total = data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : 0;
  const pages = data ? Math.ceil(data.total / data.per_page) : 1;
  const chip = (on) => `rounded-full px-3 py-1.5 text-sm font-semibold ${on ? 'bg-ink text-white' : 'bg-white ring-1 ring-ink/15'}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">Orders</h1>
        <a href="/api/admin/excel" className="rounded-full bg-brand px-4 py-2 text-sm font-semibold text-white">Download Excel</a>
      </div>

      <div role="group" aria-label="Status" className="flex flex-wrap gap-2">
        <button type="button" className={chip(!query.status)} onClick={() => set({ status: '' })}>All {data && `(${total})`}</button>
        {STATUSES.map((s) => (
          <button key={s} type="button" className={chip(query.status === s)} onClick={() => set({ status: s })}>
            {statusText(s)} {data && `(${data.counts[s]})`}
          </button>
        ))}
      </div>

      <div className="grid gap-3 rounded-2xl bg-white p-3 ring-1 ring-ink/10 sm:grid-cols-4">
        <form className="sm:col-span-2" onSubmit={(e) => { e.preventDefault(); set({ q: q.trim() }); }} role="search">
          <label htmlFor="admin-search" className="sr-only">Search</label>
          <input id="admin-search" className={inputCls()} placeholder="Search booking no, name or mobile" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <label className="text-sm">
          <span className="sr-only">Cake type</span>
          <select aria-label="Cake type" className={inputCls()} value={query.type ?? ''} onChange={(e) => set({ type: e.target.value })}>
            <option value="">All types</option>
            {menu.cake_types.map((t) => <option key={t.code} value={t.code}>{t.label}</option>)}
            <option value="CUSTOM">{menu.custom.label}</option>
          </select>
        </label>
        <select aria-label="Date is" className={inputCls()} value={query.date_field ?? 'delivery'} onChange={(e) => set({ date_field: e.target.value === 'delivery' ? '' : e.target.value })}>
          <option value="delivery">By delivery date</option>
          <option value="booked">By booking date</option>
        </select>
        <div className="flex flex-wrap items-center gap-2 sm:col-span-4">
          <label className="text-sm">From <input type="date" aria-label="From date" className="rounded-lg border border-ink/20 px-2 py-1" value={query.from ?? ''} onChange={(e) => set({ from: e.target.value })} /></label>
          <label className="text-sm">To <input type="date" aria-label="To date" className="rounded-lg border border-ink/20 px-2 py-1" value={query.to ?? ''} onChange={(e) => set({ to: e.target.value })} /></label>
          {quick.map(([label, from, to]) => (
            <button key={label} type="button" className={chip(query.from === from && query.to === to)} onClick={() => set({ from, to })}>{label}</button>
          ))}
          {(query.from || query.to || query.q || query.type) && (
            <button type="button" className="text-sm font-semibold text-brand" onClick={() => { setQ(''); setParams(query.status ? { status: query.status } : {}); }}>Clear filters</button>
          )}
        </div>
      </div>

      {error && <p role="alert" className="text-red-700">{error}</p>}
      {data && (
        <>
          <p className="text-sm text-ink/60">{data.total} order{data.total === 1 ? '' : 's'}</p>
          <ul ref={list} className="space-y-2">
            {data.orders.map((o) => (
              <li key={o.serial}>
                <Link to={`/admin/orders/${o.serial}`} data-nav-item
                  className="grid gap-1 rounded-2xl bg-white p-3 ring-1 ring-ink/10 hover:ring-brand focus-visible:outline-3 focus-visible:outline-brand sm:grid-cols-[1.2fr_1.5fr_1.3fr_auto] sm:items-center">
                  <span><strong>{o.serial}</strong><span className="block text-sm text-ink/70">{o.customer_name} · {o.mobile}</span></span>
                  <span className="text-sm">{o.cake_name}, {weightLabel(o.weight_kg)}<span className="block text-ink/60">{o.fulfilment === 'PICKUP' ? 'Pickup' : 'Delivery'}</span></span>
                  <span className="text-sm"><strong>{dateLong(o.delivery_date)}</strong>, {time12(o.delivery_time)}
                    <span className="block text-ink/60">{money(o.final_total ?? o.est_total)}{o.final_total == null ? ' (est.)' : ''}{o.advance_paid ? ' · advance paid' : ''}</span></span>
                  <span className="flex flex-wrap items-center gap-1 sm:flex-col sm:items-end">
                    <StatusBadge status={o.status} />
                    {o.receipt_state && o.receipt_state !== 'NOT_SENT' && <ReceiptBadge state={o.receipt_state} small />}
                  </span>
                </Link>
              </li>
            ))}
            {!data.orders.length && <li className="rounded-2xl bg-white p-6 text-center text-ink/60">No orders match.</li>}
          </ul>
          {pages > 1 && (
            <nav aria-label="Pages" className="flex items-center justify-center gap-3">
              <button type="button" disabled={data.page <= 1} onClick={() => set({ page: String(data.page - 1) })} className="rounded-full px-4 py-2 ring-1 ring-ink/15 disabled:opacity-40">Previous</button>
              <span>Page {data.page} of {pages}</span>
              <button type="button" disabled={data.page >= pages} onClick={() => set({ page: String(data.page + 1) })} className="rounded-full px-4 py-2 ring-1 ring-ink/15 disabled:opacity-40">Next</button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
