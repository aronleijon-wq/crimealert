import { describe, expect, it } from 'vitest';
import { decideReport, parseVerdict, quickFlags, rateLimitMessage, REVIEW_SYSTEM, reviewInput } from '../../supabase/functions/_shared/reportReview';

describe('limits per person', () => {
  it('lets 3 an hour and 10 a day through, then says why not', () => {
    expect(rateLimitMessage(2, 9, 10)).toBeNull();
    expect(rateLimitMessage(3, 3, 10)).toMatch(/3 rapporter den senaste timmen/);
    expect(rateLimitMessage(0, 10, 10)).toMatch(/10 rapporter det senaste dygnet/);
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

describe('shown or turned away, by the AI alone', () => {
  it('shows what the AI lets through', () => {
    expect(decideReport({ flags: [], verdict: { ok: true, reason: '' } })).toEqual({ status: 'open' });
  });

  it('turns away what points out a person, with what to remove', () => {
    expect(decideReport({ flags: ['telefonnummer'], verdict: null })).toEqual({
      status: 'rejected', message: 'Rapporten kan inte visas eftersom den innehåller telefonnummer. Ta bort det och skicka igen.',
    });
    expect(decideReport({ flags: ['telefonnummer', 'e-postadress', 'länk'], verdict: null })).toMatchObject({
      message: expect.stringContaining('telefonnummer, e-postadress och länk'),
    });
  });

  it('turns away what the AI stops, with its reason', () => {
    expect(decideReport({ flags: [], verdict: { ok: false, reason: 'Handlar om en fest.' } })).toEqual({
      status: 'rejected', message: 'Rapporten kan inte visas: Handlar om en fest. Skriv bara vad som händer, utan namn.',
    });
    expect(decideReport({ flags: [], verdict: { ok: false, reason: '' } })).toMatchObject({ message: 'Rapporten kan inte visas. Skriv bara vad som händer, utan namn.' });
  });

  it('saves nothing when the AI gave no answer, so nothing unread is shown', () => {
    expect(decideReport({ flags: [], verdict: null })).toMatchObject({ status: 'retry' });
  });

  it('shows an admin report at once', () => {
    expect(decideReport({ admin: true, flags: ['länk'], verdict: null })).toEqual({ status: 'open' });
  });

  it('tells the AI that nobody reads after it, and what to stop', () => {
    expect(REVIEW_SYSTEM).toContain('Ingen människa läser dem efter dig');
    expect(REVIEW_SYSTEM).toContain('Sjukt pregame');
    expect(REVIEW_SYSTEM).toContain('Är du osäker');
  });
});
