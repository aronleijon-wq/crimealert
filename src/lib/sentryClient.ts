// The Sentry part of lib/sentry, in its own file so the page can show before it loads (about
// 160 kB). Only lib/sentry imports this file, and only with import().
import * as Sentry from '@sentry/react';
import { BUILD_ID } from './appVersion';
import { pagePattern } from './monitoring';
import { isNativeApp } from './native';
import { isNoise } from './sentryNoise';

export function startSentry(dsn: string, dev: boolean) {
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

export function captureException(error: unknown, componentStack?: string) {
  Sentry.captureException(error, componentStack ? { contexts: { react: { componentStack } } } : undefined);
}
