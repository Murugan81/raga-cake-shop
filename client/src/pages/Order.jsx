import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { useShopData } from '../context/ShopData.jsx';
import { api } from '../lib/api.js';
import {
  CUSTOM, activeSteps, firstIncomplete, loadDraft, clearDraft, saveDraft, saveLastOrder, stepErrors, stepForField, toPayload,
} from '../lib/order.js';
import { StepOccasion } from '../components/order/StepOccasion.jsx';
import { StepType } from '../components/order/StepType.jsx';
import { StepCake } from '../components/order/StepCake.jsx';
import { StepSize } from '../components/order/StepSize.jsx';
import { StepDetails } from '../components/order/StepDetails.jsx';
import { StepReview } from '../components/order/StepReview.jsx';
import { StepNav } from '../components/order/ui.jsx';

const SCREENS = { occasion: StepOccasion, type: StepType, cake: StepCake, size: StepSize, details: StepDetails, review: StepReview };

/** Booking flow (CLAUDE.md section 5). The step lives in the URL, so Back/Forward work. */
export default function Order() {
  const { shop, menu, money } = useShopData();
  const ctx = useMemo(() => ({ shop, menu }), [shop, menu]);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [draft, setDraft] = useState(() => prefill(loadDraft(), params, menu));
  const [photos, setPhotos] = useState([]);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [busy, setBusy] = useState(false);
  const top = useRef(null);
  const pendingErrors = useRef(null); // server errors to show once we're on the right step

  const steps = activeSteps(draft);
  const wanted = params.get('step');
  const allowed = firstIncomplete(draft, ctx);
  const allowedIdx = steps.findIndex((s) => s.id === allowed);
  const wantedIdx = steps.findIndex((s) => s.id === wanted);
  // Can't skip ahead past an unfinished step
  const step = wantedIdx === -1 ? steps[0].id : wantedIdx > allowedIdx ? allowed : wanted;
  const idx = steps.findIndex((s) => s.id === step);

  useEffect(() => {
    if (step !== wanted) setParams({ step }, { replace: true });
  }, [step, wanted, setParams]);
  useEffect(() => {
    saveDraft(draft);
  }, [draft]);
  useEffect(() => {
    setErrors(pendingErrors.current ?? {});
    pendingErrors.current = null;
    top.current?.focus();
  }, [step]);

  const update = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors((e) => {
      const keys = Object.keys(patch);
      return Object.fromEntries(Object.entries(e).filter(([k]) => !keys.some((p) => k === p || k.startsWith(`${p}.`))));
    });
  };
  const go = (id) => setParams({ step: id });

  // Tapping an option on a one-choice step moves on by itself (after a short pause to show the tick).
  const [autoNext, setAutoNext] = useState(0);
  const choose = (patch) => {
    update(patch);
    setAutoNext((n) => n + 1);
  };
  const stepHref = (id) => `/order?step=${id}`;

  const next = async () => {
    if (step !== 'review') {
      const e = stepErrors(step, draft, ctx);
      if (Object.keys(e).length) return setErrors(e);
      const after = steps[idx + 1].id;
      const first = firstIncomplete(draft, ctx);
      // jump straight to the first unfinished step after this one (e.g. cake chosen from the menu)
      return go(steps.findIndex((s) => s.id === first) > idx ? first : after);
    }
    setBusy(true);
    setSubmitError(null);
    try {
      const order = await api.createOrder(toPayload(draft), draft.cake_type === CUSTOM ? photos : []);
      saveLastOrder(order);
      clearDraft();
      navigate('/order/thanks', { replace: true });
    } catch (err) {
      const fields = err.data?.fields ?? {};
      const names = Object.keys(fields);
      if (names.length) {
        const target = stepForField(names[0]);
        if (target === step) setErrors(fields);
        else {
          pendingErrors.current = fields;
          go(target);
        }
      }
      setSubmitError(err.status === 429 ? err.message : names.length ? 'Please check the highlighted fields.' : err.message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!autoNext) return undefined;
    const t = setTimeout(() => next(), 350);
    return () => clearTimeout(t);
  }, [autoNext]); // eslint-disable-line react-hooks/exhaustive-deps

  const Screen = SCREENS[step];
  return (
    <div className="p-4">
      <h1 ref={top} tabIndex={-1} className="text-2xl font-bold outline-none">Order a cake</h1>
      <ol aria-label="Steps" className="my-3 flex gap-1">
        {steps.map((s, i) => (
          <li key={s.id} className={`h-1.5 flex-1 rounded-full ${i <= idx ? 'bg-brand' : 'bg-ink/15'}`}>
            <span className="sr-only">{s.title}{i === idx ? ' (current step)' : i < idx ? ' (done)' : ''}</span>
          </li>
        ))}
      </ol>
      <p className="mb-4 text-sm text-ink/60">Step {idx + 1} of {steps.length}: {steps[idx].title}</p>
      {submitError && step !== 'review' && <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 font-medium text-red-800">{submitError}</p>}
      <Screen draft={draft} update={update} choose={choose} errors={errors} shop={shop} menu={menu} money={money}
        photos={photos} setPhotos={setPhotos} stepHref={stepHref} error={submitError} />
      <StepNav onBack={idx > 0 ? () => go(steps[idx - 1].id) : null} onNext={next} busy={busy}
        nextLabel={step === 'review' ? 'Confirm booking' : 'Next'} />
    </div>
  );
}

/** Start from the menu: /order?cake=12 or /order?type=CUSTOM */
function prefill(d, params, menu) {
  const cakeId = Number(params.get('cake'));
  const cake = menu.cakes.find((c) => c.id === cakeId);
  if (cake && d.cake_id !== cake.id) return { ...d, cake_type: cake.type, cake_id: cake.id, weight_kg: null, delivery_date: '', delivery_time: '' };
  if (params.get('type') === CUSTOM && d.cake_type !== CUSTOM) return { ...d, cake_type: CUSTOM, cake_id: null, weight_kg: menu.custom.min_kg, delivery_date: '', delivery_time: '' };
  return d;
}
