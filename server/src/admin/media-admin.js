// Media tab (CLAUDE.md section 12): the owner reviews every picture and music track
// and can replace them by uploading her own files — no code change needed.
// Uploads live in DATA_DIR/media/uploads (persistent volume) and are served at /media/uploads/.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { getSettings, setSetting } from '../settings.js';
import { loadMedia } from '../shop-config.js';
import { OrderError } from '../orders/common.js';
import { sniffImage } from '../uploads.js';

export const MEDIA_DIR = path.join(config.dataDir, 'media');
const UPLOADS = path.join(MEDIA_DIR, 'uploads');
export const MAX_IMAGE_MB = 5;
export const MAX_MUSIC_MB = 6;
export const MAX_VIDEO_MB = 40;

/** MP4 / MOV (an 'ftyp' box at byte 4) or WebM (EBML header). Returns the file extension or null. */
export function sniffVideo(buf) {
  if (buf.length >= 12 && buf.toString('latin1', 4, 8) === 'ftyp') return buf.toString('latin1', 8, 10) === 'qt' ? 'mov' : 'mp4';
  if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return 'webm';
  return null;
}

/** MP3: ID3 tag, or an MPEG audio frame header. */
export function isMp3(buf) {
  if (buf.length >= 3 && buf.toString('latin1', 0, 3) === 'ID3') return true;
  return buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
}

