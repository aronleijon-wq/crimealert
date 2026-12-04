import { useEffect, useState } from 'react';
import { FileText, Sparkles } from 'lucide-react';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { reportedRpc } from '@/lib/reportedCrimeRpc';
import { dayRange, groupDetails, summarizeWeek, weeklyTotals, type DetailRow, type WeekRow, type WeekSummary } from '@/lib/reportedCrimeSummary';
import { Box, CategoryBars, CategoryDetailList, decimal, formatCount, PremiumLock, signed, WeekTrend } from './ReportedCrimeParts';

const TREND_WEEKS = 8;
/** Monday TREND_WEEKS weeks back from the week holding `day` */
function trendStart(day: string): string {
  const d = new Date(`${day.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - (TREND_WEEKS - 1) * 7);
  return d.toISOString().slice(0, 10);
}

/** What Premium will show, for the admin to see before it opens */
const PremiumPreview = ({ kommun, week }: { kommun: string; week: WeekSummary }) => {
  const [rows, setRows] = useState<DetailRow[] | null>(null);
  useEffect(() => {
    let live = true;
    setRows(null);
    reportedRpc<DetailRow[]>('reported_crime_details', { _kommun: kommun, _from: trendStart(week.to), _to: week.to })
      .then(({ data }) => live && setRows(data ?? []));
    return () => { live = false; };
  }, [kommun, week.to]);

  return (
    <div className="mt-4 rounded-2xl border border-[#bf5af2]/30 p-4">
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#d8a6ff]">
        <Sparkles className="h-3 w-3" aria-hidden /> Premium, förhandsvisning
      </p>
      <p className="mt-1 text-xs text-muted-foreground">Bara du som admin ser detta tills Premium öppnar.</p>
      {rows === null ? (
        <div className="mt-3 h-28 animate-pulse rounded-xl bg-muted" aria-hidden />
      ) : rows.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Inga brottskoder för perioden.</p>
      ) : (
        <>
          <h3 className="mt-4 text-sm font-semibold text-foreground">Vecka för vecka</h3>
          <div className="mt-2"><WeekTrend weeks={weeklyTotals(rows)} /></div>
          <h3 className="mt-5 text-sm font-semibold text-foreground">Alla typer och brottskoder, senaste {TREND_WEEKS} veckorna</h3>
          <div className="mt-2"><CategoryDetailList details={groupDetails(rows)} /></div>
        </>
      )}
    </div>
  );
};

/**
 * "Anmälda brott" on the municipality page: Polisens dygnslistor, every reported crime, not only
 * the events Polisen publishes. The newest week for everyone; the rest is Premium's.
 * Shows nothing until lists are uploaded.
 */
const KommunReportedCrimes = ({ kommun }: { kommun: string }) => {
  const isAdmin = useIsAdmin();
  const [week, setWeek] = useState<WeekSummary | null>(null);

  useEffect(() => {
    let live = true;
    setWeek(null);
    reportedRpc<WeekRow[]>('kommun_reported_week', { _kommun: kommun })
      .then(({ data, error }) => live && setWeek(error ? null : summarizeWeek(data ?? [], kommun)))
      .catch(() => live && setWeek(null));
    return () => { live = false; };
  }, [kommun]);

  if (!week) return null;
  const top = week.categories.slice(0, 3);

  return (
    <section className="mt-8" aria-labelledby="anmalda">
      <h2 id="anmalda" className="flex items-center gap-2 font-['Archivo',Inter,sans-serif] text-lg font-extrabold text-foreground">
        <FileText className="h-4 w-4 text-primary" aria-hidden /> Anmälda brott i {kommun}
      </h2>
      <p className="mt-1 text-[13px] leading-relaxed text-[hsl(var(--ca-text-2))]">
        Alla brott som anmälts till Polisen, inte bara de händelser Polisen berättar om. Anmälningar registrerade {dayRange(week.from, week.to)}.
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Box label="Anmälningar" value={formatCount(week.total)} note="7 dagar" />
        <Box label="Mot veckan innan" value={signed(week.change)} note={week.previous ? `${formatCount(week.previous)} då` : undefined} />
        <Box label="Per 10 000 inv." value={decimal(week.perTenK)} note={week.riketPerTenK !== null ? `Riket: ${decimal(week.riketPerTenK)}` : undefined} />
      </div>
      <h3 className="ca-meta mt-5 !text-[10px]">Vanligast</h3>
      <div className="mt-2"><CategoryBars categories={top} /></div>
      {isAdmin ? <PremiumPreview kommun={kommun} week={week} /> : <PremiumLock types={week.categories.length} />}
      <p className="mt-2 text-[11px] text-muted-foreground">Källa: Polisens dygnslistor över anmälda brott. Förlustanmälningar och liknande räknas inte.</p>
    </section>
  );
};

export default KommunReportedCrimes;
