import { useEffect, useState } from 'react';
import { useIsAdmin } from '@/hooks/useIsAdmin';
import { monthLabel } from '@/lib/monthlyReport';
import { reportedRpc } from '@/lib/reportedCrimeRpc';
import { summarizeMonth, type MonthCountRow, type MonthSummary } from '@/lib/reportedCrimeSummary';
import { Box, CategoryBars, decimal, formatCount, PremiumLock, signed } from './ReportedCrimeParts';

/**
 * "Anmälda brott" in the monthly report: the month's reports from Polisens dygnslistor, with how
 * many lists they rest on. Shows nothing for a month without lists.
 */
const MonthReportedCrimes = ({ kommun, month }: { kommun: string; month: string }) => {
  const isAdmin = useIsAdmin();
  const [summary, setSummary] = useState<MonthSummary | null>(null);

  useEffect(() => {
    let live = true;
    setSummary(null);
    reportedRpc<MonthCountRow[]>('kommun_reported_month', { _kommun: kommun, _month: `${month}-01` })
      .then(({ data, error }) => live && setSummary(error ? null : summarizeMonth(data ?? [], kommun)))
      .catch(() => live && setSummary(null));
    return () => { live = false; };
  }, [kommun, month]);

  if (!summary) return null;
  const label = monthLabel(month);

  return (
    <section className="mt-8" aria-labelledby="anmalda">
      <h2 id="anmalda" className="font-['Archivo',Inter,sans-serif] text-lg font-extrabold text-foreground">Anmälda brott i {label}</h2>
      <p className="mt-1 text-[13px] leading-relaxed text-[hsl(var(--ca-text-2))]">
        Alla brott som anmälts till Polisen i {kommun}, inte bara de händelser Polisen berättar om. Bygger på Polisens listor över anmälda brott, {summary.lists} dagar.
      </p>
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Box label="Anmälningar" value={formatCount(summary.total)} />
        <Box label="Mot månaden innan" value={signed(summary.change)} note={summary.change === null ? 'Jämförs när båda är hela' : undefined} />
        <Box label="Per 10 000 inv." value={decimal(summary.perTenK)} />
      </div>
      <h3 className="ca-meta mt-5 !text-[10px]">{isAdmin ? 'Alla typer (admin)' : 'Vanligast'}</h3>
      <div className="mt-2"><CategoryBars categories={isAdmin ? summary.categories : summary.categories.slice(0, 3)} /></div>
      {!isAdmin && <PremiumLock types={summary.categories.length} />}
    </section>
  );
};

export default MonthReportedCrimes;
