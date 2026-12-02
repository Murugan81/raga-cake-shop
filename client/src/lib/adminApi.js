// Admin API calls. Session = HttpOnly cookie set by /api/admin/login.
// Every call sends X-Requested-With (the server's CSRF guard for admin actions).
import { ApiError } from './api.js';

export class AuthError extends ApiError {}

async function call(method, url, body) {
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: { 'X-Requested-With': 'shop-admin', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* not JSON */
  }
  if (res.status === 401) throw new AuthError(data?.error ?? 'Please log in', 401, data);
  if (!res.ok) throw new ApiError(data?.error ?? 'Something went wrong', res.status, data);
  return data;
}

/** multipart upload (field "file" + text fields) */
async function upload(url, file, fields = {}) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v) fd.set(k, v);
  fd.append('file', file, file.name);
  const res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'X-Requested-With': 'shop-admin' }, body: fd });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* not JSON */
  }
  if (res.status === 401) throw new AuthError(data?.error ?? 'Please log in', 401, data);
  if (!res.ok) throw new ApiError(data?.error ?? 'Upload failed', res.status, data);
  return data;
}

const enc = encodeURIComponent;
export const adminApi = {
  login: (username, password) => call('POST', '/api/admin/login', { username, password }),
  logout: () => call('POST', '/api/admin/logout', {}),
  me: () => call('GET', '/api/admin/me'),
  orders: (query) => call('GET', `/api/admin/orders?${new URLSearchParams(query)}`),
  order: (serial) => call('GET', `/api/admin/orders/${enc(serial)}`),
  edit: (serial, changes) => call('PATCH', `/api/admin/orders/${enc(serial)}`, changes),
  confirm: (serial, body) => call('POST', `/api/admin/orders/${enc(serial)}/confirm`, body),
  status: (serial, status) => call('POST', `/api/admin/orders/${enc(serial)}/status`, { status }),
  cancel: (serial, body) => call('POST', `/api/admin/orders/${enc(serial)}/cancel`, body),
  receiptMark: (serial, mark) => call('POST', `/api/admin/orders/${enc(serial)}/receipt`, { mark }),
  rebook: (serial, changes) => call('POST', `/api/admin/orders/${enc(serial)}/rebook`, { changes }),
  menu: () => call('GET', '/api/admin/menu'),
  createCake: (body) => call('POST', '/api/admin/cakes', body),
  updateCake: (id, body) => call('PATCH', `/api/admin/cakes/${id}`, body),
  setStock: (body) => call('PUT', '/api/admin/stock', body),
  settings: () => call('GET', '/api/admin/settings'),
  updateSettings: (changes) => call('PATCH', '/api/admin/settings', changes),
  customers: (q = '') => call('GET', `/api/admin/customers?${new URLSearchParams(q ? { q } : {})}`),
  media: () => call('GET', '/api/admin/media'),
  replaceCakePhoto: (id, file, fields) => upload(`/api/admin/media/cakes/${id}`, file, fields),
  replaceCustomHero: (file, fields) => upload('/api/admin/media/custom-hero', file, fields),
  addMusic: (file, fields) => upload('/api/admin/media/music', file, fields),
  removeMusic: (id) => call('DELETE', `/api/admin/media/music/${id}`),
  setVideo: (file, fields) => upload('/api/admin/media/video', file, fields),
  removeVideo: () => call('DELETE', '/api/admin/media/video'),
  requests: (status = 'PENDING') => call('GET', `/api/admin/change-requests?status=${enc(status)}`),
  approve: (id, body) => call('POST', `/api/admin/change-requests/${id}/approve`, body),
  reject: (id, body) => call('POST', `/api/admin/change-requests/${id}/reject`, body),
};
