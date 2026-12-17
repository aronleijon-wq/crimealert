// Värmekartan on the map page: the reported crimes of the latest whole month per DeSO area
// (heatmap_month), drawn as glowing heat over Apple's map (lib/appleHeatOverlay). This file is the
// part without a map: where the areas lie on the flat map, how they are summed on the screen, the
// colours, and the scale the legend shows, which follows the zoom so it means the same at every
// level (a country's worth of areas in one glow, or one area on its own).

/** One DeSO area with its month's reported crimes, and where it lies on the flat map (0 to 1) */
export interface HeatArea {
  deso: string;
  lat: number;
  lng: number;
  /** Web Mercator, as MapKit's MapRect: x from the date line eastwards, y from the north */
  x: number;
  y: number;
  reports: number;
}

/** Web Mercator for a place, in the 0–1 square MapKit's MapPoint and MapRect use */
export function mercator(lat: number, lng: number): { x: number; y: number } {
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return { x: (lng + 180) / 360, y: 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI) };
}

/** The areas the month has, where the place file knows where they lie */
export function heatAreas(counts: Record<string, number>, points: Record<string, [number, number]>): HeatArea[] {
  const out: HeatArea[] = [];
  for (const [deso, reports] of Object.entries(counts)) {
    const p = points[deso];
    if (!p || !(reports > 0)) continue;
    out.push({ deso, lat: p[0], lng: p[1], ...mercator(p[0], p[1]), reports });
  }
  return out;
}

/**
 * The colour scale: how many crimes make the reddest red, and the steps the legend names. It is
 * worked out from the crimes themselves (heatScale), so a quiet view and a busy one both show
 * where it is most, and the legend says in numbers what each colour means.
 */
export interface HeatTier {
  /** What the reddest red stands for, and more */
  max: number;
  /** The legend's steps, reddest first */
  steps: number[];
  /** How far out the map is: "Sverige", "Län", "Kommun" or "Område" */
  level: string;
}

/** The legend before the heat is first drawn */
export const HEAT_START: HeatTier = { max: 1000, steps: [1000, 500, 300, 200, 100], level: 'Sverige' };

/** How far out the map is, by the height of the view in degrees of latitude */
export function heatLevel(latSpan: number): string {
  return latSpan >= 6 ? 'Sverige' : latSpan >= 1.6 ? 'Län' : latSpan >= 0.35 ? 'Kommun' : 'Område';
}

/** 1, 2, 2.5, 3 or 5 times a power of ten, the nearest to n (or the next above, with up) */
export function niceNumber(n: number, up = false): number {
  if (!(n > 0)) return 0;
  const power = 10 ** Math.floor(Math.log10(n));
  const choices = [1, 2, 2.5, 3, 5, 10].map((c) => c * power);
  return up ? choices.find((c) => c >= n * 0.999)! : choices.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a));
}

/** The value `share` of the way up the sorted numbers */
const percentile = (sorted: number[], share: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] : 0);

/**
 * The scale from the heat at each glow's middle: in all of Sweden at this zoom, and in view. The
 * hottest per cent or so are the reddest red, rounded to an even number, so moving the map seldom
 * changes it; never less than 10, so a handful of crimes never looks red.
 */
export function heatScale(everywhere: number[], inView: number[], level: string): HeatTier {
  const all = [...everywhere].sort((a, b) => a - b);
  const here = [...inView].sort((a, b) => a - b);
  const max = niceNumber(Math.max(10, percentile(all, 0.98), percentile(here, 0.92)), true);
  // Two figures at most: 1 000, 500, 300, 200, 100 or 5 000, 2 500, 1 500, 1 000, 500
  const round = (n: number) => { const p = 10 ** Math.max(0, Math.floor(Math.log10(n)) - 1); return Math.round(n / p) * p; };
  const steps = [1, 0.5, 0.3, 0.2, 0.1].map((f) => round(max * f));
  return { max, steps: [...new Set(steps)], level };
}

/** The glow's radius in CSS pixels: about two kilometres, never smaller than 18 or larger than 90 */
export function heatRadius(pixelsPerKm: number): number {
  return Math.round(Math.max(18, Math.min(90, pixelsPerKm * 2)));
}

/** How much of a glow's crimes reach `d` (squared distance as a share of the radius squared): 1 in the middle, 0 at the edge */
export const heatKernel = (d: number) => (d >= 1 ? 0 : Math.exp(-4.5 * d) * (1 - d));

/**
 * The heat at each glow's middle: its own crimes and what reaches it from the glows around.
 * `radius` is in the same units as the glows' places; the grid lets each look only nearby.
 */
export function heatPeaks(cells: HeatCell[], radius: number): number[] {
  const grid = new Map<string, HeatCell[]>();
  const key = (x: number, y: number) => `${Math.floor(x / radius)}:${Math.floor(y / radius)}`;
  for (const c of cells) {
    const k = key(c.x, c.y);
    const list = grid.get(k);
    if (list) list.push(c); else grid.set(k, [c]);
  }
  const r2 = radius * radius;
  return cells.map((c) => {
    const gx = Math.floor(c.x / radius);
    const gy = Math.floor(c.y / radius);
    let sum = 0;
    for (let x = gx - 1; x <= gx + 1; x++) {
      for (let y = gy - 1; y <= gy + 1; y++) {
        for (const o of grid.get(`${x}:${y}`) ?? []) sum += o.reports * heatKernel(((o.x - c.x) ** 2 + (o.y - c.y) ** 2) / r2);
      }
    }
    return sum;
  });
}

