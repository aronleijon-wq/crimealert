import { useCanSeeReported, useReportedMonths } from '@/hooks/useReportedCrimes';
import { monthLabel } from '@/lib/monthlyReport';
import { monthKey } from '@/lib/reportedCrimeSummary';
import KommunMonth from './KommunMonth';
import { ProLock } from './ReportedCrimeParts';

/**
 * "Anmälda brott" in the monthly report: the month's reported crimes in the municipality, for Pro.
 * Without Pro, only that they exist. Shows nothing for a month that is not uploaded.
 */
const MonthReportedCrimes = ({ kommun, month }: { kommun: string; month: string }) => {
  const months = useReportedMonths();
  const allowed = useCanSeeReported();
  if (!months?.some((m) => monthKey(m) === month)) return null;
  const label = monthLabel(month);

  return (
    <section className="ca-ios mt-8" aria-labelledby="anmalda">
      <h2 id="anmalda" className="font-['Archivo',Inter,sans-serif] text-lg font-extrabold text-foreground">Anmälda brott i {label}</h2>
      {allowed ? (
        <>
          <p className="mt-1 text-[13px] leading-relaxed text-[hsl(var(--ca-text-2))]">
            Alla brott som anmälts till Polisen i {kommun}, inte bara de händelser Polisen berättar om.
          </p>
          <KommunMonth kommun={kommun} month={month} months={months} />
        </>
      ) : (
        <ProLock kommun={kommun} />
      )}
    </section>
  );
};

export default MonthReportedCrimes;
