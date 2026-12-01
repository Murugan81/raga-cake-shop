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

export const api = {
  createOrder,
  shop: () => request('GET', '/api/shop'),
  menu: () => request('GET', '/api/menu'),
  availability: (type, cakeId, weight) =>
    request('GET', `/api/availability?${new URLSearchParams({ type, weight: String(weight), ...(cakeId ? { cake_id: String(cakeId) } : {}) })}`),
};