/** A glow: the areas of one square of the grid summed, at their middle weighted by their crimes (flat map, 0 to 1) */
export interface HeatCell {
  x: number;
  y: number;
  reports: number;
  desos: string[];
}

/**
 * The areas summed per square of a grid laid on the flat map, `size` wide. The grid lies still on
 * the map, so moving the map never changes the sums, only zooming does.
 */
export function heatCells(areas: HeatArea[], size: number): HeatCell[] {
  const grid = new Map<string, { sx: number; sy: number; reports: number; desos: string[] }>();
  for (const a of areas) {
    const key = `${Math.floor(a.x / size)}:${Math.floor(a.y / size)}`;
    const g = grid.get(key);
    if (g) { g.sx += a.x * a.reports; g.sy += a.y * a.reports; g.reports += a.reports; g.desos.push(a.deso); }
    else grid.set(key, { sx: a.x * a.reports, sy: a.y * a.reports, reports: a.reports, desos: [a.deso] });
  }
  return [...grid.values()].map((g) => ({ x: g.sx / g.reports, y: g.sy / g.reports, reports: g.reports, desos: g.desos }));
}

/** The grid's square for a zoom: about `px` pixels, rounded to a power of two so small zooms keep the same sums */
export const gridSize = (px: number, pixelsPerUnit: number) => 2 ** Math.round(Math.log2(px / pixelsPerUnit));

/** Latitude at a height on the flat map */
export const latitudeAt = (y: number) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

/** Pixels per kilometre at a height on the flat map, when the map shows `pixelsPerUnit` pixels per unit */
export const pixelsPerKm = (pixelsPerUnit: number, y: number) => pixelsPerUnit / (40075 * Math.cos((latitudeAt(y) * Math.PI) / 180));

/**
 * How strongly a place with `reports` around it shines on this scale, 0 to 1. Bent a little, so
 * quieter places still show, and the reddest red is the scale's max and above.
 */
export const heatStrength = (reports: number, tier: HeatTier) => Math.min(1, (Math.max(0, reports) / tier.max) ** 0.6);

// A faint warm glow for a little, through amber and orange, to a deep red for the most. Never
// quite solid, so the map's streets and names still show through the reddest red
const STOPS: [number, [number, number, number], number][] = [
  [0, [255, 176, 64], 0],
  [0.12, [255, 166, 58], 84],
  [0.3, [255, 136, 42], 142],
  [0.5, [255, 98, 34], 176],
  [0.7, [250, 58, 36], 196],
  [0.87, [234, 28, 44], 208],
  [1, [205, 10, 48], 216],
];

/** Colour and opacity for each of the 256 heat levels, as RGBA bytes */
export function heatPalette(): Uint8ClampedArray {
  const out = new Uint8ClampedArray(256 * 4);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    const upper = Math.max(1, STOPS.findIndex(([at]) => at >= t));
    const [a, ca, oa] = STOPS[upper - 1];
    const [b, cb, ob] = STOPS[upper];
    const f = b === a ? 0 : (t - a) / (b - a);
    for (let c = 0; c < 3; c++) out[i * 4 + c] = Math.round(ca[c] + (cb[c] - ca[c]) * f);
    out[i * 4 + 3] = i === 0 ? 0 : Math.round(oa + (ob - oa) * f);
  }
  return out;
}

/** The colour a step of the legend shows, as CSS */
export function heatColor(strength: number): string {
  const p = heatPalette();
  const i = Math.round(Math.max(0, Math.min(1, strength)) * 255) * 4;
  return `rgb(${p[i]}, ${p[i + 1]}, ${p[i + 2]})`;
}

/** "1 000+" for the reddest step, "500" for the others */
export const stepLabel = (n: number, first: boolean) => `${n.toLocaleString('sv-SE')}${first ? '+' : ''}`;

/**
 * What a tapped glow is called: its neighbourhood and municipality when it is one neighbourhood,
 * the municipality when it is one, else the two municipalities with the most crimes.
 */
export function heatPlace(desos: string[], reportsOf: (deso: string) => number, neighbourhood: (deso: string) => string | null, kommuner: Record<string, string>): string {
  const kommunOf = (d: string) => kommuner[d.slice(0, 4)] ?? '';
  const names = new Set(desos.map((d) => neighbourhood(d) ?? d));
  const towns = new Map<string, number>();
  for (const d of desos) towns.set(kommunOf(d), (towns.get(kommunOf(d)) ?? 0) + reportsOf(d));
  const ranked = [...towns.entries()].filter(([t]) => t).sort((a, b) => b[1] - a[1]).map(([t]) => t);
  if (ranked.length <= 1) {
    const only = names.size === 1 ? neighbourhood(desos[0]) : null;
    return [only, ranked[0]].filter(Boolean).join(', ') || 'Området';
  }
  return ranked.length === 2 ? `${ranked[0]} och ${ranked[1]}` : `${ranked[0]}, ${ranked[1]} med flera`;
}

/** "november 2026" for the month the map shows */
export const heatMonthLabel = (month: string) =>
  new Date(`${month}T12:00:00Z`).toLocaleDateString('sv-SE', { month: 'long', year: 'numeric', timeZone: 'Europe/Stockholm' });
