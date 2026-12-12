// Errors, loading times and warnings from real visitors, sent to Sentry (EU region, Frankfurt).
// Only on crimealert.se (also inside the iPhone app) and in local development. Nothing that
// identifies the visitor: no cookies, no user data, no headers, no request bodies, no query strings,
// and page addresses are sent as patterns (/handelse/:id), not as the event a visitor looked at.
//
// Sentry itself (lib/sentryClient) loads once the page is up, so it doesn't hold up the first
// view. Errors from before that are kept and sent when it has loaded. Page load times are not
// lost: the browser keeps them, and Sentry reads them back.
export { isNoise } from './sentryNoise';

/** The crimealert-web project in Sentry. A DSN is public: it only lets a browser send events. */
const DEFAULT_DSN = 'https://cdabb6d2104fb739eda32fab56aafd1e@o4512532897202176.ingest.de.sentry.io/4512532953497680';

const isLive = (hostname: string) => /(^|\.)crimealert\.se$/.test(hostname);

type Client = typeof import('./sentryClient');

let enabled = false;
let client: Client | null = null;
/** Errors caught before Sentry has loaded */
const waiting: Array<{ error: unknown; componentStack?: string }> = [];
/** At most this many are kept; a page that keeps failing would otherwise fill the memory */
const MAX_WAITING = 20;

function keep(error: unknown, componentStack?: string) {
  if (waiting.length < MAX_WAITING) waiting.push({ error, componentStack });
}

const onError = (event: ErrorEvent) => keep(event.error ?? event.message);
const onRejection = (event: PromiseRejectionEvent) => keep(event.reason);

/** When the page has loaded and the browser has a moment to spare */
function whenIdle(run: () => void) {
  // Safari has no requestIdleCallback
  const idle = () => (typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(run, { timeout: 4000 }) : setTimeout(run, 1500));
  if (document.readyState === 'complete') idle();
  else window.addEventListener('load', idle, { once: true });
}

export function initSentry() {
  if (typeof window === 'undefined' || import.meta.env.MODE === 'test') return;
  const dev = import.meta.env.DEV;
  if (!dev && !isLive(window.location.hostname)) return;
  const dsn = import.meta.env.VITE_SENTRY_DSN || DEFAULT_DSN;
  enabled = true;

  // Sentry catches these itself once it runs; until then they are kept here
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);

  whenIdle(() => {
    import('./sentryClient')
      .then((loaded) => {
        loaded.startSentry(dsn, dev);
        window.removeEventListener('error', onError);
        window.removeEventListener('unhandledrejection', onRejection);
        client = loaded;
        for (const { error, componentStack } of waiting.splice(0)) loaded.captureException(error, componentStack);
      })
      // A page from an older build can find its files gone; lib/monitoring still reports its errors
      .catch(() => undefined);
  });
}

/** Sends an error the app caught itself, such as one an error boundary stopped. */
export function captureError(error: unknown, componentStack?: string) {
  if (client) client.captureException(error, componentStack);
  else if (enabled) keep(error, componentStack);
}
