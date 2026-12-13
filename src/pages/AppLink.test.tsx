import { describe, expect, it } from 'vitest';
import { appLinkTarget } from './AppLink';
import { APP_REVIEW_URL, APP_STORE_URL as MAIL_APP_URL } from '../../supabase/functions/_shared/lifecycleEmails';

describe('links in the e-mails', () => {
  it('only point at crimealert.se', () => {
    expect(MAIL_APP_URL).toBe('https://crimealert.se/app');
    expect(APP_REVIEW_URL).toBe('https://crimealert.se/app/betyg');
  });

  it('go on to the App Store, or straight to writing a review', () => {
    expect(appLinkTarget('/app')).toMatch(/^https:\/\/apps\.apple\.com\/se\/app\/crimealert-brottsplatskarta\/id\d+$/);
    expect(appLinkTarget('/app/betyg')).toMatch(/action=write-review$/);
    expect(appLinkTarget('/app/betyg/')).toMatch(/action=write-review$/);
  });
});
