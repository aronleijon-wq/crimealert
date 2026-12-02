// Errors, loading times and warnings from real visitors, sent to Sentry (EU region, Frankfurt).
// Only on crimealert.se (also inside the iPhone app) and in local development. Nothing that
// identifies the visitor: no cookies, no user data, no headers, no request bodies, no query strings,
// and page addresses are sent as patterns (/handelse/:id), not as the event a visitor looked at.
import * as Sentry from '@sentry/react';
import { BUILD_ID } from './appVersion';
import { pagePattern } from './monitoring';
import { isNativeApp } from './native';

/** The crimealert-web project in Sentry. A DSN is public: it only lets a browser send events. */
const DEFAULT_DSN = 'https://cdabb6d2104fb739eda32fab56aafd1e@o4512532897202176.ingest.de.sentry.io/4512532953497680';

const isLive = (hostname: string) => /(^|\.)crimealert\.se$/.test(hostname);

/** Same noise lib/monitoring skips: browser extensions, aborted requests, a dropped connection. */
export function isNoise(message: string): boolean {
  if (/ResizeObserver loop|chrome-extension:|moz-extension:|AbortError/i.test(message)) return true;
  return /^(TypeError: )?(Failed to fetch|Load failed|NetworkError when attempting to fetch resource\.)$/.test(message);
}

export function initSentry() {
  if (typeof window === 'undefined' || import.meta.env.MODE === 'test') return;
  const dev = import.meta.env.DEV;
  if (!dev && !isLive(window.location.hostname)) return;
  const dsn = import.meta.env.VITE_SENTRY_DSN || DEFAULT_DSN;

  Sentry.init({
    dsn,
    environment: dev ? 'development' : 'production',
    release: `crimealert-web@${BUILD_ID}`,
    integrations: [
      Sentry.browserTracingIntegration({
        // Name each page load and navigation after the page, not the address someone visited
        beforeStartSpan: (options) => ({ ...options, name: pagePattern(window.location.pathname) }),
      }),
      Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] }),
    ],
    // Every trace while developing; one page load in ten on the live site
    tracesSampleRate: dev ? 1.0 : 0.1,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
    initialScope: { tags: { app: isNativeApp() ? 'iphone' : 'web' } },
    beforeSend(event, hint) {
      const error = hint.originalException;
      const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? event.message ?? '');
      if (isNoise(message)) return null;
      if (event.request?.url) event.request.url = new URL(pagePattern(window.location.pathname), window.location.origin).href;
      return event;
    },
    beforeBreadcrumb(crumb) {
      if (crumb.category === 'navigation' && crumb.data) {
        crumb.data = { from: pagePattern(String(crumb.data.from ?? '')), to: pagePattern(String(crumb.data.to ?? '')) };
      }
      if ((crumb.category === 'fetch' || crumb.category === 'xhr') && typeof crumb.data?.url === 'string') {
        crumb.data = { ...crumb.data, url: crumb.data.url.split('?')[0] };
      }
      return crumb;
    },
  });
}

/** Sends an error the app caught itself, such as one an error boundary stopped. */
export function captureError(error: unknown, componentStack?: string) {
  Sentry.captureException(error, componentStack ? { contexts: { react: { componentStack } } } : undefined);
}
