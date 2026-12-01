// Admin login: one admin account from env vars, bcrypt password, JWT in an
// HttpOnly cookie. CSRF: the cookie is SameSite=Strict AND every non-GET admin
// request must carry an X-Requested-With header (a cross-site page cannot add it
// without a CORS preflight, which this server never allows).
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

export const COOKIE = 'shop_admin';
export const SESSION_HOURS = 12;
const COOKIE_PATH = '/api/admin';

/**
 * Read admin settings from env. ADMIN_PASSWORD_HASH may be a raw bcrypt hash ($2b$...)
 * or the same hash base64-encoded (no '$' signs, so Coolify/docker-compose can't mangle it).
 * Returns { enabled, user, hash, secret, secureCookie, problems[] }.
 */
export function loadAuthConfig(env = process.env) {
  const problems = [];
  const user = (env.ADMIN_USER ?? '').trim();
  let hash = (env.ADMIN_PASSWORD_HASH ?? '').trim();
  if (hash && !hash.startsWith('$2')) {
    const decoded = Buffer.from(hash, 'base64').toString('utf8');
    hash = decoded.startsWith('$2') ? decoded : '';
    if (!hash) problems.push('ADMIN_PASSWORD_HASH is not a bcrypt hash (create one with: npm run hash-password)');
  }
  if (hash && !/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash)) {
    problems.push('ADMIN_PASSWORD_HASH is not a valid bcrypt hash');
    hash = '';
  }
  const secret = env.JWT_SECRET ?? '';
  if (!user) problems.push('ADMIN_USER is not set');
  if (!hash && !problems.some((p) => p.startsWith('ADMIN_PASSWORD_HASH'))) problems.push('ADMIN_PASSWORD_HASH is not set (create one with: npm run hash-password)');
  if (secret.length < 32) problems.push('JWT_SECRET must be at least 32 characters (npm run hash-password prints one)');

  return {
    enabled: problems.length === 0,
    user,
    hash,
    secret,
    secureCookie: env.NODE_ENV === 'production',
    problems,
  };
}

// A real hash to compare against when the username is wrong, so both cases take the same time.
const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 12);

const sameText = (a, b) => {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
};

/** true when username + password match. Always does one bcrypt comparison. */
export async function checkLogin(auth, username, password) {
  if (typeof username !== 'string' || typeof password !== 'string' || password.length > 200) {
    await bcrypt.compare('x', DUMMY_HASH);
    return false;
  }
  const userOk = sameText(username.trim(), auth.user);
  const passOk = await bcrypt.compare(password, userOk ? auth.hash : DUMMY_HASH);
  return userOk && passOk;
}

export function issueToken(auth, now = Date.now()) {
  return jwt.sign({ sub: auth.user, role: 'admin', iat: Math.floor(now / 1000) }, auth.secret, {
    algorithm: 'HS256',
    expiresIn: `${SESSION_HOURS}h`,
  });
}

/** Payload if the token is valid for this admin, else null. */
export function verifyToken(auth, token) {
  try {
    const p = jwt.verify(token, auth.secret, { algorithms: ['HS256'] });
    return p.role === 'admin' && p.sub === auth.user ? p : null;
  } catch {
    return null;
  }
}

export function readCookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function setSessionCookie(res, auth, token) {
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: auth.secureCookie,
    path: COOKIE_PATH,
    maxAge: SESSION_HOURS * 3_600_000,
  });
}

export function clearSessionCookie(res, auth) {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: 'strict', secure: auth.secureCookie, path: COOKIE_PATH });
}

/** Non-GET requests must send X-Requested-With (CSRF guard, see top of file). */
export function requireAjaxHeader(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.get('X-Requested-With')) return next();
  res.status(403).json({ error: 'Missing X-Requested-With header' });
}

export function requireAdmin(auth) {
  return (req, res, next) => {
    const payload = verifyToken(auth, readCookie(req, COOKIE) ?? '');
    if (!payload) return res.status(401).json({ error: 'Please log in' });
    req.admin = payload;
    next();
  };
}
