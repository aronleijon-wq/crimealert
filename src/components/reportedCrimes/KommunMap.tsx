import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { KOMMUN_COORDINATES } from '@/data/kommuner';
import { KOMMUN_POPULATION } from '@/data/kommunPopulation';
import { formatTimes } from '@/lib/reportedInsights';
import { MIN_RANKED_REPORTS, perTenThousand, SWEDEN_POPULATION, type KommunMonthRow } from '@/lib/reportedCrimeSummary';
import { decimal, formatCount } from './ReportedCrimeParts';
import { useLightWeb } from '@/hooks/useTheme';

// One dot per municipality, even where the list has a name twice
const DOTS = [...new Map(KOMMUN_COORDINATES.map((k) => [k.name, { name: k.name, lat: k.lat, lng: k.lng }])).values()];
/** The map's ground, drawn round each dot so dots that overlap stay apart */
const SURFACE = { dark: '#1c1c1e', light: '#ffffff' };
const TILES = {
  dark: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  light: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
};
/** A dot too small to compare */
const FEW = { dark: 'rgba(235,235,245,0.35)', light: 'rgba(60,60,67,0.3)' };
const SWEDEN_CENTER: L.LatLngTuple = [62.6, 16.4];
const MIN_ZOOM = 4;
/** Leaflet's own controls and labels, dark like the card */
const MAP_STYLE = `
.ca-kommun-map.leaflet-container { background: #1c1c1e; font: inherit; }
.ca-kommun-map .leaflet-control-zoom { border: 0; box-shadow: 0 1px 4px rgba(0,0,0,.5); border-radius: 10px; overflow: hidden; }
.ca-kommun-map .leaflet-control-zoom a { background: #2c2c2e; color: #fff; border-bottom-color: rgba(84,84,88,.65); width: 34px; height: 34px; line-height: 34px; }
.ca-kommun-map .leaflet-control-zoom a:hover { background: #3a3a3c; }
.ca-kommun-map .leaflet-control-zoom a.leaflet-disabled { background: #2c2c2e; color: rgba(235,235,245,.3); }
.ca-kommun-map .leaflet-control-attribution { background: rgba(28,28,30,.7); color: rgba(235,235,245,.5); font-size: 10px; }
.ca-kommun-map .leaflet-control-attribution a { color: rgba(235,235,245,.6); }
.ca-kommun-map .leaflet-tooltip { background: #2c2c2e; color: #fff; border: 0; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,.5); font-size: 13px; font-weight: 600; }
.ca-kommun-map .leaflet-tooltip-top:before { border-top-color: #2c2c2e; }
html:not(.dark):not(.native-app) .ca-kommun-map.leaflet-container { background: #f2f2f7; }
html:not(.dark):not(.native-app) .ca-kommun-map .leaflet-control-zoom { box-shadow: 0 1px 4px rgba(0,0,0,.15); }
html:not(.dark):not(.native-app) .ca-kommun-map .leaflet-control-zoom a { background: #fff; color: #000; border-bottom-color: rgba(60,60,67,.2); }
html:not(.dark):not(.native-app) .ca-kommun-map .leaflet-control-zoom a:hover { background: #f2f2f7; }
html:not(.dark):not(.native-app) .ca-kommun-map .leaflet-control-zoom a.leaflet-disabled { background: #fff; color: rgba(60,60,67,.3); }
html:not(.dark):not(.native-app) .ca-kommun-map .leaflet-control-attribution { background: rgba(255,255,255,.75); color: rgba(60,60,67,.6); }
html:not(.dark):not(.native-app) .ca-kommun-map .leaflet-control-attribution a { color: rgba(60,60,67,.7); }
html:not(.dark):not(.native-app) .ca-kommun-map .leaflet-tooltip { background: #fff; color: #000; box-shadow: 0 2px 8px rgba(0,0,0,.18); }
html:not(.dark):not(.native-app) .ca-kommun-map .leaflet-tooltip-top:before { border-top-color: #fff; }
`;

/** Larger dots the closer one looks */
const radiusAt = (zoom: number, ranked: boolean) => (ranked ? 4 + Math.max(0, zoom - MIN_ZOOM) * 1.6 : 2.2 + Math.max(0, zoom - MIN_ZOOM) * 0.8);

/**
 * Two hues for lower and higher than the country, gray around it; the strong steps are lighter so
 * they stand out on the dark card, and darker on the light one (light mode on the website). Checked for colour blindness with the dataviz palette validator.
 */
const BINS = [
  { label: 'Mycket lägre', max: 0.67, color: '#6aa6f0', light: '#1e57a8' },
  { label: 'Lägre', max: 0.9, color: '#3a6fb0', light: '#5f97dc' },
  { label: 'Som riket', max: 1.1, color: '#5a5a5f', light: '#c4c4c8' },
  { label: 'Högre', max: 1.5, color: '#b5513a', light: '#e8825c' },
  { label: 'Mycket högre', max: Infinity, color: '#f0866a', light: '#b0341b' },
];
const binOf = (ratio: number) => BINS.find((b) => ratio < b.max) ?? BINS[BINS.length - 1];
/** On a light map the strong steps are the dark ones instead */
const binColor = (b: (typeof BINS)[number], light: boolean) => (light ? b.light : b.color);

interface Value { reports: number; perTenK: number | null; ratio: number | null }

/**
 * Sweden as a real map with a dot at each municipality's seat, coloured by its reports per
 * inhabitant against the country, for all crimes or one group. It zooms (pinch, the buttons, or the
 * scroll wheel once clicked) and pans; pointing at a dot shows its numbers and a tap picks it.
 */
