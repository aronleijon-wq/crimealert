// The pages people go to most, fetched once the first page is up and the browser has a moment, so
// moving to them later shows them at once instead of a spinner. Not on a connection that asks to
// save data, or a slow one.
type Preloadable = { preload: () => void };
type IdleWindow = Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number };
type Connection = { saveData?: boolean; effectiveType?: string };

export function preloadPages(pages: Preloadable[], delayMs = 2500) {
  if (typeof window === 'undefined') return;
  const conn = (navigator as Navigator & { connection?: Connection }).connection;
  if (conn?.saveData || /(^|-)2g$/.test(conn?.effectiveType ?? '')) return;
  const w = window as IdleWindow;
  const idle = (cb: () => void) => (w.requestIdleCallback ? w.requestIdleCallback(cb, { timeout: 4000 }) : window.setTimeout(cb, 200));
  const start = () => window.setTimeout(() => {
    // One at a time, each when the browser is free, so it never competes with what is on screen
    const queue = [...pages];
    const next = () => { const page = queue.shift(); if (!page) return; page.preload(); idle(next); };
    idle(next);
  }, delayMs);
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });
}
