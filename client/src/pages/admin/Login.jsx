import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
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
  const [forgot, setForgot] = useState(false);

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
    <div className="icecream-bg flex min-h-dvh flex-col justify-center p-6">
      <div className="mx-auto w-full max-w-sm">
      <form onSubmit={submit} className="space-y-4 rounded-3xl bg-white p-6 shadow ring-1 ring-ink/10">
        <h1 className="text-center text-2xl font-bold text-brand">{shop?.name ?? ''}</h1>
        <p className="text-center text-lg font-bold">Admin sign in</p>
        <Field id="username" label="Username">
          <input id="username" autoComplete="username" required className={inputCls()} value={username} onChange={(e) => setUsername(e.target.value)} />
        </Field>
        <Field id="password" label="Password">
          <input id="password" type="password" autoComplete="current-password" required className={inputCls()} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <p role="alert" className="text-center font-medium text-red-700">{error}</p>}
        <button type="submit" disabled={busy} className="w-full rounded-full bg-brand py-3 font-semibold text-white disabled:opacity-60">
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
        <button type="button" aria-expanded={forgot} aria-controls="forgot-help" onClick={() => setForgot((v) => !v)}
          className="block w-full text-center text-sm font-bold text-brand underline underline-offset-2">
          Forgot password?
        </button>
        {forgot && (
          <div id="forgot-help" className="space-y-2 rounded-2xl bg-mango p-4 text-sm">
            <p className="font-bold">Reset the admin password</p>
            <p>For safety, the password can't be reset from this page. Ask the person who looks after the website to set a new one:</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>On the server, in the project folder, run <code className="rounded bg-white/70 px-1">npm run hash-password</code> and type the new password.</li>
              <li>In Coolify → the app → Environment Variables, replace <code className="rounded bg-white/70 px-1">ADMIN_PASSWORD_HASH</code> and <code className="rounded bg-white/70 px-1">JWT_SECRET</code> with the two printed lines.</li>
              <li>Click Redeploy, then log in with the new password. Orders and settings are not affected.</li>
            </ol>
            <p>Forgot the username? It's <code className="rounded bg-white/70 px-1">ADMIN_USER</code> in the same place.</p>
          </div>
        )}
      </form>
      <Link to="/" className="mt-4 block text-center text-sm font-semibold text-ink/70 underline underline-offset-2">← Back to the shop</Link>
      </div>
    </div>
  );
}
