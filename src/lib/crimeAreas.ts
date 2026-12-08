// The areas inside a municipality: SCB's DeSO areas (700 to 2 700 people each), the finest level
// Polisen gives out. Only Polisen's monthly file has them (reported_crime_areas).

export interface AreaRow {
  deso: string;
  category: string;
  reports: number;
}

export interface AreaSummary {
  deso: string;
  kind: string;
  total: number;
  /** Reports in the groups the report focuses on, or all of them without a focus */
  focus: number;
  /** The largest group, among the focused ones when there is a focus */
  top: string;
}

/** Areas with fewer reports than this are not listed, so a single crime in a small area never stands out */
export const MIN_AREA_REPORTS = 5;

const KINDS: Record<string, string> = { A: 'Landsbygd', B: 'Tätort', C: 'Centralort' };
/** "0180C4040" → "Centralort": the letter after the municipality code says what kind of area it is */
export const areaKind = (deso: string) => KINDS[deso[4]] ?? '';

/** The areas ranked by reports in the focused groups (all groups when focus is empty), the largest first */
export function summarizeAreas(rows: AreaRow[], focus: string[] = []): AreaSummary[] {
  const byArea = new Map<string, Map<string, number>>();
  for (const r of rows) {
    if (typeof r.deso !== 'string' || !/^\d{4}[A-C]\d{4}$/.test(r.deso)) continue;
    const groups = byArea.get(r.deso) ?? new Map<string, number>();
    groups.set(r.category, (groups.get(r.category) ?? 0) + r.reports);
    byArea.set(r.deso, groups);
  }
  const inFocus = (g: string) => !focus.length || focus.includes(g);
  return [...byArea.entries()]
    .map(([deso, groups]) => {
      const entries = [...groups.entries()];
      const focused = entries.filter(([g]) => inFocus(g) && g !== 'Övrigt').sort((a, b) => b[1] - a[1]);
      return {
        deso,
        kind: areaKind(deso),
        total: entries.reduce((n, [, c]) => n + c, 0),
        focus: entries.filter(([g]) => inFocus(g)).reduce((n, [, c]) => n + c, 0),
        top: focused[0]?.[0] ?? '',
      };
    })
    .filter((a) => a.total >= MIN_AREA_REPORTS)
    .sort((a, b) => b.focus - a.focus || b.total - a.total || a.deso.localeCompare(b.deso));
}
