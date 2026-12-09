import { describe, expect, it } from 'vitest';
import { askSystem } from '../../supabase/functions/ask-crimealert/ask';
import {
  areaMonths, chosenMonth, monthLabel, REPORTED_GROUPS, REPORTED_TOOLS, reportedAreas, reportedKommun, reportedRanking, shiftMonth,
  type MonthInfo, type MonthKommunRow,
} from '../../supabase/functions/ask-crimealert/reported';
import { CATEGORY_COLORS } from '@/lib/reportedCrimes';
import { KOMMUN_POPULATION } from '../../supabase/functions/_shared/data/population';

const month = (m: string, days: number): MonthInfo => ({ month: `${m}-01`, days, first_day: `${m}-01`, last_day: `${m}-28` });
const MONTHS = [month('2026-12', 6), month('2026-11', 30), month('2026-10', 31), month('2025-11', 21)];

const row = (kommun: string, reports: number, extra: Partial<MonthKommunRow> = {}): MonthKommunRow => ({
  kommun, reports, previous: 0, last_year: 0, categories: { Stöld: reports }, previous_categories: {}, last_year_categories: {}, ...extra,
});

describe('the months', () => {
  it('answers about the newest whole month, not a month just begun', () => {
    expect(chosenMonth(MONTHS)?.month).toBe('2026-11-01');
    expect(chosenMonth([month('2026-12', 4)])?.month).toBe('2026-12-01');
    expect(chosenMonth([])).toBeNull();
  });

  it('names and moves months', () => {
    expect(monthLabel('2026-11-01')).toBe('november 2026');
    expect(shiftMonth('2026-01-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-11', -12)).toBe('2025-11');
  });

  it('groups the crimes as the site does', () => {
    expect([...REPORTED_GROUPS].sort()).toEqual(Object.keys(CATEGORY_COLORS).sort());
  });
});

describe('anmalda_brott_kommun', () => {
  const all = [
    row('Malmö', 4000, { previous: 3800, last_year: 5000, categories: { Stöld: 1500, Våld: 300 }, last_year_categories: { Våld: 400 } }),
    row('Lund', 900),
    row('Kungälv', 200),
  ];

  it('gives the level, the country, the place and the changes', () => {
    const r = reportedKommun({ sort: 'alla' }, 'Malmö', MONTHS, [
      { month: '2026-11-01', category: 'Stöld', reports: 1500 }, { month: '2026-11-01', category: 'Våld', reports: 300 },
      { month: '2026-10-01', category: 'Stöld', reports: 1400 },
    ], all) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(r.manad).toBe('november 2026');
    expect(r.antal).toBe(4000);
    expect(r.per_100_000_invanare).toBeCloseTo((4000 / KOMMUN_POPULATION['Malmö']) * 100_000, 0);
    expect(r.plats_bland_kommunerna.plats).toBe(1);
    expect(r.manaden_innan).toEqual({ manad: 'oktober 2026', antal: 3800, hel_manad: true, forandring_procent: 5 });
    // November 2025 has only dygnslistor's 21 days, still a whole month
    expect(r.samma_manad_i_fjol.forandring_procent).toBe(-20);
    expect(r.per_sort.map((g: { sort: string }) => g.sort)).toEqual(['Stöld', 'Våld']);
    expect(r.manad_for_manad[0]).toEqual({ manad: 'november 2026', antal: 1800, hel_manad: true });
  });

  it('counts one sort', () => {
    const r = reportedKommun({ sort: 'Våld' }, 'Malmö', MONTHS, [], all) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(r.antal).toBe(300);
    expect(r.samma_manad_i_fjol.antal).toBe(400);
    expect(r.per_sort).toBeUndefined();
  });

  it('says when nothing is uploaded', () => {
    expect(reportedKommun({ sort: 'alla' }, 'Malmö', [], [], [])).toHaveProperty('error');
  });
});

describe('anmalda_brott_ranking', () => {
  it('ranks per invånare, the lowest including kommuner without reports', () => {
    const all = [row('Malmö', 4000), row('Lund', 900), row('Kungälv', 200)];
    const high = reportedRanking({ sort: 'alla', ordning: 'hogst', min_invanare: 40000 }, MONTHS, all) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(high.hogst[0].kommun).toBe('Malmö');
    const low = reportedRanking({ sort: 'alla', ordning: 'lagst', min_invanare: 40000 }, MONTHS, all) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(low.lagst[0].antal).toBe(0);
    expect(low.lagst.every((k: { invanare: number }) => k.invanare >= 40000)).toBe(true);
  });
});

describe('anmalda_brott_omraden', () => {
  it('counts the newest monthly files in a row, as many as asked', () => {
    expect(areaMonths(MONTHS, 3)).toEqual({ from: '2026-10-01', to: '2026-11-28', months: 2 });
    expect(areaMonths(MONTHS, 1)).toEqual({ from: '2026-11-01', to: '2026-11-28', months: 1 });
    expect(areaMonths([month('2026-11', 21)], 3)).toBeNull();
  });

  const period = { from: '2026-09-01', to: '2026-11-30', months: 3 };
  // Rinkeby is nine DeSO; Västra Farsta Strand-Farstanäset one
  const rows = [
    { deso: '0180C6070', category: 'Våld', reports: 30 },
    { deso: '0180C6090', category: 'Stöld', reports: 15 },
    { deso: '0180C1030', category: 'Stöld', reports: 20 },
  ];

  it('ranks the named areas by their size and finds one asked about', () => {
    const r = reportedAreas({ sort: 'alla', ordning: 'mest', omrade: 'rinkeby' }, 'Stockholm', period, rows) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(r.antal_i_kommunen).toBe(65);
    expect(r.mest[0]).toMatchObject({ omrade: 'Västra Farsta Strand-Farstanäset', antal: 20, smaomraden: 1, per_smaomrade: 20 });
    expect(r.mest[1]).toMatchObject({ omrade: 'Rinkeby', antal: 45, smaomraden: 9, per_smaomrade: 5 });
    expect(r.sokt_omrade[0].vanligast).toEqual([{ sort: 'Våld', antal: 30 }, { sort: 'Stöld', antal: 15 }]);
  });

  it('lists the least too, areas without reports first', () => {
    const r = reportedAreas({ sort: 'Våld', ordning: 'minst', omrade: '' }, 'Stockholm', period, rows) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(r.minst[0].antal).toBe(0);
    expect(r.sokt_omrade).toBeUndefined();
  });

  it('says when the monthly files are missing', () => {
    expect(reportedAreas({ sort: 'alla', ordning: 'mest', omrade: '' }, 'Stockholm', period, [])).toHaveProperty('error');
  });
});

describe('the instructions', () => {
  it('tell Pro about the lists, and free accounts what Pro would add', () => {
    expect(askSystem(Date.now(), true)).toContain('anmalda_brott_omraden');
    expect(askSystem(Date.now(), false)).not.toContain('anmalda_brott_omraden');
    expect(askSystem(Date.now(), false)).toContain('Användaren har inte Pro');
    expect(askSystem(Date.now())).toContain('Tala inte om dina verktyg');
  });

  it('has strict tools with every field required', () => {
    for (const t of REPORTED_TOOLS) expect(t.input_schema.required).toEqual(Object.keys(t.input_schema.properties));
  });
});
