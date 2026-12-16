import './instrument';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary';
import { startMonitoring } from './lib/monitoring';
import { stripFreshParam, watchForStaleBuild } from './lib/staleBuild';
import { followServiceWorkerUpdates, watchForNewVersion } from './lib/appVersion';
import { hasAppDesign13, isNativeApp } from './lib/native';
import { handOverAppLogin } from './lib/appLogin';
import './index.css';
import './iosLight.css';

const isInIframe = (() => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

// Lovable's previews (id-preview--…, preview--…lovable.app, lovableproject.com) always show the
// newest code, so they get no service worker and no saved copy
const isPreviewHost =
  window.location.hostname.includes('preview--') ||
  window.location.hostname.endsWith('.lovable.app') ||
  window.location.hostname.includes('lovableproject.com');

if (isNativeApp()) document.documentElement.classList.add('native-app');
// The app's own design from version 1.3 (src/native/app.css); older versions keep theirs
if (hasAppDesign13()) document.documentElement.classList.add('app-13');

if ('serviceWorker' in navigator) {
  // The iPhone app loads the site fresh from the network; its web view has no use for one
  if (isInIframe || isPreviewHost || isNativeApp()) {
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      registrations.forEach((registration) => registration.unregister());
      console.info('[PWA] Service workers avregistrerade i preview/iframe');
    });
    // And the files an old service worker saved
    if ('caches' in window) void caches.keys().then((keys) => keys.forEach((key) => void caches.delete(key)));
  } else {
    // A new version takes over as soon as it is downloaded, and its old files are removed. This
    // page then reloads when it is safe: at once if it has just opened or is hidden, otherwise the
    // next time the visitor leaves it (lib/appVersion). A page that runs into missing files in
    // the meantime loads the site fresh (lib/staleBuild).
    followServiceWorkerUpdates(navigator.serviceWorker);
    registerSW({
      // Register after the page has loaded, so the service worker's downloads don't compete with it
      immediate: false,
      onRegisteredSW(swUrl, registration) {
        console.info('[PWA] Service worker registrerad', {
          swUrl,
          scope: registration?.scope,
          active: Boolean(registration?.active),
          waiting: Boolean(registration?.waiting),
          installing: Boolean(registration?.installing),
        });
        // Leta efter ny version varje halvtimme
        setInterval(() => registration?.update?.(), 30 * 60 * 1000);
      },
      onNeedRefresh() {
        console.info('[PWA] Ny version nedladdad');
      },
      onOfflineReady() {
        console.info('[PWA] Offline-stöd klart');
      },
      onRegisterError(error) {
        console.error('[PWA] Service worker kunde inte registreras', error);
      },
    });

    navigator.serviceWorker.ready
      .then((registration) => {
        console.info('[PWA] Service worker aktiv', {
          scope: registration.scope,
          active: Boolean(registration.active),
          waiting: Boolean(registration.waiting),
          installing: Boolean(registration.installing),
        });
      })
      .catch((error) => {
        console.error('[PWA] Service worker blev inte redo', error);
      });

    navigator.serviceWorker.addEventListener('message', (event) => {
      if (event.data?.source === 'sw-push') {
        console.info('[PWA] Meddelande från service worker', event.data);
      }
    });
  }
}

stripFreshParam();
handOverAppLogin();
startMonitoring();
watchForStaleBuild();
watchForNewVersion();
// The outer boundary also catches a failure in the app's providers, which would otherwise leave an empty page
createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>,
);