function store(file, ext) {
  fs.mkdirSync(UPLOADS, { recursive: true });
  const name = `${crypto.randomBytes(12).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(UPLOADS, name), file.buffer, { flag: 'wx' });
  return `uploads/${name}`;
}

function text(v, max, field) {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v !== 'string' || v.trim().length > max) throw new OrderError(`${field}: up to ${max} characters`, { [field]: `Up to ${max} characters` });
  return v.trim();
}

function recordImage(db, slot, rel, { title, source, licence }) {
  db.prepare("UPDATE media_files SET active = 0 WHERE slot = ? AND kind = 'IMAGE'").run(slot);
  db.prepare("INSERT INTO media_files (kind, slot, file, title, source, licence) VALUES ('IMAGE', ?, ?, ?, ?, ?)")
    .run(slot, rel, title, source || 'Uploaded by the shop owner', licence || "Owner's own photo");
}

function checkImage(file) {
  if (!file) throw new OrderError('Choose an image', { file: 'Choose an image' });
  const ext = sniffImage(file.buffer);
  if (!ext) throw new OrderError('Photos must be JPG, PNG or WebP images', { file: 'JPG, PNG or WebP' });
  return ext;
}

export function mediaOverview(db) {
  const s = getSettings(db);
  const bundled = loadMedia();
  const uploads = db.prepare('SELECT * FROM media_files WHERE active = 1 ORDER BY id').all();
  return {
    cakes: db.prepare('SELECT id, name, type, photo, photo_is_stock, active FROM cakes ORDER BY sort_order, name').all()
      .map((c) => ({ ...c, photo_is_stock: !!c.photo_is_stock, active: !!c.active })),
    custom_hero: s.custom_cake.image || null,
    music: [
      ...bundled.music.map((m) => ({ id: null, src: `/media/${m.file}`, title: m.title ?? '', source: m.source ?? '', licence: m.licence ?? '', bundled: true })),
      ...uploads.filter((u) => u.kind === 'MUSIC').map((u) => ({ id: u.id, src: `/media/${u.file}`, title: u.title, source: u.source, licence: u.licence, bundled: false })),
    ],
    video: activeVideo(db),
    max_image_mb: MAX_IMAGE_MB,
    max_music_mb: MAX_MUSIC_MB,
    max_video_mb: MAX_VIDEO_MB,
  };
}

/** The welcome-screen video (one at a time), or null. */
export function activeVideo(db) {
  const v = db.prepare("SELECT * FROM media_files WHERE kind = 'VIDEO' AND active = 1 ORDER BY id DESC LIMIT 1").get();
  return v ? { id: v.id, src: `/media/${v.file}`, title: v.title } : null;
}

function dropVideos(db) {
  for (const old of db.prepare("SELECT * FROM media_files WHERE kind = 'VIDEO' AND active = 1").all()) {
    db.prepare('UPDATE media_files SET active = 0 WHERE id = ?').run(old.id);
    fs.rmSync(path.join(MEDIA_DIR, old.file), { force: true }); // big files: don't keep old ones
  }
}

/** Set (or replace) the welcome-screen video. MP4 is best: it plays on every phone. */
export function setWelcomeVideo(db, file, meta = {}) {
  if (!file) throw new OrderError('Choose a video file', { file: 'Choose a video file' });
  const ext = sniffVideo(file.buffer);
  if (!ext) throw new OrderError('The video must be an MP4, MOV or WebM file', { file: 'MP4, MOV or WebM' });
  const title = text(meta.title, 100, 'title');
  const rel = store(file, ext);
  db.transaction(() => {
    dropVideos(db);
    db.prepare("INSERT INTO media_files (kind, slot, file, title, source, licence) VALUES ('VIDEO', 'welcome-video', ?, ?, ?, ?)")
      .run(rel, title, text(meta.source, 200, 'source') || 'Uploaded by the shop owner', text(meta.licence, 200, 'licence') || "Owner's own video");
  })();
  return mediaOverview(db);
}

export function removeWelcomeVideo(db) {
  if (!activeVideo(db)) throw new OrderError('No video to remove', {}, {}, 404);
  db.transaction(() => dropVideos(db))();
  return mediaOverview(db);
}

/** Replace one cake's photo. */
export function replaceCakePhoto(db, cakeId, file, meta = {}) {
  const cake = Number.isInteger(cakeId) ? db.prepare('SELECT id, name FROM cakes WHERE id = ?').get(cakeId) : null;
  if (!cake) throw new OrderError('Cake not found', {}, {}, 404);
  const ext = checkImage(file);
  const m = { title: cake.name, source: text(meta.source, 200, 'source'), licence: text(meta.licence, 200, 'licence') };
  const rel = store(file, ext);
  db.transaction(() => {
    db.prepare("UPDATE cakes SET photo = ?, photo_is_stock = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(`/media/${rel}`, cake.id);
    recordImage(db, `cake:${cake.id}`, rel, m);
  })();
  return mediaOverview(db);
}

/** Replace the big Customize-cake picture. */
export function replaceCustomHero(db, file, meta = {}) {
  const ext = checkImage(file);
  const m = { title: 'Customize Cake (hero)', source: text(meta.source, 200, 'source'), licence: text(meta.licence, 200, 'licence') };
  const rel = store(file, ext);
  db.transaction(() => {
    setSetting(db, 'custom_cake', { ...getSettings(db).custom_cake, image: `/media/${rel}` });
    recordImage(db, 'custom-hero', rel, m);
  })();
  return mediaOverview(db);
}

/** Add a background-music track (MP3). Only royalty-free / licensed music (CLAUDE.md section 12). */
export function addMusic(db, file, meta = {}) {
  if (!file) throw new OrderError('Choose an MP3 file', { file: 'Choose an MP3 file' });
  if (!isMp3(file.buffer)) throw new OrderError('Music must be an MP3 file', { file: 'MP3 only' });
  const title = text(meta.title, 100, 'title');
  const source = text(meta.source, 200, 'source');
  const licence = text(meta.licence, 200, 'licence');
  if (!licence) throw new OrderError('Write the licence (e.g. "Pixabay Content License")', { licence: 'Required for music' });
  const rel = store(file, 'mp3');
  db.prepare("INSERT INTO media_files (kind, file, title, source, licence) VALUES ('MUSIC', ?, ?, ?, ?)").run(rel, title || file.originalname || 'Music', source, licence);
  return mediaOverview(db);
}

export function removeMusic(db, id) {
  const row = Number.isInteger(id) ? db.prepare("SELECT * FROM media_files WHERE id = ? AND kind = 'MUSIC' AND active = 1").get(id) : null;
  if (!row) throw new OrderError('Track not found', {}, {}, 404);
  db.prepare('UPDATE media_files SET active = 0 WHERE id = ?').run(id);
  fs.rmSync(path.join(MEDIA_DIR, row.file), { force: true });
  return mediaOverview(db);
}

/** Active music for the customer app: bundled (config/media.json) + uploaded. */
export function activeMusic(db) {
  return mediaOverview(db).music.map((m) => ({ src: m.src, title: m.title }));
}

/** Credits for every image and track in use (bundled + uploaded), as Markdown. */
export function creditsMarkdown(db, shopName) {
  const bundled = loadMedia();
  const uploads = db.prepare('SELECT * FROM media_files WHERE active = 1 ORDER BY kind, id').all();
  const inUse = new Set(db.prepare('SELECT photo FROM cakes').all().map((c) => c.photo).concat(getSettings(db).custom_cake.image));
  const row = (file, title, source, licence) => `| \`${file}\` | ${title} | ${source} | ${licence} |`;
  const lines = [`# Media credits – ${shopName}`, '', `Generated ${new Date().toISOString().slice(0, 10)}.`, '',
    '| File | What | Source | Licence |', '|---|---|---|---|'];
  for (const m of bundled.images) if (inUse.has(`/media/${m.file}`)) lines.push(row(`/media/${m.file}`, m.title ?? '', m.source ?? '', m.licence ?? ''));
  for (const m of bundled.music) lines.push(row(`/media/${m.file}`, m.title ?? '', m.source ?? '', m.licence ?? ''));
  for (const u of uploads) lines.push(row(`/media/${u.file}`, u.title, u.source, u.licence));
  return `${lines.join('\n')}\n`;
}
