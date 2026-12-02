import { useEffect, useRef, useState } from 'react';
import { SpinningCake } from './SpinningCake.jsx';
import { durationText } from '../lib/format.js';

const KEY = 'intro-seen-v1';

/** Has this device already seen the intro? (Storage can be blocked: then show it once per visit.) */
export function introSeen() {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}
export function markIntroSeen(seen = true) {
  try {
    if (seen) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch { /* private mode: fine */ }
}

const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * First-visit introduction, over the whole app column:
 *   page 1 - the shop's welcome video (when one is uploaded in Admin -> Media)
 *   page 2 - swipeable slides about the shop
 * then the normal home page. Skip is always there.
 */
export function Intro({ shop, menu, onDone }) {
  const [page, setPage] = useState(shop.video ? 'video' : 'slides');
  const done = () => {
    markIntroSeen();
    onDone();
  };

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden'; // no page scroll behind the intro
    return () => { document.body.style.overflow = prev; };
  }, []);

  return (
    <div role="dialog" aria-modal="true" aria-label={`Welcome to ${shop.name}`}
      className="fixed inset-0 z-50 mx-auto flex max-w-[480px] flex-col overflow-hidden bg-black">
      {page === 'video'
        ? <VideoPage video={shop.video} onNext={() => setPage('slides')} onSkip={done} />
        : <Slides shop={shop} menu={menu} onDone={done} />}
    </div>
  );
}

function SkipButton({ onClick, light }) {
  return (
    <button type="button" onClick={onClick}
      className={`absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 rounded-full px-4 py-1.5 text-sm font-bold backdrop-blur ${
        light ? 'bg-white/25 text-white' : 'bg-white/70 text-ink'}`}>
      Skip
    </button>
  );
}

/** Page 1: the welcome video, full screen. Plays silently (phones allow only that); one tap for sound. */
function VideoPage({ video, onNext, onSkip }) {
  const ref = useRef(null);
  const [sound, setSound] = useState(false);
  const withSound = () => {
    const v = ref.current;
    if (!v) return;
    v.muted = false;
    v.currentTime = 0;
    v.play?.()?.catch?.(() => {});
    setSound(true);
  };
  return (
    <section aria-label="Welcome video" className="relative flex flex-1 flex-col">
      <SkipButton onClick={onSkip} light />
      <video ref={ref} src={video.src} className="h-full w-full flex-1 object-contain" playsInline muted={!sound}
        autoPlay={!reducedMotion()} preload="auto" onEnded={onNext} controls={sound} aria-label={video.title || 'Welcome video'} />
      <div className="absolute inset-x-0 bottom-0 space-y-3 bg-gradient-to-t from-black/80 to-transparent p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-center">
        {video.title && <p className="text-xl font-extrabold text-white drop-shadow">{video.title}</p>}
        <div className="flex justify-center gap-3">
          {!sound && (
            <button type="button" onClick={withSound} className="rounded-full bg-white px-5 py-3 font-bold text-ink shadow-lg active:scale-95">
              🔊 Tap for sound
            </button>
          )}
          <button type="button" onClick={onNext} className="rounded-full bg-brand px-6 py-3 font-bold text-white shadow-lg active:scale-95">
            Next ›
          </button>
        </div>
      </div>
    </section>
  );
}

/** Page 2: introduction slides. Swipe, arrow keys, dots or Next. */
function Slides({ shop, menu, onDone }) {
  const types = menu.cake_types.map((t) => t.label);
  const slides = [
    { tone: 'from-strawberry to-vanilla', art: <SpinningCake />, title: `Welcome to ${shop.name}`,
      text: 'Fresh cakes for every celebration, baked with love.' },
    { tone: 'from-pista to-vanilla', icon: '🍰', title: 'Our cakes',
      text: `${[...types, menu.custom.label].join(', ')}. ${menu.cakes.length} cakes to choose from, or design your own.` },
    { tone: 'from-blueberry to-vanilla', icon: '📱', title: 'Order in 3 easy steps',
      list: ['Choose your cake and size', 'Pick a date and time', 'Send your booking to us on WhatsApp'] },
    { tone: 'from-mango to-vanilla', icon: '🎉', title: 'Ready when you are',
      text: `Pick up from the shop or get it delivered home. Some cakes are ready in about ${durationText(menu.timing.in_shop_ready_minutes)}. Track your order any time.` },
  ];
  const [i, setI] = useState(0);
  const last = i === slides.length - 1;
  const go = (n) => setI(Math.max(0, Math.min(slides.length - 1, n)));
  const start = useRef(null);
  const area = useRef(null);

  useEffect(() => {
    area.current?.focus();
  }, []);

  const onKey = (e) => {
    if (e.key === 'ArrowRight') go(i + 1);
    else if (e.key === 'ArrowLeft') go(i - 1);
    else if (e.key === 'Escape') onDone();
    else return;
    e.preventDefault();
  };

  return (
    <section ref={area} tabIndex={-1} onKeyDown={onKey} aria-roledescription="carousel" aria-label="Introduction"
      className="relative flex flex-1 flex-col bg-surface outline-none"
      onPointerDown={(e) => { start.current = e.clientX; }}
      onPointerUp={(e) => {
        if (start.current === null) return;
        const dx = e.clientX - start.current;
        start.current = null;
        if (Math.abs(dx) > 50) go(i + (dx < 0 ? 1 : -1));
      }}>
      <SkipButton onClick={onDone} />
      <div className="flex flex-1 transition-transform duration-500 ease-out" style={{ transform: `translateX(-${i * 100}%)` }}>
        {slides.map((s, n) => (
          <article key={s.title} aria-roledescription="slide" aria-label={`${n + 1} of ${slides.length}`} aria-hidden={n !== i}
            className={`flex w-full shrink-0 flex-col items-center justify-center gap-5 bg-gradient-to-b ${s.tone} px-8 text-center`}>
            {s.art ?? <span aria-hidden="true" className={`text-8xl ${n === i ? 'intro-icon' : ''}`}>{s.icon}</span>}
            <h2 className="text-3xl font-black text-brand-dark">{s.title}</h2>
            {s.text && <p className="max-w-xs text-lg font-semibold text-ink/80">{s.text}</p>}
            {s.list && (
              <ol className="space-y-2 text-left text-lg font-semibold">
                {s.list.map((l, k) => (
                  <li key={l} className="flex items-center gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand font-black text-white">{k + 1}</span>{l}
                  </li>
                ))}
              </ol>
            )}
          </article>
        ))}
      </div>
      <div className="space-y-4 bg-surface p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="flex justify-center gap-2" role="group" aria-label="Slides">
          {slides.map((s, n) => (
            <button key={s.title} type="button" aria-label={`Slide ${n + 1}: ${s.title}`} aria-current={n === i ? 'true' : undefined}
              onClick={() => go(n)} className={`h-2.5 rounded-full transition-all ${n === i ? 'w-8 bg-brand' : 'w-2.5 bg-ink/20'}`} />
          ))}
        </div>
        <div className="flex gap-3">
          {i > 0 && <button type="button" onClick={() => go(i - 1)} className="flex-1 rounded-full bg-white py-3 font-bold ring-1 ring-ink/20">Back</button>}
          <button type="button" onClick={() => (last ? onDone() : go(i + 1))}
            className="flex-[2] rounded-full bg-brand py-3 text-lg font-bold text-white shadow-md active:scale-95">
            {last ? 'Start ordering 🎂' : 'Next ›'}
          </button>
        </div>
      </div>
    </section>
  );
}
