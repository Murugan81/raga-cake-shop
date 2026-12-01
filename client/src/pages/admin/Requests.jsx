import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { adminApi } from '../../lib/adminApi.js';
import { useAdmin } from './AdminShell.jsx';
import { useShopData } from '../../context/ShopData.jsx';
import { RequestCard } from '../../components/admin/RequestCard.jsx';

export default function Requests() {
  const { run, refreshPending } = useAdmin();
  const { shop, menu } = useShopData();
  const navigate = useNavigate();
  const [list, setList] = useState(null);
  const load = () => run(() => adminApi.requests()).then((r) => setList(r.requests)).catch(() => setList([]));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-bold">Change requests</h1>
      {list?.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-ink/60">No requests waiting.</p>}
      {list?.map((r) => (
        <RequestCard key={r.id} request={r} offset={shop.utc_offset_minutes} menu={menu} showOrder
          onApprove={async (b) => { const o = await run(() => adminApi.approve(r.id, b)); refreshPending(); navigate(`/admin/orders/${o.serial}`); }}
          onReject={async (b) => { await run(() => adminApi.reject(r.id, b)); refreshPending(); load(); }} />
      ))}
    </div>
  );
}
