// Small fetch helpers. Errors carry the server's message and field errors.
export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

async function request(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* not JSON */
  }
  if (!res.ok) throw new ApiError(data?.error ?? 'Something went wrong. Please try again.', res.status, data);
  return data;
}

/** POST /api/orders — JSON, or multipart when there are reference photos. */
async function createOrder(order, photos = []) {
  if (!photos.length) return request('POST', '/api/orders', order);
  const fd = new FormData();
  fd.set('order', JSON.stringify(order));
  for (const f of photos) fd.append('photos', f, f.name);
  const res = await fetch('/api/orders', { method: 'POST', body: fd });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* not JSON */
  }
  if (!res.ok) throw new ApiError(data?.error ?? 'Something went wrong. Please try again.', res.status, data);
  return data;
}

async function upload(url, field, file) {
  const fd = new FormData();
  fd.append(field, file, file.name);
  const res = await fetch(url, { method: 'POST', body: fd });
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* not JSON */
  }
  if (!res.ok) throw new ApiError(data?.error ?? 'Upload failed. Please try again.', res.status, data);
  return data;
}

export const api = {
  createOrder,
  // preview: the shop looking at it (not counted as "customer opened")
  receipt: (serial, k, preview = false) => request('GET', `/api/receipt/${encodeURIComponent(serial)}?k=${encodeURIComponent(k)}${preview ? '&preview=1' : ''}`),
  uploadPayment: (serial, k, file) => upload(`/api/receipt/${encodeURIComponent(serial)}/payment?k=${encodeURIComponent(k)}`, 'screenshot', file),
  // POST so the mobile number is never in a URL
  track: (serial, mobile) => request('POST', '/api/track', { serial, mobile }),
  trackRequest: (body) => request('POST', '/api/track/request', body),
  shop: () => request('GET', '/api/shop'),
  menu: () => request('GET', '/api/menu'),
  availability: (type, cakeId, weight) =>
    request('GET', `/api/availability?${new URLSearchParams({ type, weight: String(weight), ...(cakeId ? { cake_id: String(cakeId) } : {}) })}`),
};
