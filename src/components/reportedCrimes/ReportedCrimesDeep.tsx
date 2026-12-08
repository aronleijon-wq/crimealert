import { useState } from 'react';
import { Card, MUTED } from '@/native/StatCard';
import { useReportedMonths } from '@/hooks/useReportedCrimes';
import { monthLabel } from '@/lib/monthlyReport';
import { dayRange, isWholeMonth, monthKey } from '@/lib/reportedCrimeSummary';
import KommunMonth from './KommunMonth';
import KommunRanking from './KommunRanking';

const MONTHS_SHOWN = 6;

/**
 * Djupanalys (Pro): every crime reported to Polisen, month by month, from Polisen's lists. The
 * chosen municipality against the country, and all municipalities ranked. Shows nothing until a
 * month is uploaded.
 */
const ReportedCrimesDeep = ({ kommun, onSelectKommun }: { kommun: string | null; onSelectKommun: (kommun: string) => void }) => {
  const months = useReportedMonths();
  const [picked, setPicked] = useState<string | null>(null);
  if (!months?.length) return null;
  const month = picked && months.some((m) => monthKey(m) === picked) ? picked : monthKey(months[0]);
  const info = months.find((m) => monthKey(m) === month)!;
  const chip = (active: boolean) => `shrink-0 rounded-full px-3.5 py-1.5 text-[14px] font-medium transition active:opacity-60 ${active ? 'bg-white text-black' : 'bg-[#2c2c2e] text-white'}`;

  return (
    <section className="mt-10" aria-labelledby="anmalda-brott">
      <div className="px-5">
        <h2 id="anmalda-brott" className="text-[22px] font-bold tracking-tight">Alla anmälda brott</h2>
        <p className={`mt-0.5 text-[13px] ${MUTED}`}>
          Varje brott som anmälts till Polisen, inte bara de händelser Polisen berättar om. Uppdateras en gång i månaden.
        </p>
      </div>
      <div className="mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="group" aria-label="Månad">
        {months.slice(0, MONTHS_SHOWN).map((m) => (
          <button key={m.month} type="button" className={chip(monthKey(m) === month)} aria-pressed={monthKey(m) === month} onClick={() => setPicked(monthKey(m))}>
            {monthLabel(monthKey(m))}
          </button>
        ))}
      </div>
      <div className="lg:grid lg:grid-cols-2 lg:gap-x-2">
        <Card
          title={kommun ? `${kommun} · ${monthLabel(month)}` : monthLabel(month)}
          footer={isWholeMonth(info) ? undefined : `Månaden är inte komplett: anmälningar registrerade ${dayRange(info.first_day, info.last_day)}.`}
        >
          {kommun ? (
            <KommunMonth kommun={kommun} month={month} months={months} />
          ) : (
            <p className={`text-[15px] ${MUTED}`}>Välj en kommun ovan, eller i listan, för att se dess brott jämfört med riket, dess områden och Polisens brottskoder.</p>
          )}
        </Card>
        <Card title="Kommunerna jämförda" footer="Källa: Polisens listor över anmälda brott. Förlustanmälningar och liknande räknas inte.">
          <KommunRanking month={month} months={months} selected={kommun} onSelect={onSelectKommun} />
        </Card>
      </div>
    </section>
  );
};

export default ReportedCrimesDeep;
