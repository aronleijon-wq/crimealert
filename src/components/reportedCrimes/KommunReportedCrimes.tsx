import { Link } from 'react-router-dom';
import { ChevronRight, FileText } from 'lucide-react';
import { useCanSeeReported, useReportedMonths } from '@/hooks/useReportedCrimes';
import { monthLabel } from '@/lib/monthlyReport';
import { isNativeApp } from '@/lib/native';
import { monthKey } from '@/lib/reportedCrimeSummary';
import KommunMonth from './KommunMonth';
import { ProLock } from './ReportedCrimeParts';

/**
 * "Anmälda brott" on the municipality page: every crime reported to Polisen there, not only the
 * events Polisen publishes. Pro sees the newest month in full; without Pro, only that it exists.
 * Shows nothing until a month is uploaded.
 */
const KommunReportedCrimes = ({ kommun }: { kommun: string }) => {
  const months = useReportedMonths();
  const allowed = useCanSeeReported();
  if (!months?.length) return null;
  const month = monthKey(months[0]);

  return (
    <section className="mt-8" aria-labelledby="anmalda">
      <h2 id="anmalda" className="flex items-center gap-2 font-['Archivo',Inter,sans-serif] text-lg font-extrabold text-foreground">
        <FileText className="h-4 w-4 text-primary" aria-hidden /> Anmälda brott i {kommun}
      </h2>
      {allowed ? (
        <>
          <p className="mt-1 text-[13px] leading-relaxed text-[hsl(var(--ca-text-2))]">
            Alla brott som anmälts till Polisen i {monthLabel(month)}, inte bara de händelser Polisen berättar om.
          </p>
          <KommunMonth kommun={kommun} month={month} months={months} />
          <Link to={`${isNativeApp() ? '/analysis' : '/djupanalys'}?kommun=${encodeURIComponent(kommun)}`}
            className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
            Jämför med alla kommuner i Djupanalys <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
          <p className="mt-2 text-[11px] text-muted-foreground">Källa: Polisens listor över anmälda brott. Förlustanmälningar och liknande räknas inte.</p>
        </>
      ) : (
        <ProLock kommun={kommun} updated={monthLabel(month)} />
      )}
    </section>
  );
};

export default KommunReportedCrimes;
