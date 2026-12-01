import { useEffect, useMemo, useRef, useState } from 'react';
import { Choice, Field, FieldError, inputCls, toneBg } from './ui.jsx';
import { ReadyBadge } from '../ReadyBadge.jsx';
import { CakeImage } from '../CakeImage.jsx';
import { useGridKeys } from '../../hooks/useGridKeys.js';
import { CUSTOM, selectedCake } from '../../lib/order.js';
import { weightLabel } from '../../lib/format.js';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function StepSize(props) {
  return props.draft.cake_type === CUSTOM ? <CustomForm {...props} /> : <WeightPicker {...props} />;
}

function WeightPicker({ draft, update, errors, menu, money }) {
  const list = useRef(null);
  useGridKeys(list);
  const cake = selectedCake(draft, menu);
  return (
    <section aria-labelledby="size-title" className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="w-20 shrink-0 overflow-hidden rounded-xl"><CakeImage src={cake.photo} name={cake.name} /></div>
        <div>
          <h2 id="size-title" className="text-xl font-bold">How big?</h2>
          <p className="text-ink/70">{cake.name}</p>
        </div>
      </div>
      <div ref={list} className="grid gap-3" role="group" aria-label="Weight">
        {cake.prices.map((p, i) => (
          <Choice key={p.weight_kg} tone={i} selected={draft.weight_kg === p.weight_kg}
            onClick={() => update(draft.weight_kg === p.weight_kg ? {} : { weight_kg: p.weight_kg, delivery_date: '', delivery_time: '' })}
            className="flex items-center justify-between gap-2">
            <span>
              <span className="block text-xl font-extrabold">{weightLabel(p.weight_kg)}</span>
              <ReadyBadge price={p} timing={menu.timing} />
            </span>
            <span className="text-xl font-extrabold text-brand-dark">{money(p.price)}</span>
          </Choice>
        ))}
      </div>
      <FieldError id="weight_kg-error" error={errors.weight_kg} />
    </section>
  );
}

