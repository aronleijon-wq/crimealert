import { useEffect, useState } from 'react';

type IdleWindow = Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };

/**
 * How many of `total` parts of a long page to show: the first at once, then one more each time
 * the browser has a moment, so a phone draws the top of the page first and the rest a part at a
 * time instead of freezing while it draws it all at once.
 */
export function useStagedCount(total: number, first = 1): number {
  const [count, setCount] = useState(() => (typeof window === 'undefined' ? total : Math.min(first, total)));
  useEffect(() => {
    if (count >= total) return;
    const w = window as IdleWindow;
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => setCount((c) => c + 1), { timeout: 300 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(() => setCount((c) => c + 1), 16);
    return () => window.clearTimeout(id);
  }, [count, total]);
  return count;
}
