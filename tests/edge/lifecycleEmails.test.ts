import { describe, expect, it } from 'vitest';
import { dueEmail, lifecycleEmail, logKind, optOutToken, readOptOutToken, trialDays, type Candidate } from '../../supabase/functions/_shared/lifecycleEmails';

const H = 3_600_000;
const D = 24 * H;
const NOW = Date.parse('2026-12-10T12:00:00Z');
const account = (over: Partial<Candidate> = {}): Candidate => ({ createdAt: NOW, lastUsedAt: NOW, pro: false, optedOut: false, sent: [], ...over });

describe('which e-mail is due', () => {
  it('welcomes a new account once', () => {
    expect(dueEmail(account({ createdAt: NOW - H }), NOW)).toBe('welcome');
    expect(dueEmail(account({ createdAt: NOW - H, sent: [{ kind: 'welcome', at: NOW - 30 * 60_000 }] }), NOW)).toBeNull();
  });

  it('skips a step whose time has passed instead of sending it late', () => {
    expect(dueEmail(account({ createdAt: NOW - 2.5 * D }), NOW)).toBeNull();
    expect(dueEmail(account({ createdAt: NOW - 3.5 * D, sent: [{ kind: 'welcome', at: NOW - 3.5 * D }] }), NOW)).toBe('day3');
    expect(dueEmail(account({ createdAt: NOW - 6 * D, sent: [{ kind: 'welcome', at: NOW - 6 * D }] }), NOW)).toBeNull();
  });

  it('offers Pro on day 7, but not to someone who has it', () => {
    const sent = [{ kind: 'welcome', at: NOW - 7.5 * D }, { kind: 'day3', at: NOW - 4 * D }];
    expect(dueEmail(account({ createdAt: NOW - 7.5 * D, sent }), NOW)).toBe('day7');
    expect(dueEmail(account({ createdAt: NOW - 7.5 * D, sent, pro: true }), NOW)).toBeNull();
  });

  it('never sends two within a day, or anything to someone who said no', () => {
    expect(dueEmail(account({ createdAt: NOW - 3.5 * D, sent: [{ kind: 'welcome', at: NOW - 5 * H }] }), NOW)).toBeNull();
    expect(dueEmail(account({ createdAt: NOW - H, optedOut: true }), NOW)).toBeNull();
  });

  it('writes to someone quiet for two weeks, at most once in 90 days', () => {
    const quiet = account({ createdAt: NOW - 60 * D, lastUsedAt: NOW - 15 * D });
    expect(dueEmail(quiet, NOW)).toBe('comeback');
    expect(dueEmail({ ...quiet, sent: [{ kind: logKind('comeback', NOW - 40 * D), at: NOW - 40 * D }] }, NOW)).toBeNull();
    expect(dueEmail(account({ createdAt: NOW - 60 * D, lastUsedAt: NOW - 40 * D }), NOW)).toBeNull();
    expect(dueEmail(account({ createdAt: NOW - 60 * D, lastUsedAt: NOW - 2 * D }), NOW)).toBeNull();
    expect(dueEmail({ ...quiet, pro: true }, NOW)).toBeNull();
  });
});

describe('the link that stops them', () => {
  const id = '6f1c2b0e-8a3d-4c55-9b1e-2d7f00a1c9e4';
  it('works only as the server made it', async () => {
    const token = await optOutToken(id, 'secret');
    expect(await readOptOutToken(token, 'secret')).toBe(id);
    expect(await readOptOutToken(token, 'other')).toBeNull();
    expect(await readOptOutToken(`${id}.${'0'.repeat(32)}`, 'secret')).toBeNull();
    expect(await readOptOutToken('nonsense', 'secret')).toBeNull();
  });
});

