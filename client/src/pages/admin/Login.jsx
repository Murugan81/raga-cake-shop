import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { adminApi } from '../../lib/adminApi.js';
import { useShopData } from '../../context/ShopData.jsx';
import { Field, inputCls } from '../../components/order/ui.jsx';

export default function Login() {
  const { shop } = useShopData();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await adminApi.login(username.trim(), password);
      const next = params.get('next');
      navigate(next?.startsWith('/admin') ? next : '/admin', { replace: true }); // only ever back into the admin area
    } catch (err) {
      setError(err.message);
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center p-6">
      <form onSubmit={submit} className="space-y-4 rounded-3xl bg-white p-6 shadow ring-1 ring-ink/10">
        <h1 className="text-center text-2xl font-bold text-brand">{shop?.name ?? ''}</h1>
        <p className="text-center text-ink/70">Shop admin</p>
        <Field id="username" label="Username">
          <input id="username" autoComplete="username" required className={inputCls()} value={username} onChange={(e) => setUsername(e.target.value)} />
        </Field>
        <Field id="password" label="Password">
          <input id="password" type="password" autoComplete="current-password" required className={inputCls()} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-center font-medium text-red-700">{error}</p>}
        <button type="submit" disabled={busy} className="w-full rounded-full bg-brand py-3 font-semibold text-white disabled:opacity-60">
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </div>
  );
}
