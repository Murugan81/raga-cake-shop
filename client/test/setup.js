import { afterEach, vi } from 'vitest';

// Browser (jsdom) tests only; node-environment tests (e.g. pwa.test.js) skip this.
if (typeof window !== 'undefined') {
  const { cleanup } = await import('@testing-library/react');
  window.scrollTo = vi.fn(); // jsdom has no layout/scrolling
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
    sessionStorage.clear();
  });
}
