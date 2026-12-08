import { describe, expect, it } from 'vitest';
import {
  monthFacts, monthName, monthRange, newestWholeMonth, previousMonth, publishedPerKommun, type SumRow,
} from '../../supabase/functions/_shared/monthlyCrimes';
import { monthlyEmail, trialDays, type MonthlyFacts } from '../../supabase/functions/_shared/lifecycleEmails';
import { MONTHLY_KR } from '../../supabase/functions/_shared/planFacts';

const row = (month: string, kommun: string, category: string, reports: number): SumRow => ({ month: `${month}-01`, kommun, category, reports });

const SUMS: SumRow[] = [
  row('2026-11', 'Lund', 'Stöld', 300),
  row('2026-11', 'Lund', 'Narkotika', 120),
  row('2026-11', 'Lund', 'Övrigt', 500),
  row('2026-11', 'Lund', 'Våld', 80),
  row('2026-11', 'Lund', 'Bedrägeri', 60),
  row('2026-11', 'Malmö', 'Stöld', 2000),
  row('2026-11', 'Malmö', 'Våld', 900),
  row('2026-11', '', 'Stöld', 40),
  row('2026-10', 'Lund', 'Stöld', 400),
  row('2026-10', 'Lund', 'Övrigt', 375),
  row('2026-10', 'Malmö', 'Stöld', 2500),
];

describe('the months', () => {
  it('names a month and the one before', () => {
    expect(monthName('2026-11')).toBe('november');
    expect(previousMonth('2026-11')).toBe('2026-10');
    expect(previousMonth('2026-01')).toBe('2025-12');
  });

  it('starts and ends a month at midnight in Sweden, summer time too', () => {
    expect(monthRange('2026-11')).toEqual({ from: '2026-10-31T23:00:00.000Z', to: '2026-11-30T23:00:00.000Z' });
    expect(monthRange('2026-04').from).toBe('2026-03-31T22:00:00.000Z');
    expect(monthRange('2026-12').to).toBe('2026-12-31T23:00:00.000Z');
  });

  it('picks the newest month with nearly every list', () => {
    expect(newestWholeMonth([{ month: '2026-10-01', days: 22 }, { month: '2026-11-01', days: 30 }, { month: '2026-12-01', days: 4 }])).toBe('2026-11');
    expect(newestWholeMonth([{ month: '2026-12-01', days: 4 }])).toBeNull();
  });
});

describe('Polisen\'s published events', () => {
  it('counts each kommun and the country, without the summaries', () => {
    const counts = publishedPerKommun([
      { area: 'Lund', original_type: 'Stöld' },
      { area: 'Lunds kommun', original_type: 'Rån' },
      { area: 'Malmö', original_type: 'Brand' },
      { area: 'Skåne län', original_type: 'Sammanfattning natt' },
    ], ['Lund', 'Malmö']);
    expect(counts.get('Lund')).toBe(2);
    expect(counts.get('Malmö')).toBe(1);
    expect(counts.get('')).toBe(3);
  });
});

describe('a month in one place', () => {
  const published = new Map([['', 900], ['Lund', 25]]);
  const whole = new Set(['2026-10', '2026-11']);

  it('sums a kommun, its commonest groups without Övrigt, and the change per day', () => {
    const f = monthFacts(SUMS, '2026-11', 'Lund', published, whole);
    expect(f.reports).toBe(1060);
    expect(f.published).toBe(25);
    expect(f.top).toEqual([{ category: 'Stöld', reports: 300 }, { category: 'Narkotika', reports: 120 }, { category: 'Våld', reports: 80 }]);
    // 1060 in 30 days against 775 in 31 days
    expect(f.change).toBe(Math.round(((1060 / 30) / (775 / 31) - 1) * 100));
    // Lund 1 060 of 131 590 inhabitants, Malmö 2 900 of 365 644
    expect(f.rank).toBe(1);
    expect(f.ranked).toBe(2);
    expect(f.perTenK).toBeCloseTo(80.6, 1);
  });

  it('leaves out the change when a month is not whole', () => {
    expect(monthFacts(SUMS, '2026-11', 'Lund', published, new Set(['2026-11'])).change).toBeNull();
  });

  it('counts the crimes without a kommun in the country', () => {
    const f = monthFacts(SUMS, '2026-11', null, published, whole);
    expect(f.reports).toBe(1060 + 2900 + 40);
    expect(f.published).toBe(900);
    expect(f.rank).toBeNull();
  });
});

