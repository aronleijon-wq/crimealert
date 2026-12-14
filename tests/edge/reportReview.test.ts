import { describe, expect, it } from 'vitest';
import { decideStatus, isNewAccount, parseVerdict, pendingAlert, quickFlags, rateLimitMessage, reviewInput } from '../../supabase/functions/_shared/reportReview';

const NOW = Date.parse('2026-11-30T12:00:00Z');

describe('limits per person', () => {
  it('lets 3 an hour and 10 a day through, then says why not', () => {
    expect(rateLimitMessage(2, 9, 10)).toBeNull();
    expect(rateLimitMessage(3, 3, 10)).toMatch(/3 rapporter den senaste timmen/);
    expect(rateLimitMessage(0, 10, 10)).toMatch(/10 rapporter det senaste dygnet/);
  });
});

describe('new accounts', () => {
  it('counts an account younger than a day as new', () => {
    expect(isNewAccount(new Date(NOW - 3 * 3600_000).toISOString(), NOW)).toBe(true);
    expect(isNewAccount(new Date(NOW - 3 * 86400_000).toISOString(), NOW)).toBe(false);
    expect(isNewAccount(null, NOW)).toBe(true);
  });
});

describe('quick checks', () => {
  it('finds what points straight at a person', () => {
    expect(quickFlags('Ring mig på 070-123 45 67')).toEqual(['telefonnummer']);
    expect(quickFlags('Han har personnummer 19900101-1234')).toContain('personnummer');
    expect(quickFlags('mejla anna@example.com')).toEqual(['e-postadress']);
    expect(quickFlags('se www.example.com')).toEqual(['länk']);
  });

  it('lets an ordinary report through', () => {
    expect(quickFlags('Rök från ett soprum på Storgatan 12, brandkåren är på väg')).toEqual([]);
    expect(quickFlags('Två bilar krockade vid rondellen kl 14.30')).toEqual([]);
  });
});

describe('the AI answer', () => {
  it('reads the JSON, also with words around it', () => {
    expect(parseVerdict('{"ok":true}')).toEqual({ ok: true, reason: '' });
    expect(parseVerdict('Svar: {"ok":false,"reason":"Namnger en privatperson"}')).toEqual({ ok: false, reason: 'Namnger en privatperson' });
    expect(parseVerdict('jag vet inte')).toBeNull();
    expect(parseVerdict('{"ok":"ja"}')).toBeNull();
  });

  it('gets the report as plain lines', () => {
    expect(reviewInput({ category: 'fire', title: 'Rök', description: '', area: null })).toBe('Kategori: fire\nRubrik: Rök\nPlats: -\nText: -');
  });
});

describe('shown or waiting', () => {
  it('holds what points out a person, what the AI stops, and new accounts', () => {
    expect(decideStatus({ newAccount: false, flags: ['telefonnummer'], verdict: null })).toEqual({ status: 'pending', reason: 'Innehåller telefonnummer' });
    expect(decideStatus({ newAccount: false, flags: [], verdict: { ok: false, reason: 'Namnger en privatperson' } })).toEqual({ status: 'pending', reason: 'Namnger en privatperson' });
    expect(decideStatus({ newAccount: true, flags: [], verdict: { ok: true, reason: '' } }).status).toBe('pending');
  });

  it('holds every other report too, with what the AI said, and shows an admin report at once', () => {
    expect(decideStatus({ newAccount: false, flags: [], verdict: { ok: true, reason: '' } })).toEqual({ status: 'pending', reason: 'AI-granskningen godkände den' });
    expect(decideStatus({ newAccount: false, flags: [], verdict: null })).toEqual({ status: 'pending', reason: 'AI-granskningen svarade inte' });
    expect(decideStatus({ admin: true, newAccount: false, flags: [], verdict: { ok: true, reason: '' } })).toEqual({ status: 'open', reason: null });
    expect(decideStatus({ admin: true, newAccount: true, flags: [], verdict: null }).status).toBe('open');
  });
});

describe('the mail about a report that waits', () => {
  it('says what it is, why it waits and where to approve it, with the words made safe', () => {
    const mail = pendingAlert({ category: 'Brand', title: 'Rök <b>stor</b>', description: '', area: 'Nacka', hasImage: true }, 'AI-granskningen godkände den', 'https://crimealert.se/admin');
    expect(mail.subject).toBe('Rapport att granska: Rök <b>stor</b>');
    expect(mail.html).toContain('Rök &lt;b&gt;stor&lt;/b&gt;');
    expect(mail.html).not.toContain('<b>stor');
    expect(mail.html).toContain('href="https://crimealert.se/admin"');
    expect(mail.text).toContain('Plats: Nacka\nText: -\nBild: Ja\nVarför den väntar: AI-granskningen godkände den');
  });
});