describe('the e-mails', () => {
  const base = { now: NOW, unsubscribeUrl: 'https://x.test/optout?t=1', week: null };
  const week = { kommun: 'Nacka', slug: 'nacka', thisWeek: 42, lastWeek: 30, top: { name: 'Stöld', count: 9 } };

  it('tells what happened in your kommun on day 3', () => {
    const mail = lifecycleEmail('day3', { ...base, week });
    expect(mail.subject).toBe('42 händelser i Nacka senaste veckan');
    expect(mail.html).toContain('+40 %');
    expect(mail.html).toContain('https://crimealert.se/kommun/nacka?utm_source=mejl&amp;utm_campaign=day3');
    expect(mail.text).toContain('Stöld (9)');
  });

  it('gives few events as numbers, not per cent', () => {
    const text = lifecycleEmail('day3', { ...base, week: { ...week, thisWeek: 4, lastWeek: 1 } }).text;
    expect(text).toContain('Veckan innan: 1 händelse.');
    expect(text).not.toContain('%');
  });

  it('shows the last 30 days when the week was quiet', () => {
    const quiet = { ...week, kommun: 'Sala', slug: 'sala', thisWeek: 1, lastWeek: 2, top: null, month: { count: 14, top: { name: 'Trafikolycka', count: 5 } } };
    const day3 = lifecycleEmail('day3', { ...base, week: quiet });
    expect(day3.subject).toBe('14 händelser i Sala senaste månaden');
    expect(day3.text).toContain('Polisens händelser, senaste 30 dagarna');
    expect(day3.text).toContain('Senaste veckan: 1 händelse.');
    expect(day3.text).toContain('Trafikolycka (5)');
    const comeback = lifecycleEmail('comeback', { ...base, week: { ...quiet, thisWeek: 0 } });
    expect(comeback.subject).toBe('14 händelser i Sala den senaste månaden');
    // A busy week stays a week
    expect(lifecycleEmail('day3', { ...base, week: { ...week, month: { count: 150, top: null } } }).subject).toBe('42 händelser i Nacka senaste veckan');
    // A quiet month too
    expect(lifecycleEmail('day3', { ...base, week: { ...quiet, thisWeek: 0, month: { count: 0, top: null } } }).subject).toBe('Lugn vecka i Sala');
  });

  it('sets last month\'s reported crimes against the events Polisen published, with Pro as the way to all', () => {
    const reported = { month: '2026-11', reports: 287, published: 19 };
    const free = lifecycleEmail('day3', { ...base, week: { ...week, reported } });
    const plain = free.text.replace(/[\u00a0\u202f]/g, ' ');
    expect(plain).toContain('I november anmäldes 287 brott i Nacka, men Polisen publicerade 19 händelser där samma månad.');
    expect(free.html).toContain('/prisplan?utm_source=mejl&utm_campaign=day3');
    const pro = lifecycleEmail('day3', { ...base, week: { ...week, reported }, pro: true });
    expect(pro.html).toContain('/djupanalys?kommun=Nacka');
    expect(pro.text).not.toContain('Med Pro');
    // Without the month, no line about it
    expect(lifecycleEmail('day3', { ...base, week }).text).not.toContain('anmäldes');
    expect(lifecycleEmail('comeback', { ...base, week: { ...week, reported } }).text).toContain('287');
  });

  it('asks you to choose a kommun when you have none', () => {
    expect(lifecycleEmail('day3', base).subject).toBe('Vad händer där du bor?');
  });

  it('offers the trial that is on, at the real prices', () => {
    expect(trialDays(Date.parse('2026-11-29T12:00:00Z'))).toBe(30);
    const mail = lifecycleEmail('day7', base);
    expect(mail.subject).toBe('Prova Pro gratis i 7 dagar');
    expect(mail.text).toContain('19 kr i månaden');
  });

  it('always has the way out', () => {
    for (const kind of ['welcome', 'day3', 'day7', 'comeback'] as const) {
      const mail = lifecycleEmail(kind, base);
      expect(mail.html).toContain('https://x.test/optout?t=1');
      expect(mail.text).toContain('Avregistrera dig: https://x.test/optout?t=1');
    }
  });

  it('escapes what comes from the data', () => {
    const mail = lifecycleEmail('comeback', { ...base, week: { ...week, top: { name: '<b>x</b>', count: 1 } } });
    expect(mail.html).not.toContain('<b>x</b>');
  });
});

