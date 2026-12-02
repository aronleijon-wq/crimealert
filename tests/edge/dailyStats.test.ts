import { describe, expect, it } from 'vitest';
import { dailyStats, dayStart, isMondayInSweden, lastDays, lastWeek, stockholmDay, weeklyReportEmail, type StatSub } from '../../supabase/functions/_shared/dailyStats';
import { stripeMonthlyMinor } from '../../supabase/functions/_shared/revenue';

const at = (iso: string) => Date.parse(iso);
// Wednesday 2 December 2026, 10:00 in Sweden
const NOW = at('2026-12-02T09:00:00Z');

describe('Swedish days', () => {
  it('starts a day at midnight in Stockholm, winter and summer', () => {
    expect(new Date(dayStart('2026-12-02')).toISOString()).toBe('2026-12-01T23:00:00.000Z');
    expect(new Date(dayStart('2026-07-01')).toISOString()).toBe('2026-06-30T22:00:00.000Z');
    expect(stockholmDay(at('2026-12-01T23:30:00Z'))).toBe('2026-12-02');
  });

  it('lists the last days, oldest first, across the change to winter time', () => {
    expect(lastDays(at('2026-10-26T09:00:00Z'), 3)).toEqual(['2026-10-24', '2026-10-25', '2026-10-26']);
  });

  it('knows a Monday in Sweden', () => {
    expect(isMondayInSweden(at('2026-11-30T07:05:00Z'))).toBe(true);
    expect(isMondayInSweden(at('2026-11-29T23:30:00Z'))).toBe(true);
    expect(isMondayInSweden(NOW)).toBe(false);
  });
});

describe('numbers per day', () => {
  const monthly: StatSub = { start: at('2026-11-20T10:00:00Z'), trialEnd: at('2026-11-27T10:00:00Z'), end: null, canceledAt: null, monthlyMinor: 1900 };
  const cancelledInTrial: StatSub = { start: at('2026-11-25T10:00:00Z'), trialEnd: at('2026-12-02T10:00:00Z'), end: at('2026-12-02T10:00:00Z'), canceledAt: at('2026-11-28T10:00:00Z'), monthlyMinor: 1900 };
  const yearlyNoTrial: StatSub = { start: at('2026-11-30T10:00:00Z'), trialEnd: null, end: null, canceledAt: null, monthlyMinor: Math.round(19900 / 12) };
  const days = dailyStats([at('2026-11-20T08:00:00Z'), at('2026-11-20T23:30:00Z'), at('2026-12-02T07:00:00Z')], [monthly, cancelledInTrial, yearlyNoTrial], NOW, 14);
  const day = (d: string) => days.find((r) => r.day === d)!;

  it('counts accounts on their Swedish day', () => {
    expect(days).toHaveLength(14);
    expect(day('2026-11-20').newUsers).toBe(1);
    // 00:30 in Sweden is the next day
    expect(day('2026-11-21').newUsers).toBe(1);
    expect(day('2026-12-02').newUsers).toBe(1);
  });

  it('counts trials, paying starts and cancellations', () => {
    expect(day('2026-11-20').newTrials).toBe(1);
    expect(day('2026-11-27').newPaying).toBe(1);
    expect(day('2026-11-30').newPaying).toBe(1);
    expect(day('2026-11-28')).toMatchObject({ cancellations: 1, cancelledTrials: 1 });
    // A trial that was cancelled never pays
    expect(days.reduce((a, r) => a + r.newPaying, 0)).toBe(2);
  });

  it('gives who pays, who is in a trial and the MRR at each day end', () => {
    expect(day('2026-11-26')).toMatchObject({ paying: 0, trials: 2, mrr: 0 });
    expect(day('2026-11-27')).toMatchObject({ paying: 1, trials: 1, mrr: 19 });
    expect(day('2026-11-30')).toMatchObject({ paying: 2, trials: 1, mrr: 36 });
    // Today, up to now: the cancelled trial has not yet ended
    expect(day('2026-12-02')).toMatchObject({ paying: 2, trials: 1 });
  });

  it('holds only numbers', () => {
    expect(JSON.stringify(days)).not.toMatch(/@/);
  });
});

describe('the Monday report', () => {
  const monday = at('2026-11-30T07:05:00Z');
  const subs: StatSub[] = [
    { start: at('2026-11-18T10:00:00Z'), trialEnd: null, end: null, canceledAt: null, monthlyMinor: 1900 },
    { start: at('2026-11-24T10:00:00Z'), trialEnd: null, end: null, canceledAt: null, monthlyMinor: 1900 },
    { start: at('2026-11-25T10:00:00Z'), trialEnd: at('2026-12-02T10:00:00Z'), end: null, canceledAt: null, monthlyMinor: 1900 },
  ];
  const users = [at('2026-11-17T10:00:00Z'), at('2026-11-24T10:00:00Z'), at('2026-11-26T10:00:00Z'), at('2026-11-30T06:00:00Z')];
  const week = lastWeek(dailyStats(users, subs, monday, 21), monday)!;

  it('sums last week, Monday to Sunday, and compares with the week before', () => {
    expect(week).toMatchObject({ week: '2026-W48', newUsers: 2, newUsersWeekBefore: 1, newTrials: 1, newPaying: 1, paying: 2, payingChange: 1, trials: 1, mrr: 38, mrrChange: 19 });
  });

  it('also finds last week later in the week', () => {
    expect(lastWeek(dailyStats(users, subs, NOW, 21), NOW)?.week).toBe('2026-W48');
  });

  it('is short and in Swedish', () => {
    const mail = weeklyReportEmail(week);
    expect(mail.subject).toBe('CrimeAlert vecka 48: 2 nya konton, MRR 38 kr');
    expect(mail.text).toContain('Nya konton: 2 (veckan före: 1)');
    expect(mail.text).toContain('Betalande Pro nu: 2 (+1)');
    expect(mail.text).toContain('MRR nu: 38 kr (+19 kr)');
    expect(mail.text).not.toMatch(/—/);
    expect(mail.html).toContain('<table');
  });

  it('says nothing changed rather than +0', () => {
    expect(weeklyReportEmail({ ...week, payingChange: 0 }).text).toContain('Betalande Pro nu: 2 (oförändrat)');
  });
});

describe('Stripe monthly amount', () => {
  it('reads it from any status, after a lasting discount', () => {
    const sub = { status: 'canceled', items: { data: [{ price: { unit_amount: 19900, currency: 'sek', recurring: { interval: 'year' } } }] }, discounts: [{ coupon: { percent_off: 50 } }] };
    expect(stripeMonthlyMinor(sub)).toEqual({ monthlyMinor: 829, plan: 'yearly', currency: 'sek' });
  });
});
