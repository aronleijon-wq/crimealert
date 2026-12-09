import { describe, expect, it } from 'vitest';
import { alertKey, dailyEmail, proFromStripe, swedishHour } from '../../supabase/functions/_shared/adminAlerts';

describe('the owner\'s daily mail about new accounts and Pro', () => {
  it('sums up the day: the number of new accounts and each new Pro', () => {
    const at = Date.parse('2026-12-09T21:00:00Z');
    const mail = dailyEmail(at, 12, [{ email: 'cia@example.com', at: '2026-12-09T08:11:00Z', via: 'Apple', kind: 'Provperiod', plan: 'Månad' }]);
    expect(mail.subject).toBe('CrimeAlert idag: 12 nya konton, 1 ny Pro');
    expect(mail.text).toContain('Nya konton sedan 00: 12');
    expect(mail.text).toContain('cia@example.com · Provperiod, månad · via Apple');
    expect(mail.text).toContain('onsdag 9 december');
  });

  it('is sent on a quiet day too, and keeps addresses from breaking the mail', () => {
    expect(dailyEmail(Date.parse('2026-12-09T21:00:00Z'), 1, []).subject).toBe('CrimeAlert idag: 1 nytt konto, ingen ny Pro');
    const mail = dailyEmail(Date.parse('2026-12-09T21:00:00Z'), 0, [{ email: '<b>x@example.com', at: null, via: 'Webben', kind: 'Betalar', plan: null }]);
    expect(mail.html).toContain('&lt;b&gt;x@example.com');
  });

  it('goes out at 22 in Sweden, winter and summer', () => {
    expect(swedishHour(Date.parse('2026-12-09T21:00:00Z'))).toBe(22);
    expect(swedishHour(Date.parse('2026-12-09T20:00:00Z'))).toBe(21);
    expect(swedishHour(Date.parse('2026-07-09T20:00:00Z'))).toBe(22);
  });

  it('reads a Stripe subscription that just began, and leaves out those without Pro', () => {
    const base = { created: 1764058200, customer: { email: 'dan@example.com' }, items: { data: [{ price: { recurring: { interval: 'year' } } }] } };
    expect(proFromStripe({ ...base, status: 'trialing' })).toMatchObject({ email: 'dan@example.com', kind: 'Provperiod', plan: 'År', via: 'Webben' });
    expect(proFromStripe({ ...base, status: 'incomplete' })).toBeNull();
    expect(alertKey('stripe', 'sub_1')).toBe('stripe:sub_1');
  });
});
