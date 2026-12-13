/** CrimeAlert's page in the Swedish App Store (app id 6826326029). */
export const APP_STORE_ID = '6826326029';
export const APP_STORE_URL = `https://apps.apple.com/se/app/crimealert-brottsplatskarta/id${APP_STORE_ID}`;
/** Opens the App Store straight on "Skriv ett omdöme" for CrimeAlert */
export const APP_STORE_REVIEW_URL = `https://apps.apple.com/se/app/id${APP_STORE_ID}?action=write-review`;

/** An iPhone or iPad, in the app or in a browser (iPadOS says it is a Mac, but has touch) */
export const isAppleMobile = () =>
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

import { offerName } from '../../supabase/functions/_shared/planFacts';

/**
 * Black Week in the app for Apple IDs that have had their free trial: a custom offer code in App
 * Store Connect (CrimeAlert Pro, Offer Codes, offer BLACKWEEK: free for 1 month, for new and
 * expired subscribers). The App Store redeems it; the app's transaction listener
 * (NativeAppBridge) then gives the account Pro. Apple ends a code at midnight Pacific time on its
 * expiration date: BLACKWEEK (Nov 30) ends 30 November 09:00 Swedish time, so on Cyber Monday the
 * app gives CYBERMONDAY (Dec 1, ends 1 December 09:00).
 */
export const BLACK_WEEK_OFFER_CODE = 'BLACKWEEK';
export const CYBER_MONDAY_OFFER_CODE = 'CYBERMONDAY';
export const offerCode = (now = Date.now()) => (now >= Date.parse('2026-11-29T00:00:00+01:00') && now < Date.parse('2026-12-01T00:00:00+01:00') ? CYBER_MONDAY_OFFER_CODE : BLACK_WEEK_OFFER_CODE);
export const offerCodeUrl = (code: string) =>
  `https://apps.apple.com/redeem?ctx=offercodes&id=${APP_STORE_ID}&code=${encodeURIComponent(code)}`;
