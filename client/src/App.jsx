import { useEffect, useState } from 'react';

// Placeholder screen for Step 1 — confirms frontend, Tailwind and API are wired up.
export default function App() {
  const [health, setHealth] = useState(null);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setHealth({ status: 'down' }));
  }, []);

  return (
    <div className="mx-auto flex min-h-dvh max-w-[480px] flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-3xl font-bold text-brand">RAGA CAKE Shop</h1>
      <p>Open all days · 9:30 AM – 10:00 PM</p>
      <p className="text-sm opacity-70">
        API: {health ? `${health.status}${health.db ? ' · DB ok' : ''}` : 'checking…'}
      </p>
    </div>
  );
}