function CustomForm({ draft, update, errors, menu, money, photos, setPhotos }) {
  const c = menu.custom;
  const custom = draft.custom;
  const setCustom = (patch) => update({ custom: { ...custom, ...patch } });
  const w = typeof draft.weight_kg === 'number' ? draft.weight_kg : c.min_kg;
  const [photoError, setPhotoError] = useState(null);
  const flavours = menu.cakes; // any Regular + Signature flavour can be mixed
  const previews = useMemo(() => photos.map((f) => ({ f, url: URL.createObjectURL(f) })), [photos]);
  useEffect(() => () => previews.forEach((p) => URL.revokeObjectURL(p.url)), [previews]);

  const setWeight = (kg) => update({ weight_kg: Math.min(c.max_kg, Math.max(c.min_kg, Math.round(kg / c.step_kg) * c.step_kg)) });
  const toggleFlavour = (id) => {
    const has = custom.flavour_ids.includes(id);
    if (!has && custom.flavour_ids.length >= c.max_flavours) return;
    setCustom({ flavour_ids: has ? custom.flavour_ids.filter((x) => x !== id) : [...custom.flavour_ids, id] });
  };
  const addPhotos = (files) => {
    setPhotoError(null);
    const list = [...files];
    const bad = list.find((f) => !PHOTO_TYPES.includes(f.type));
    if (bad) return setPhotoError('Photos must be JPG, PNG or WebP images');
    const big = list.find((f) => f.size > c.max_photo_mb * 1024 * 1024);
    if (big) return setPhotoError(`Each photo must be ${c.max_photo_mb} MB or less`);
    if (photos.length + list.length > c.max_photos) return setPhotoError(`Up to ${c.max_photos} photos`);
    setPhotos([...photos, ...list]);
  };

  return (
    <section aria-labelledby="custom-title" className="space-y-5">
      {c.image && <img src={c.image} alt="" className="aspect-video w-full rounded-2xl object-cover" />}
      <h2 id="custom-title" className="text-xl font-bold">Design your {c.label.toLowerCase()}</h2>

      <div>
        <span id="kg-label" className="mb-1 block font-semibold">Weight</span>
        <div className="flex items-center gap-3" role="group" aria-labelledby="kg-label">
          <button type="button" aria-label="Less weight" onClick={() => setWeight(w - c.step_kg)} disabled={w <= c.min_kg}
            className="grid h-12 w-12 place-items-center rounded-full bg-white text-2xl font-bold ring-1 ring-ink/20 disabled:opacity-40">−</button>
          <output aria-live="polite" className="min-w-24 text-center text-2xl font-bold">{weightLabel(w)}</output>
          <button type="button" aria-label="More weight" onClick={() => setWeight(w + c.step_kg)} disabled={w >= c.max_kg}
            className="grid h-12 w-12 place-items-center rounded-full bg-white text-2xl font-bold ring-1 ring-ink/20 disabled:opacity-40">+</button>
          <span className="ml-auto text-right">
            <span className="block text-xs text-ink/60">{money(c.price_per_kg)} / kg</span>
            <span className="text-2xl font-bold text-brand" data-testid="custom-price">{money(Math.round(w * c.price_per_kg))}</span>
          </span>
        </div>
        <FieldError id="weight_kg-error" error={errors.weight_kg} />
      </div>

      <fieldset>
        <legend className="mb-1 font-semibold">Flavours <span className="font-normal text-ink/60">(mix up to {c.max_flavours})</span></legend>
        <div className="flex flex-wrap gap-2">
          {flavours.map((f, i) => {
            const on = custom.flavour_ids.includes(f.id);
            return (
              <button key={f.id} type="button" aria-pressed={on} onClick={() => toggleFlavour(f.id)}
                className={`rounded-full px-3 py-1.5 text-sm font-bold ${on ? 'bg-brand text-white shadow' : `${toneBg(i)} ring-1 ring-ink/20`}`}>
                {f.name}
              </button>
            );
          })}
        </div>
        <FieldError id="flavours-error" error={errors['custom.flavour_ids']} />
      </fieldset>

      <Field id="design" label="Design you want" error={errors['custom.design']} hint="Shape, decoration, characters, anything you have in mind">
        <textarea id="design" rows={3} maxLength={500} className={inputCls(errors['custom.design'])} value={custom.design}
          onChange={(e) => setCustom({ design: e.target.value })} />
      </Field>
      <Field id="theme" label="Theme / colours" optional error={errors['custom.theme']}>
        <input id="theme" maxLength={200} className={inputCls(errors['custom.theme'])} value={custom.theme} onChange={(e) => setCustom({ theme: e.target.value })} />
      </Field>

      <fieldset>
        <legend className="mb-1 font-semibold">Tiers</legend>
        <div className="flex gap-2">
          {[1, 2, 3].map((t) => (
            <button key={t} type="button" aria-pressed={custom.tiers === t} onClick={() => setCustom({ tiers: t })}
              className={`h-12 flex-1 rounded-xl text-lg font-extrabold ${custom.tiers === t ? 'bg-brand text-white shadow' : `${toneBg(t)} ring-1 ring-ink/20`}`}>{t}</button>
          ))}
        </div>
      </fieldset>

      <label className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-ink/15">
        <input type="checkbox" className="h-5 w-5 accent-brand" checked={custom.eggless} onChange={(e) => setCustom({ eggless: e.target.checked })} />
        <span className="font-semibold">Eggless</span>
      </label>

      <div>
        <span className="mb-1 block font-semibold">Reference photos <span className="font-normal text-ink/60">(optional, up to {c.max_photos}, {c.max_photo_mb} MB each)</span></span>
        <div className="flex flex-wrap gap-2">
          {previews.map(({ f, url }, i) => (
            <div key={url} className="relative">
              <img src={url} alt={`Reference photo ${i + 1}`} className="h-20 w-20 rounded-xl object-cover" />
              <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos(photos.filter((p) => p !== f))}
                className="absolute -right-2 -top-2 grid h-7 w-7 place-items-center rounded-full bg-ink text-white">×</button>
            </div>
          ))}
          {photos.length < c.max_photos && (
            <label className="grid h-20 w-20 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-ink/30 text-3xl text-ink/50">
              +
              <input type="file" accept={PHOTO_TYPES.join(',')} multiple className="sr-only" aria-label="Add reference photos"
                onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
            </label>
          )}
        </div>
        <FieldError id="photos-error" error={photoError ?? errors.photos} />
        {photos.length > 0 && <p className="mt-1 text-xs text-ink/60">Photos are sent with your booking. If you refresh the page, please add them again.</p>}
      </div>

      <Field id="custom_notes" label="Notes" optional error={errors['custom.notes']}>
        <textarea id="custom_notes" rows={2} maxLength={500} className={inputCls(errors['custom.notes'])} value={custom.notes}
          onChange={(e) => setCustom({ notes: e.target.value })} />
      </Field>
    </section>
  );
}
