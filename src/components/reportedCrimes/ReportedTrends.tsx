import { useMemo, useState } from 'react';
import { SERIES_MONTHS, useReportedSeries } from '@/hooks/useReportedCrimes';
import { monthLabel, shiftMonth } from '@/lib/monthlyReport';
import { CATEGORY_COLORS } from '@/lib/reportedCrimes';
import { changeOver, daysInMonth, isWholeMonth, type MonthInfo } from '@/lib/reportedCrimeSummary';
import { monthlyPoints, seasonProfile, type MonthPoint } from '@/lib/reportedInsights';
import { CategoryChips, chipClass, formatCount, signed } from './ReportedCrimeParts';

const BLUE = '#0a84ff';
const short = (month: string) => {
  const [name, year] = monthLabel(month).split(' ');
  return `${name.slice(0, 3)} ${year}`;
};

/** A rounded maximum for the scale: 12 400 → 15 000 */
function niceMax(value: number): number {
  if (value <= 0) return 1;
  const step = 10 ** Math.floor(Math.log10(value));
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((f) => f * step).find((v) => v >= value) ?? value;
}

/** Columns per month, one series; pointing at a month shows its number above the chart */
const MonthColumns = ({ points, color }: { points: MonthPoint[]; color: string }) => {
  const [active, setActive] = useState<string | null>(null);
  const top = niceMax(Math.max(...points.map((p) => p.reports)));
  const shown = points.find((p) => p.month === active) ?? [...points].reverse().find((p) => p.uploaded);
  const yearBefore = shown && points.find((p) => p.month === shiftMonth(shown.month, -12));
  const change = shown && yearBefore?.whole && shown.whole ? changeOver(shown.reports, yearBefore.reports, daysInMonth(shown.month) / daysInMonth(yearBefore.month)) : null;
  return (
    <div>
      <p className="min-h-[2.5rem] text-[13px] leading-snug text-muted-foreground" aria-live="polite">
        {shown && (
          <>
            <span className="font-semibold capitalize text-foreground">{monthLabel(shown.month)}</span>:{' '}
            {shown.uploaded ? <>{formatCount(shown.reports)} anmälningar{!shown.whole && ', månaden är inte komplett'}.</> : 'inte uppladdad.'}
            {change !== null && <> Mot samma månad året innan: {signed(change)}.</>}
          </>
        )}
      </p>
      <div className="relative mt-5 h-40 border-b border-[rgba(84,84,88,0.65)]">
        <div className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed border-[rgba(84,84,88,0.5)]" aria-hidden />
        <span className="pointer-events-none absolute -top-4 right-0 text-[11px] tabular-nums text-muted-foreground" aria-hidden>{formatCount(top)}</span>
        <div className="flex h-full items-end gap-[2px]" role="group" aria-label="Anmälningar per månad">
          {points.map((p) => (
            <button
              key={p.month}
              type="button"
              aria-label={`${monthLabel(p.month)}: ${p.uploaded ? `${formatCount(p.reports)} anmälningar` : 'inte uppladdad'}`}
              onPointerEnter={() => setActive(p.month)}
              onPointerLeave={() => setActive(null)}
              onFocus={() => setActive(p.month)}
              onClick={() => setActive(p.month)}
              className="flex h-full min-w-0 max-w-[48px] flex-1 items-end outline-none focus-visible:ring-1 focus-visible:ring-white"
            >
              <span
                className="block w-full rounded-t-[4px] transition-opacity"
                style={{
                  height: `${Math.max(p.uploaded ? 1 : 0, (p.reports / top) * 100)}%`,
                  background: color,
                  opacity: (active && active !== p.month ? 0.55 : 1) * (p.whole ? 1 : 0.4),
                }}
              />
            </button>
          ))}
        </div>
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-muted-foreground" aria-hidden>
        <span>{short(points[0].month)}</span>
        {points.length > 1 && <span>{short(points[points.length - 1].month)}</span>}
      </div>
    </div>
  );
};

