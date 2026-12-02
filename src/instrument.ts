// Imported first in main.tsx, so Sentry is running before any other code on the page
import { initSentry } from './lib/sentry';

initSentry();
