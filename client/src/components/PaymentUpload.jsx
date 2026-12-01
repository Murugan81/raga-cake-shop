import { useState } from 'react';
import { api } from '../lib/api.js';

/** Attach a screenshot of the UPI payment (authorised by the receipt link token). */
export function PaymentUpload({ serial, token, already = false }) {
  const [state, setState] = useState({ busy: false, done: already, error: null, message: null });
  const send = async (file) => {
    if (!file) return;
    setState({ busy: true, done: false, error: null, message: null });
    try {
      const r = await api.uploadPayment(serial, token, file);
      setState({ busy: false, done: true, error: null, message: r.message });
    } catch (e) {
      setState({ busy: false, done: false, error: e.message, message: null });
    }
  };
  return (
    <div className="space-y-1 text-left">
      <label className="block cursor-pointer rounded-full bg-white py-2.5 text-center font-semibold ring-1 ring-ink/20">
        {state.busy ? 'Uploading…' : state.done ? 'Replace payment screenshot' : 'Attach payment screenshot'}
        <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Attach payment screenshot"
          disabled={state.busy} onChange={(e) => { send(e.target.files[0]); e.target.value = ''; }} />
      </label>
      {state.message && <p role="status" className="text-center text-sm text-green-800">{state.message}</p>}
      {state.done && !state.message && <p className="text-center text-sm text-green-800">Screenshot received.</p>}
      {state.error && <p role="alert" className="text-center text-sm text-red-700">{state.error}</p>}
    </div>
  );
}