describe('the monthly e-mail', () => {
  const NOW = Date.parse('2026-12-08T12:00:00Z');
  const facts: MonthlyFacts = {
    month: '2026-11', kommun: 'Lund', reports: 1060, published: 25,
    top: [{ category: 'Stöld', reports: 300 }, { category: 'Narkotika', reports: 120 }, { category: 'Våld', reports: 80 }],
    change: 12, previous: '2026-10', perTenK: 80.6, riketPerTenK: 110.2, rank: 2, ranked: 2,
  };
  const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
  const mail = (over: Partial<MonthlyFacts>, pro: boolean) => monthlyEmail({ now: NOW, facts: { ...facts, ...over }, pro, unsubscribeUrl: 'https://x.test/optout' });

  it('tells a free account the total, the published events and the commonest crime, and offers Pro', () => {
    const m = mail({}, false);
    expect(plain(m.subject)).toBe('1 060 anmälda brott i Lund i november');
    const text = plain(m.text);
    expect(text).toContain('1 060');
    expect(text).toContain('25 händelser');
    expect(text).toContain('stöld');
    expect(text).toContain('Med Pro ser du allt om brotten i Lund');
    expect(text).toContain(trialDays(NOW) > 0 ? 'Prova Pro gratis' : 'Skaffa Pro');
    expect(text).toContain(`${MONTHLY_KR} kr i månaden`);
    // The other groups and the ranking are Pro's
    expect(text).not.toContain('Narkotika');
    expect(text).not.toContain('Plats 2');
    expect(m.html).toContain('utm_campaign=monthly');
    // The shared footer has its own line; the month's own text has no dash
    expect(text.split('Hälsningar')[0]).not.toContain('—');
  });

  it('shows Pro the groups, the change and the ranking, with a link to Djupanalys', () => {
    const m = mail({}, true);
    const text = plain(m.text);
    expect(text).toContain('Stöld: 300');
    expect(text).toContain('Narkotika: 120');
    expect(text).toContain('+12 % mot oktober');
    expect(text).toContain('Plats 2 av 2 kommuner');
    expect(m.html).toContain('/djupanalys?kommun=Lund');
    expect(text).not.toContain('Prova Pro');
  });

  it('asks an account without a kommun to choose one', () => {
    const m = mail({ kommun: null, rank: null, published: 900 }, false);
    expect(plain(m.subject)).toBe('1 060 anmälda brott i Sverige i november');
    expect(m.text).toContain('Välj din kommun');
    expect(m.html).toContain('/alerts');
  });
});

describe('a little a day', () => {
  it('leaves room for the welcome e-mails under Resend\'s 100 a day', async () => {
    const { monthlyBudget, inSendingHours, dayStart, daysLeft, MONTHLY_PER_DAY } = await import('../../supabase/functions/_shared/monthlyCrimes');
    expect(monthlyBudget(0, 0)).toBe(MONTHLY_PER_DAY);
    expect(monthlyBudget(60, 60)).toBe(0);
    // 40 welcome e-mails already today: only 50 more in all
    expect(monthlyBudget(40, 0)).toBe(50);
    expect(monthlyBudget(95, 0)).toBe(0);
    expect(inSendingHours(Date.parse('2026-12-08T09:00:00Z'))).toBe(true);
    expect(inSendingHours(Date.parse('2026-12-08T01:00:00Z'))).toBe(false);
    expect(dayStart(Date.parse('2026-12-08T15:30:00Z'))).toBe('2026-12-08T00:00:00.000Z');
    expect(daysLeft(344)).toBe(6);
  });
});