/** The year's pattern: each calendar month against the year's average, per day */
const SeasonBars = ({ season, color }: { season: NonNullable<ReturnType<typeof seasonProfile>>; color: string }) => {
  const max = Math.max(...season.index.map((s) => s.value));
  return (
    <div className="mt-5">
      <h3 className="ca-meta !text-[10px]">Över året</h3>
      <p className="mt-1 text-[13px] text-muted-foreground">
        Flest anmälningar i {season.highest}, färst i {season.lowest}. Räknat per dag, i snitt över {season.years} år.
      </p>
      <div className="mt-2 flex h-20 items-end gap-[3px]">
        {season.index.map((s) => (
          <div key={s.month} className="flex h-full flex-1 flex-col items-center justify-end" title={`${s.month}: ${signed(Math.round((s.value - 1) * 100))} mot snittet`}>
            <span className="block w-full rounded-t-[4px]" style={{ height: `${(s.value / max) * 100}%`, background: color }} />
            <span className="mt-1 text-[10px] text-muted-foreground">{s.month.charAt(0).toUpperCase()}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

/**
 * Month by month for the whole country or the chosen municipality, for all crimes or one group,
 * and the pattern over the year once two years are uploaded.
 */
const ReportedTrends = ({ kommun, months }: { kommun: string | null; months: MonthInfo[] }) => {
  const [scope, setScope] = useState<'kommun' | 'riket'>('kommun');
  const [category, setCategory] = useState<string | null>(null);
  const place = scope === 'kommun' && kommun ? kommun : null;
  const { rows, failed } = useReportedSeries(place, months);

  const recent = useMemo(() => months.slice(0, SERIES_MONTHS), [months]);
  const groups = useMemo(() => {
    const sums = new Map<string, number>();
    rows?.forEach((r) => sums.set(r.category, (sums.get(r.category) ?? 0) + r.reports));
    return [...sums.entries()].filter(([g]) => g !== 'Övrigt').sort((a, b) => b[1] - a[1]).map(([g]) => g);
  }, [rows]);
  const points = useMemo(() => (rows ? monthlyPoints(rows, category, recent) : []), [rows, category, recent]);
  const season = useMemo(() => seasonProfile(points), [points]);
  const color = category ? CATEGORY_COLORS[category] ?? BLUE : BLUE;
  const wholeMonths = recent.filter(isWholeMonth).length;

  return (
    <div>
      {kommun && (
        <div className="mb-3 flex gap-2" role="group" aria-label="Område">
          <button type="button" className={chipClass(!!place)} aria-pressed={!!place} onClick={() => setScope('kommun')}>{kommun}</button>
          <button type="button" className={chipClass(!place)} aria-pressed={!place} onClick={() => setScope('riket')}>Hela Sverige</button>
        </div>
      )}
      <CategoryChips groups={groups} value={category} onChange={setCategory} />
      <div className="mt-3">
        {failed ? (
          <p className="text-sm text-muted-foreground">Siffrorna gick inte att hämta just nu. Försök igen om en stund.</p>
        ) : !rows ? (
          <div className="h-48 animate-pulse rounded-xl bg-muted" aria-hidden />
        ) : points.length ? (
          <MonthColumns points={points} color={color} />
        ) : null}
      </div>
      {season ? (
        <SeasonBars season={season} color={color} />
      ) : (
        <p className="mt-4 text-[13px] text-muted-foreground">
          {wholeMonths < 2 ? 'Trenden växer för varje månad som laddas upp. ' : ''}
          Mönstret över året, som vilka månader som har flest brott, visas när det finns två hela år.
        </p>
      )}
      {points.some((p) => p.uploaded && !p.whole) && <p className="mt-2 text-[12px] text-muted-foreground">Ljusare staplar är månader som inte är kompletta.</p>}
    </div>
  );
};

export default ReportedTrends;
