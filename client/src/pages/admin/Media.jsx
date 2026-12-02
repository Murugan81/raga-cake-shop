import { useEffect, useState } from 'react';
import { adminApi } from '../../lib/adminApi.js';
import { useAdmin } from './AdminShell.jsx';
import { useShopData } from '../../context/ShopData.jsx';
import { CakeImage } from '../../components/CakeImage.jsx';
import { inputCls } from '../../components/order/ui.jsx';

const IMAGE_TYPES = 'image/jpeg,image/png,image/webp';

/** Media tab: review every picture and music track; replace them with the shop's own files. */
export default function Media() {
  const { run } = useAdmin();
  const { reload, menu } = useShopData();
  const [data, setData] = useState(null);
  const [msg, setMsg] = useState(null);
  const [videoTitle, setVideoTitle] = useState('');
  const load = () => run(() => adminApi.media()).then((d) => { setData(d); setVideoTitle(d.video?.title ?? ''); }).catch(() => {});
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** run an upload/remove, refresh this page and the customer app */
  const act = async (fn, ok) => {
    setMsg(null);
    try {
      setData(await run(fn));
      reload();
      setMsg({ ok: true, text: ok });
    } catch (e) {
      setMsg({ ok: false, text: e.message });
    }
  };

  if (!data) return <p className="p-6 text-center text-ink/60">Loading…</p>;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold">Media</h1>
          <p className="text-sm text-ink/70">Check every picture and music track. Replace any you don't like with your own (JPG, PNG or WebP photos up to {data.max_image_mb} MB).</p>
        </div>
        <a href="/api/admin/media/credits.md" className="rounded-full px-4 py-2 text-sm font-semibold ring-1 ring-ink/20">Download credits list</a>
      </div>
      {msg && <p role={msg.ok ? 'status' : 'alert'} className={`rounded-xl p-3 font-medium ${msg.ok ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-800'}`}>{msg.text}</p>}

      <section aria-labelledby="video-title" className="space-y-3">
        <h2 id="video-title" className="text-lg font-bold">Welcome video</h2>
        <p className="text-sm text-ink/70">Shown on the first page, under the cake. It plays silently by itself; customers tap once to hear it. Use MP4 from your phone camera, up to {data.max_video_mb} MB (about 30–60 seconds).</p>
        <div className="max-w-md space-y-2 overflow-hidden rounded-2xl bg-white p-2 ring-1 ring-ink/10">
          {data.video
            ? <video src={data.video.src} controls playsInline preload="metadata" aria-label="Current welcome video" className="w-full rounded-xl bg-black" />
            : <p className="p-4 text-center text-ink/60">No video yet.</p>}
          <label className="block text-sm font-semibold">Title shown above the video (optional)
            <input className={inputCls()} maxLength={100} placeholder="A warm welcome" value={videoTitle} onChange={(e) => setVideoTitle(e.target.value)} />
          </label>
          <FilePick label="Choose a welcome video" text={data.video ? 'Replace video' : 'Upload video'} accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm"
            onPick={(f) => act(() => adminApi.setVideo(f, { title: videoTitle }), 'Video saved. It is now on the first page.')} />
          {data.video && (
            <button type="button" className="w-full rounded-full py-1.5 text-sm font-semibold text-red-700 ring-1 ring-red-300"
              onClick={() => act(() => adminApi.removeVideo(), 'Video removed.')}>Remove video</button>
          )}
        </div>
      </section>

      <section aria-labelledby="photos-title" className="space-y-3">
        <h2 id="photos-title" className="text-lg font-bold">Cake pictures</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {data.cakes.map((c) => (
            <figure key={c.id} className="overflow-hidden rounded-2xl bg-white ring-1 ring-ink/10">
              <CakeImage src={c.photo} name={c.name} />
              <figcaption className="space-y-1 p-2">
                <span className="block font-semibold leading-tight">{c.name}{!c.active && <span className="text-ink/50"> (off)</span>}</span>
                <span className={`inline-block rounded-full px-2 text-[11px] font-semibold ${c.photo_is_stock ? 'bg-amber-100 text-amber-900' : 'bg-green-100 text-green-800'}`}>
                  {c.photo_is_stock ? 'Drawing / stock' : 'Shop photo'}
                </span>
                <FilePick label={`Replace photo of ${c.name}`} text="Replace photo" accept={IMAGE_TYPES}
                  onPick={(f) => act(() => adminApi.replaceCakePhoto(c.id, f), `New photo for ${c.name} saved.`)} />
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section aria-labelledby="hero-title" className="space-y-3">
        <h2 id="hero-title" className="text-lg font-bold">{menu.custom.label} picture</h2>
        <div className="max-w-md overflow-hidden rounded-2xl bg-white ring-1 ring-ink/10">
          {data.custom_hero && <img src={data.custom_hero} alt={`${menu.custom.label} picture`} className="aspect-video w-full object-cover" />}
          <div className="p-2">
            <FilePick label={`Replace the ${menu.custom.label} picture`} text="Replace picture" accept={IMAGE_TYPES}
              onPick={(f) => act(() => adminApi.replaceCustomHero(f), 'New picture saved.')} />
          </div>
        </div>
      </section>

      <section aria-labelledby="music-title" className="space-y-3">
        <h2 id="music-title" className="text-lg font-bold">Background music</h2>
        <p className="text-sm text-ink/70">Plays only after a customer taps a cake, never by itself, and always has a mute button. Use only royalty-free or licensed music (for example Pixabay Music) and write its licence.</p>
        {data.music.length === 0 && <p className="rounded-2xl bg-white p-4 text-ink/60 ring-1 ring-ink/10">No music yet. The music button stays hidden until you add a track.</p>}
        <ul className="space-y-2">
          {data.music.map((m) => (
            <li key={m.src} className="flex flex-wrap items-center gap-3 rounded-2xl bg-white p-3 ring-1 ring-ink/10">
              <span className="min-w-0 flex-1"><strong>{m.title || 'Untitled'}</strong><span className="block text-xs text-ink/60">{m.licence}{m.source ? ` · ${m.source}` : ''}</span></span>
              <audio controls preload="none" src={m.src} aria-label={`Play ${m.title}`} className="h-10" />
              {!m.bundled && (
                <button type="button" className="rounded-full px-3 py-1.5 text-sm font-semibold text-red-700 ring-1 ring-red-200"
                  onClick={() => act(() => adminApi.removeMusic(m.id), 'Track removed.')}>Remove</button>
              )}
            </li>
          ))}
        </ul>
        <AddMusic maxMb={data.max_music_mb} onAdd={(f, fields) => act(() => adminApi.addMusic(f, fields), 'Track added.')} />
      </section>
    </div>
  );
}

function FilePick({ label, text, accept, onPick }) {
  const [busy, setBusy] = useState(false);
  return (
    <label className="block cursor-pointer rounded-full py-1.5 text-center text-sm font-semibold ring-1 ring-ink/20 hover:bg-brand/5">
      {busy ? 'Uploading…' : text}
      <input type="file" accept={accept} className="sr-only" aria-label={label} disabled={busy}
        onChange={async (e) => {
          const f = e.target.files[0];
          e.target.value = '';
          if (!f) return;
          setBusy(true);
          await onPick(f);
          setBusy(false);
        }} />
    </label>
  );
}

function AddMusic({ maxMb, onAdd }) {
  const [v, setV] = useState({ title: '', source: '', licence: '' });
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  return (
    <form aria-label="Add music" className="space-y-2 rounded-2xl bg-white p-4 ring-1 ring-ink/10"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await onAdd(file, v);
        setBusy(false);
      }}>
      <h3 className="font-bold">Add a track (MP3, up to {maxMb} MB)</h3>
      <input type="file" accept="audio/mpeg,.mp3" aria-label="Music file" onChange={(e) => setFile(e.target.files[0] ?? null)} />
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="text-sm">Title<input className={inputCls()} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></label>
        <label className="text-sm">Source (link)<input className={inputCls()} value={v.source} onChange={(e) => setV({ ...v, source: e.target.value })} /></label>
        <label className="text-sm">Licence<input required className={inputCls()} placeholder="e.g. Pixabay Content License" value={v.licence} onChange={(e) => setV({ ...v, licence: e.target.value })} /></label>
      </div>
      <button type="submit" disabled={busy || !file} className="rounded-full bg-brand px-5 py-2 font-semibold text-white disabled:opacity-50">{busy ? 'Uploading…' : 'Add track'}</button>
    </form>
  );
}
