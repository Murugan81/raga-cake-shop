import { useRef, useState } from 'react';

/**
 * The shop's welcome video (uploaded in Admin -> Media). Phones only allow a video to
 * start by itself when it is silent, so it plays muted; one tap restarts it with sound.
 * With "reduce motion" it doesn't start by itself.
 */
export function WelcomeVideo({ video }) {
  const ref = useRef(null);
  const [sound, setSound] = useState(false);
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const withSound = () => {
    const v = ref.current;
    if (!v) return;
    v.muted = false;
    v.currentTime = 0;
    v.play?.()?.catch?.(() => {});
    setSound(true);
  };

  return (
    <section aria-labelledby="welcome-video-title" className="overflow-hidden rounded-3xl bg-white/70 shadow ring-1 ring-white">
      <h2 id="welcome-video-title" className="px-4 pt-3 text-center text-lg font-extrabold text-brand-dark">{video.title || 'A warm welcome'}</h2>
      <div className="relative mt-2">
        <video ref={ref} src={video.src} className="block max-h-[70vh] w-full bg-black object-contain" playsInline loop={!sound}
          muted={!sound} autoPlay={!reduced} preload="metadata" controls={sound} onEnded={() => setSound(false)} />
        {!sound && (
          <button type="button" onClick={withSound}
            className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-brand px-5 py-2.5 font-bold text-white shadow-lg transition active:scale-95">
            🔊 Tap to hear the welcome
          </button>
        )}
      </div>
    </section>
  );
}
