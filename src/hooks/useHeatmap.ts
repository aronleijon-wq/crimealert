import { useEffect, useState } from 'react';
import { heatAreas, type HeatArea } from '@/lib/heatmap';
import { reportedRpc } from '@/lib/reportedCrimeRpc';

/** The Värmekarta's month: every area with at least five reported crimes, where it lies */
export interface HeatmapMonth {
  /** "2026-11-01" */
  month: string;
  areas: HeatArea[];
  /** Crimes per DeSO area */
  reports: Record<string, number>;
}

const KEEP_MS = 30 * 60 * 1000;
let cached: { at: number; data: Promise<HeatmapMonth | null> } | null = null;

/**
 * The month for the map, fetched once per half hour: the sums from heatmap_month, and where each
 * area lies from src/data/desoPoints.json (SCB's DeSO areas, scripts/omraden/deso_points.py),
 * loaded only when the Värmekarta is opened.
 */
export function loadHeatmap(now = Date.now()): Promise<HeatmapMonth | null> {
  if (cached && now - cached.at < KEEP_MS) return cached.data;
  const data = Promise.all([
    reportedRpc<{ month: string | null; areas: Record<string, number> }>('heatmap_month'),
    import('@/data/desoPoints.json').then((m) => (m.default ?? m) as unknown as Record<string, [number, number]>),
  ]).then(([{ data: month, error }, points]) => {
    if (error || !month?.month) throw new Error(error?.message ?? 'Ingen månad');
    const reports = month.areas ?? {};
    return { month: month.month, areas: heatAreas(reports, points), reports };
  });
  cached = { at: now, data };
  // A failure is asked again next time, not kept for half an hour
  data.catch(() => { if (cached?.data === data) cached = null; });
  return data;
}

export function useHeatmap(enabled: boolean): { data: HeatmapMonth | null; failed: boolean } {
  const [state, setState] = useState<{ data: HeatmapMonth | null; failed: boolean }>({ data: null, failed: false });
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    setState((s) => (s.failed ? { data: s.data, failed: false } : s));
    loadHeatmap().then(
      (data) => { if (live) setState({ data, failed: false }); },
      () => { if (live) setState((s) => ({ data: s.data, failed: true })); },
    );
    return () => { live = false; };
  }, [enabled]);
  return state;
}