const KommunMap = ({ rows, category, selected, onSelect }: { rows: KommunMonthRow[]; category: string | null; selected: string | null; onSelect: (kommun: string) => void }) => {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const pick = useRef(onSelect);
  pick.current = onSelect;
  const [hover, setHover] = useState<string | null>(null);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const light = useLightWeb();
  const tone = light ? 'light' : 'dark';

  const values = useMemo(() => {
    const count = (r: KommunMonthRow) => (category ? r.categories[category] ?? 0 : r.reports);
    const riket = perTenThousand(rows.reduce((n, r) => n + count(r), 0), SWEDEN_POPULATION);
    const result = new Map<string, Value>();
    for (const r of rows) {
      const perTenK = perTenThousand(count(r), KOMMUN_POPULATION[r.kommun] ?? 0);
      result.set(r.kommun, { reports: count(r), perTenK, ratio: perTenK !== null && riket && count(r) >= MIN_RANKED_REPORTS ? perTenK / riket : null });
    }
    return result;
  }, [rows, category]);

  // The map, once
  useEffect(() => {
    if (!box.current || map.current) return;
    const m = L.map(box.current, {
      center: SWEDEN_CENTER,
      zoom: (box.current.clientWidth || 0) > 560 ? MIN_ZOOM + 1 : MIN_ZOOM,
      minZoom: MIN_ZOOM,
      maxZoom: 11,
      maxBounds: [[52, 2], [72, 34]],
      // The page scrolls past the map until it is clicked; then the wheel zooms
      scrollWheelZoom: false,
      attributionControl: true,
    });
    L.tileLayer(TILES[tone], { maxZoom: 16, attribution: '&copy; Esri &copy; OpenStreetMap' }).addTo(m);
    m.attributionControl.setPrefix(false);
    m.on('click', () => m.scrollWheelZoom.enable());
    m.on('mouseout', () => m.scrollWheelZoom.disable());
    m.on('zoomend', () => setZoom(m.getZoom()));
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    setZoom(m.getZoom());
    return () => { m.remove(); map.current = null; layer.current = null; };
  }, [tone]);

  // The dots: drawn again when the numbers, the choice or the zoom change; coloured ones last, on top
  useEffect(() => {
    const group = layer.current;
    // Without SVG (very old browsers, the test runner) the dots cannot be drawn
    if (!group || !L.Browser.svg) return;
    group.clearLayers();
    const dots = [...DOTS].sort((a, b) => Number(values.get(a.name)?.ratio != null) - Number(values.get(b.name)?.ratio != null) || Number(a.name === selected) - Number(b.name === selected));
    for (const d of dots) {
      const v = values.get(d.name);
      const ranked = v?.ratio != null;
      const chosen = d.name === selected;
      L.circleMarker([d.lat, d.lng], {
        radius: radiusAt(zoom, ranked) + (chosen ? 2 : 0),
        fillColor: ranked ? binColor(binOf(v!.ratio!), light) : FEW[tone],
        fillOpacity: ranked ? 0.95 : 0.6,
        color: chosen ? (light ? '#000000' : '#ffffff') : SURFACE[tone],
        weight: chosen ? 2.5 : 1,
      })
        .bindTooltip(d.name, { direction: 'top', offset: [0, -4] })
        .on('mouseover', () => setHover(d.name))
        .on('mouseout', () => setHover(null))
        .on('click', () => pick.current(d.name))
        .addTo(group);
    }
  }, [values, selected, zoom, light, tone]);

  // A municipality picked elsewhere (the list, the search at the top) is brought into view
  useEffect(() => {
    const m = map.current;
    const d = selected ? DOTS.find((x) => x.name === selected) : undefined;
    if (!m || !d) return;
    if (!m.getBounds().pad(-0.15).contains([d.lat, d.lng])) m.setView([d.lat, d.lng], Math.max(m.getZoom(), 6));
  }, [selected]);

  const shown = hover ?? selected;
  const value = shown ? values.get(shown) : undefined;

  return (
    <div>
      <p className="min-h-[2.5rem] text-[13px] leading-snug text-muted-foreground" aria-live="polite">
        {shown ? (
          <>
            <span className="font-semibold text-foreground">{shown}</span>
            {value?.perTenK != null ? (
              <>: {decimal(value.perTenK)} per 10 000 inv., {formatCount(value.reports)} st.{value.ratio !== null && <> {formatTimes(value.ratio)} gånger riket.</>}</>
            ) : ': inga anmälningar.'}
            {value && value.ratio === null && value.reports > 0 && <> För få för att jämföra.</>}
          </>
        ) : 'Zooma och dra i kartan. Tryck på en kommun för att se dess siffror.'}
      </p>
      <style>{MAP_STYLE}</style>
      <div
        ref={box}
        role="region"
        aria-label={`Karta över Sveriges kommuner: anmälda brott${category ? ` (${category.toLowerCase()})` : ''} per invånare jämfört med riket. Listan bredvid visar samma siffror.`}
        className="ca-kommun-map mt-1 h-[440px] w-full overflow-hidden rounded-xl bg-[#1c1c1e]"
      />
      <ul className="mt-3 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground" aria-label="Färger">
        {BINS.map((b) => (
          <li key={b.label} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: binColor(b, light) }} aria-hidden />{b.label}
          </li>
        ))}
        <li className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full" style={{ background: FEW[tone] }} aria-hidden />För få</li>
      </ul>
      <p className="mt-2 text-center text-[12px] text-muted-foreground">Per invånare jämfört med riket. Som riket betyder inom 10 %. Varje prick är kommunens centralort.</p>
    </div>
  );
};

export default KommunMap;