describe('the e-mails follow the plans', () => {
  it('take prices and what Pro gives from planFacts', async () => {
    const facts = await import('../../supabase/functions/_shared/planFacts');
    const mail = lifecycleEmail('day7', { now: NOW, unsubscribeUrl: 'https://x.test/u', week: null });
    expect(mail.text).toContain(`${facts.MONTHLY_KR} kr i månaden`);
    expect(mail.text).toContain(`${facts.YEARLY_KR} kr om året`);
    expect(mail.subject).toBe(`Prova Pro gratis i ${facts.trialDays(NOW)} dagar`);
    for (const key of ['live', 'push', 'description', 'analysis'] as const) {
      expect(mail.text).toContain(facts.PRO_FEATURE_TEXTS.find((f) => f.key === key)!.text);
    }
  });
});

describe('the welcome to Pro', () => {
  it('lists everything Pro gives, as the plans say it', async () => {
    const facts = await import('../../supabase/functions/_shared/planFacts');
    const mail = lifecycleEmail('pro_welcome', { now: NOW, unsubscribeUrl: 'https://x.test/u', week: null });
    expect(mail.subject).toBe('Välkommen till CrimeAlert Pro');
    for (const f of facts.PRO_FEATURE_TEXTS) expect(mail.text).toContain(f.text.replace(/ \(.*\)$/, ''));
    expect(mail.text).not.toContain('frågor per dag utan Pro');
    expect(mail.text).toContain('Avregistrera dig: https://x.test/u');
  });
});

describe('watching more kommuner is a Pro feature', () => {
  it('is in the plans and in both Pro e-mails', async () => {
    const facts = await import('../../supabase/functions/_shared/planFacts');
    const text = `Bevaka fler än ${facts.FREE_KOMMUN_LIMIT} kommuner`;
    expect(facts.PRO_FEATURE_TEXTS.map((f) => f.text)).toContain(text);
    expect(lifecycleEmail('pro_welcome', { now: NOW, unsubscribeUrl: 'u', week: null }).text).toContain(text);
    expect(lifecycleEmail('day7', { now: NOW, unsubscribeUrl: 'u', week: null }).text).toContain(text);
  });
});

describe('the offer name', () => {
  it('is Cyber Monday from 29 November until Black Week ends', async () => {
    const { offerName } = await import('../../supabase/functions/_shared/planFacts');
    expect(offerName(Date.parse('2026-11-28T23:59:00+01:00'))).toBe('Black Week');
    expect(offerName(Date.parse('2026-11-29T00:00:00+01:00'))).toBe('🚨CYBER MONDAY🚨');
    expect(offerName(Date.parse('2026-11-30T23:59:00+01:00'))).toBe('🚨CYBER MONDAY🚨');
    expect(offerName(Date.parse('2026-12-01T00:00:00+01:00'))).toBe('Black Week');
  });
});

