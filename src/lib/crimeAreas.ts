// The areas inside a municipality. Polisen's monthly file gives SCB's DeSO areas (700 to 2 700
// people each, the finest level Polisen gives out); the reports name them by SCB's RegSO areas,
// roughly a neighbourhood or part of a town, each made of one or more DeSO (data/regso.json,
// built by scripts/omraden/regso.py).

import { zScore } from './reportedInsights';

export interface AreaRow {
  deso: string;
  category: string;
  reports: number;
}

export interface AreaSummary {
  /** RegSO code when the area has a name, else the DeSO code */
  id: string;
  name: string;
  total: number;
  /** Reports in the groups the report focuses on, or all of them without a focus */
  focus: number;
  /** The largest group, among the focused ones when there is a focus */
  top: string;
}

/** The named area a DeSO area lies in, or null when it is unknown */
export type AreaNames = (deso: string) => { id: string; name: string } | null;

/** Areas with fewer reports than this are not listed, so a single crime in a small area never stands out */
export const MIN_AREA_REPORTS = 5;

const KINDS: Record<string, string> = { A: 'landsbygd', B: 'tätort', C: 'centralort' };
/** "0180C4040" → "centralort": the letter after the municipality code says what kind of area it is */
export const areaKind = (deso: string) => KINDS[deso[4]] ?? '';

const isDeso = (deso: unknown): deso is string => typeof deso === 'string' && /^\d{4}[A-C]\d{4}$/.test(deso);

let names: Promise<AreaNames> | null = null;
/** SCB's RegSO names, loaded once and only when a report needs them */
export function loadAreaNames(): Promise<AreaNames> {
  names ??= import('@/data/regso.json')
    .then(({ default: data }) => {
      const { r, d } = data as unknown as { r: [string, string][]; d: Record<string, number> };
      return (deso: string) => {
        const found = r[d[deso]];
        return found ? { id: found[0], name: found[1] } : null;
      };
    })
    .catch((e) => { names = null; throw e; });
  return names;
}

/** One group in one area, against the rest of the municipality */
export interface AreaGroup {
  category: string;
  reports: number;
  /** Percent of the area's reports */
  share: number;
  /** Percent of the reports in the rest of the municipality */
  restShare: number;
  /** Clearly more or less common than in the rest of the municipality, else null */
  standing: 'vanligare' | 'ovanligare' | null;
}

export interface AreaProfile {
  id: string;
  name: string;
  total: number;
  groups: AreaGroup[];
  /** The DeSO areas it is made of, for fetching Polisen's headings there */
  desos: string[];
}

/** At |z| ≥ 3 chance alone gives a difference like this about once in 400 tries */
const SURE = 3;
/** And the share must differ by at least a quarter to be called more or less common */
const APART = 1.25;

/**
 * What is reported in one area, group by group, against the rest of the municipality: the share of
 * each group here and there, and whether the difference is more than chance. Null when the area is
 * not in the rows.
 */
export function areaProfile(rows: AreaRow[], id: string, areaNames?: AreaNames | null): AreaProfile | null {
  const here = new Map<string, number>();
  const rest = new Map<string, number>();
  const desos = new Set<string>();
  let name: string | null = null;
  for (const r of rows) {
    if (!isDeso(r.deso)) continue;
    const named = areaNames?.(r.deso);
    const inArea = (named?.id ?? r.deso) === id;
    if (inArea) {
      name ??= named?.name ?? `${r.deso}, ${areaKind(r.deso)}`;
      desos.add(r.deso);
    }
    const into = inArea ? here : rest;
    into.set(r.category, (into.get(r.category) ?? 0) + r.reports);
  }
  if (name === null) return null;
  const total = [...here.values()].reduce((a, b) => a + b, 0);
  const restTotal = [...rest.values()].reduce((a, b) => a + b, 0);
  const percent = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 100) : 0);
  const groups = [...here.entries()]
    .map(([category, reports]): AreaGroup => {
      const other = rest.get(category) ?? 0;
      const sure = restTotal > 0 && Math.abs(zScore(reports, other, total / restTotal)) >= SURE;
      const ratio = restTotal > 0 && other > 0 ? (reports / total) / (other / restTotal) : null;
      const standing = !sure || category === 'Övrigt' ? null
        : ratio === null || ratio >= APART ? 'vanligare' : ratio <= 1 / APART ? 'ovanligare' : null;
      return { category, reports, share: percent(reports, total), restShare: percent(other, restTotal), standing };
    })
    .sort((a, b) => Number(a.category === 'Övrigt') - Number(b.category === 'Övrigt') || b.reports - a.reports || a.category.localeCompare(b.category, 'sv'));
  return { id, name, total, groups, desos: [...desos].sort() };
}

/** The areas ranked by reports in the focused groups (all groups when focus is empty), the largest first */
export function summarizeAreas(rows: AreaRow[], focus: string[] = [], areaNames?: AreaNames | null, minReports = MIN_AREA_REPORTS): AreaSummary[] {
  const byArea = new Map<string, { name: string; groups: Map<string, number> }>();
  for (const r of rows) {
    if (!isDeso(r.deso)) continue;
    const named = areaNames?.(r.deso);
    const id = named?.id ?? r.deso;
    const area = byArea.get(id) ?? { name: named?.name ?? `${r.deso}, ${areaKind(r.deso)}`, groups: new Map<string, number>() };
    area.groups.set(r.category, (area.groups.get(r.category) ?? 0) + r.reports);
    byArea.set(id, area);
  }
  const inFocus = (g: string) => !focus.length || focus.includes(g);
  return [...byArea.entries()]
    .map(([id, { name, groups }]) => {
      const entries = [...groups.entries()];
      const focused = entries.filter(([g]) => inFocus(g) && g !== 'Övrigt').sort((a, b) => b[1] - a[1]);
      return {
        id,
        name,
        total: entries.reduce((n, [, c]) => n + c, 0),
        focus: entries.filter(([g]) => inFocus(g)).reduce((n, [, c]) => n + c, 0),
        top: focused[0]?.[0] ?? '',
      };
    })
    .filter((a) => a.total >= minReports)
    .sort((a, b) => b.focus - a.focus || b.total - a.total || a.name.localeCompare(b.name, 'sv'));
}
