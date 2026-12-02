import { afterEach, beforeEach, vi } from 'vitest';

// Browser (jsdom) tests only; node-environment tests (e.g. pwa.test.js) skip this.
if (typeof window !== 'undefined') {
  const { cleanup } = await import('@testing-library/react');
  window.scrollTo = vi.fn(); // jsdom has no layout/scrolling
  // Most tests start in the app itself; the intro tests clear this flag
  beforeEach(() => localStorage.setItem('intro-seen-v1', '1'));
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
    sessionStorage.clear();
  });
}