describe('the ask for a rating', () => {
  it('ends the welcome to Pro and the day 3 e-mail with a link to the review in the App Store, through crimealert.se, not the day 7 offer', async () => {
    const { lifecycleEmail, APP_REVIEW_URL } = await import('../../supabase/functions/_shared/lifecycleEmails');
    const ctx = { now: Date.parse('2026-12-05T12:00:00Z'), week: null, unsubscribeUrl: 'https://x.test/u' };
    // The site sends it on to the App Store (pages/AppLink); the e-mail itself only links to the sending domain
    expect(APP_REVIEW_URL).toBe('https://crimealert.se/app/betyg');
    for (const kind of ['pro_welcome', 'day3'] as const) {
      const mail = lifecycleEmail(kind, ctx);
      expect(mail.html).toContain(`href="${APP_REVIEW_URL}"`);
      expect(mail.text).toContain(`Ge ett betyg ⭐ (${APP_REVIEW_URL})`);
    }
    expect(lifecycleEmail('day7', ctx).html).not.toContain(APP_REVIEW_URL);
  });

  it('links only to crimealert.se in every e-mail, so mail filters see one domain', async () => {
    const { lifecycleEmail } = await import('../../supabase/functions/_shared/lifecycleEmails');
    const ctx = { now: Date.parse('2026-12-05T12:00:00Z'), week: null, unsubscribeUrl: 'https://crimealert.se/avregistrera?optout=x' };
    for (const kind of ['welcome', 'day3', 'day7', 'comeback', 'pro_welcome'] as const) {
      const hrefs = [...lifecycleEmail(kind, ctx).html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((h) => h.startsWith('http'));
      for (const href of hrefs) expect(href, `${kind}: ${href}`).toMatch(/^https:\/\/crimealert\.se(\/|$)/);
    }
  });
});

describe('the welcome e-mail', () => {
  it('tells of the offer while it lasts, then of Pro for inviting friends', async () => {
    const { lifecycleEmail } = await import('../../supabase/functions/_shared/lifecycleEmails');
    const facts = await import('../../supabase/functions/_shared/planFacts');
    const mail = (now: number) => lifecycleEmail('welcome', { now, week: null, unsubscribeUrl: 'https://x.test/u' });
    const monday = mail(Date.parse('2026-11-30T15:00:00+01:00'));
    expect(monday.text).toContain(`${facts.offerName(Date.parse('2026-11-30T15:00:00+01:00'))}: bara idag, till midnatt, får du ${facts.BLACK_WEEK_TRIAL_DAYS} dagar Pro gratis`);
    expect(monday.html).toContain('/prisplan?utm_source=mejl');
    expect(monday.text).not.toContain('Bjud in');
    const after = mail(Date.parse('2026-12-01T00:00:00+01:00'));
    expect(after.text).toContain(`för varje vän som skapar ett konto med din länk får du ${facts.INVITE_DAYS} dagar Pro gratis, för upp till ${facts.INVITE_MAX_FRIENDS} vänner`);
    expect(after.html).toContain('/bjud-in?utm_source=mejl');
    expect(after.text).not.toMatch(/Cyber Monday|CYBER MONDAY/);
  });
});

describe('Pro for inviting friends in the e-mails', () => {
  it('is in the day 7 offer and the comeback e-mail, with the link and the days', async () => {
    const { lifecycleEmail } = await import('../../supabase/functions/_shared/lifecycleEmails');
    const facts = await import('../../supabase/functions/_shared/planFacts');
    const ctx = { now: Date.parse('2026-12-05T12:00:00Z'), week: null, unsubscribeUrl: 'https://x.test/u' };
    for (const kind of ['day7', 'comeback'] as const) {
      const mail = lifecycleEmail(kind, ctx);
      expect(mail.text).toContain(`får du ${facts.INVITE_DAYS} dagar Pro gratis, upp till ${facts.INVITE_DAYS * facts.INVITE_MAX_FRIENDS} dagar`);
      expect(mail.html).toContain(`/bjud-in?utm_source=mejl&utm_campaign=${kind}`);
    }
    expect(lifecycleEmail('day7', ctx).text).toContain('Vill du inte betala? Bjud in vänner.');
    expect(lifecycleEmail('pro_welcome', ctx).text).not.toContain('Hämta din länk');
    // A small line at the end of day 3 without a kommun; with one, the week ends with the rating only
    const noKommun = lifecycleEmail('day3', ctx);
    expect(noKommun.text).toContain(`Bjud in en vän och få ${facts.INVITE_DAYS} dagar Pro gratis, upp till ${facts.INVITE_DAYS * facts.INVITE_MAX_FRIENDS} dagar.`);
    expect(noKommun.html).toContain('/bjud-in?utm_source=mejl&utm_campaign=day3');
    const week = { kommun: 'Nacka', slug: 'nacka', thisWeek: 12, lastWeek: 10, top: { name: 'Inbrott', count: 4 } };
    expect(lifecycleEmail('day3', { ...ctx, week }).html).not.toContain('/bjud-in');
  });
});
