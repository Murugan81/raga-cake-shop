import { useEffect, useRef, useState } from 'react';
import { Icon } from './Icon.jsx';
import { useShopData } from '../context/ShopData.jsx';

// Phase 2 hook — background music (CLAUDE.md section 10):
// never autoplays; may start only after the customer taps a menu cake; always has mute.
// Hidden until config/media.json lists a licensed track.
export function MusicToggle() {
  const { shop, musicArmed } = useShopData();
  const audio = useRef(null);
  const [playing, setPlaying] = useState(false);
  const track = shop?.music?.[0];

  useEffect(() => () => audio.current?.pause(), []);
  if (!track || !musicArmed) return null;

  const toggle = async () => {
    if (!audio.current) {
      audio.current = new Audio(track.src);
      audio.current.loop = true;
      audio.current.volume = 0.35;
    }
    if (playing) {
      audio.current.pause();
      setPlaying(false);
    } else {
      try {
        await audio.current.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  };

  return (
    <button type="button" onClick={toggle} aria-pressed={playing} aria-label={playing ? 'Mute music' : 'Play music'}
      className="sticky bottom-36 z-20 ml-3 grid h-10 w-10 place-items-center rounded-full bg-surface text-brand shadow ring-1 ring-ink/10">
      <Icon name={playing ? 'mute' : 'music'} size={20} />
    </button>
  );
}
