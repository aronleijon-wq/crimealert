import { useMemo, useRef, useState } from 'react';
import { fitSweden, SWEDEN_SHAPES } from '@/components/landing/swedenGeo';
import { KOMMUN_COORDINATES } from '@/data/kommuner';
import { KOMMUN_POPULATION } from '@/data/kommunPopulation';
import { formatTimes } from '@/lib/reportedInsights';
import { MIN_RANKED_REPORTS, perTenThousand, SWEDEN_POPULATION, type KommunMonthRow } from '@/lib/reportedCrimeSummary';
import { decimal, formatCount } from './ReportedCrimeParts';

const WIDTH = 200;
const HEIGHT = 430;
const { toPixel } = fitSweden(WIDTH, HEIGHT, 6);
const SWEDEN_PATH = SWEDEN_SHAPES.map(
  (shape) => `M${shape.map(([lat, lng]) => toPixel(lat, lng).map((n) => n.toFixed(1)).join(' ')).join(' L')} Z`,
).join(' ');
// One dot per municipality, even where the list has a name twice
const DOTS = [...new Map(KOMMUN_COORDINATES.map((k) => [k.name, { name: k.name, xy: toPixel(k.lat, k.lng) }])).values()];
/** The surface of the card, drawn round each dot so dots that overlap stay apart */
const SURFACE = '#1c1c1e';

/**
 * Two hues for lower and higher than the country, gray around it; the strong steps are lighter so
 * they stand out on the dark card. Checked for colour blindness with the dataviz palette validator.
 */
const BINS = [
  { label: 'Mycket lägre', max: 0.67, color: '#6aa6f0' },
  { label: 'Lägre', max: 0.9, color: '#3a6fb0' },
  { label: 'Som riket', max: 1.1, color: '#5a5a5f' },
  { label: 'Högre', max: 1.5, color: '#b5513a' },
  { label: 'Mycket högre', max: Infinity, color: '#f0866a' },
];
const binOf = (ratio: number) => BINS.find((b) => ratio < b.max) ?? BINS[BINS.length - 1];

interface Value { reports: number; perTenK: number | null; ratio: number | null }

/**
 * Sweden with a dot at each municipality's seat, coloured by its reports per inhabitant against
 * the country, for all crimes or one group. Pointing at a dot shows its numbers; a tap picks it.
 */
const KommunMap = ({ rows, category, selected, onSelect }: { rows: KommunMonthRow[]; category: string | null; selected: string | null; onSelect: (kommun: string) => void }) => {
  const svg = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<string | null>(null);

  const values = useMemo(() => {
    const count = (r: KommunMonthRow) => (category ? r.categories[category] ?? 0 : r.reports);
    const riket = perTenThousand(rows.reduce((n, r) => n + count(r), 0), SWEDEN_POPULATION);
    const map = new Map<string, Value>();
    for (const r of rows) {
      const perTenK = perTenThousand(count(r), KOMMUN_POPULATION[r.kommun] ?? 0);
      map.set(r.kommun, { reports: count(r), perTenK, ratio: perTenK !== null && riket && count(r) >= MIN_RANKED_REPORTS ? perTenK / riket : null });
    }
    return map;
  }, [rows, category]);

  /** The dot nearest the pointer, within a finger's width */
  const nearest = (clientX: number, clientY: number) => {
    const box = svg.current?.getBoundingClientRect();
    if (!box?.width) return null;
    const scale = Math.min(box.width / WIDTH, box.height / HEIGHT);
    const x = (clientX - box.left - (box.width - WIDTH * scale) / 2) / scale;
    const y = (clientY - box.top - (box.height - HEIGHT * scale) / 2) / scale;
    let best: string | null = null;
    let bestDistance = 10 ** 2;
    for (const d of DOTS) {
      const distance = (d.xy[0] - x) ** 2 + (d.xy[1] - y) ** 2;
      if (distance < bestDistance) { bestDistance = distance; best = d.name; }
    }
    return best;
  };

  const shown = hover ?? selected;
  const value = shown ? values.get(shown) : undefined;
  // Draw the coloured dots last, so a gray dot never hides one
  const dots = [...DOTS].sort((a, b) => Number(values.get(a.name)?.ratio != null) - Number(values.get(b.name)?.ratio != null));
  const chosen = selected ? DOTS.find((d) => d.name === selected) : undefined;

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
        ) : 'Peka eller tryck på en kommun för att se dess siffror.'}
      </p>
      <svg
        ref={svg}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="mx-auto mt-1 h-[460px] w-full max-w-[300px] touch-manipulation"
        role="img"
        aria-label={`Karta över Sveriges kommuner: anmälda brott${category ? ` (${category.toLowerCase()})` : ''} per invånare jämfört med riket. Listan bredvid visar samma siffror.`}
        onPointerMove={(e) => setHover(nearest(e.clientX, e.clientY))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => { const k = nearest(e.clientX, e.clientY); if (k) onSelect(k); }}
      >
        <path d={SWEDEN_PATH} fill="rgba(235,235,245,0.06)" stroke="rgba(235,235,245,0.22)" strokeWidth="0.6" />
        {dots.map((d) => {
          const v = values.get(d.name);
          const fill = v?.ratio != null ? binOf(v.ratio).color : 'rgba(235,235,245,0.18)';
          return <circle key={d.name} cx={d.xy[0]} cy={d.xy[1]} r={v?.ratio != null ? 3 : 1.7} fill={fill} stroke={SURFACE} strokeWidth="0.7" />;
        })}
        {hover && hover !== selected && (() => {
          const d = DOTS.find((x) => x.name === hover);
          return d && <circle cx={d.xy[0]} cy={d.xy[1]} r="5" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="1" />;
        })()}
        {chosen && <circle cx={chosen.xy[0]} cy={chosen.xy[1]} r="5.2" fill="none" stroke="#fff" strokeWidth="1.4" />}
      </svg>
      <ul className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-[12px] text-muted-foreground" aria-label="Färger">
        {BINS.map((b) => (
          <li key={b.label} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: b.color }} aria-hidden />{b.label}
          </li>
        ))}
        <li className="flex items-center gap-1.5"><span className="h-1.5 w-1.5 rounded-full bg-[rgba(235,235,245,0.18)]" aria-hidden />För få</li>
      </ul>
      <p className="mt-2 text-center text-[12px] text-muted-foreground">Per invånare jämfört med riket. Som riket betyder inom 10 %.</p>
    </div>
  );
};

export default KommunMap;
