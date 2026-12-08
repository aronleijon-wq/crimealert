import { useMemo, useState } from 'react';
import { useMonthKommuner } from '@/hooks/useReportedCrimes';
import { monthLabel } from '@/lib/monthlyReport';
import { CATEGORY_COLORS } from '@/lib/reportedCrimes';
import { baselineFor, compareKommuner, MIN_RANKED_REPORTS, type MonthInfo } from '@/lib/reportedCrimeSummary';
import { decimal, formatCount, signed } from './ReportedCrimeParts';

const SHOWN = 10;

/**
 * The municipalities ranked by reported crimes per 10 000 inhabitants in one month, for all crimes
 * or one group, with each one's commonest crime. A row picks that municipality.
 */
const KommunRanking = ({ month, months, category, selected, onSelect }: {
  month: string; months: MonthInfo[]; category: string | null; selected: string | null; onSelect: (kommun: string) => void;
}) => {
  const { rows } = useMonthKommuner(month, true);
  const [all, setAll] = useState(false);
  const base = useMemo(() => baselineFor(month, months), [month, months]);
  const comparison = useMemo(() => (rows ? compareKommuner(rows, category, base) : null), [rows, category, base]);

  if (!rows || !comparison) return <div className="h-64 animate-pulse rounded-xl bg-muted" aria-hidden />;
  const mine = selected ? comparison.ranked.find((r) => r.kommun === selected) : undefined;
  const shown = all ? comparison.ranked : comparison.ranked.slice(0, SHOWN);

  return (
    <div>
      <p className="text-[13px] text-muted-foreground">
        Riket: {decimal(comparison.riketPerTenK)} per 10 000 invånare{category ? `, ${category.toLowerCase()}` : ''}.
        {mine && <> {selected}: plats {mine.rank} av {comparison.ranked.length}.</>}
      </p>
      <div className="mt-2 flex justify-between text-[11px] uppercase tracking-[0.04em] text-muted-foreground">
        <span className="pl-10">Kommun</span><span>Per 10 000 inv.</span>
      </div>
      <ol className="divide-y divide-[rgba(84,84,88,0.65)]" aria-label="Kommunerna i ordning">
        {shown.map((r) => (
          <li key={r.kommun}>
            <button type="button" onClick={() => onSelect(r.kommun)}
              className={`flex w-full items-center gap-3 py-2 text-left active:opacity-60 ${r.kommun === selected ? 'text-[#0a84ff]' : 'text-foreground'}`}>
              <span className="w-7 shrink-0 text-right font-mono text-[12px] text-muted-foreground">{r.rank}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px]">{r.kommun}</span>
                {!category && (r.top || r.standout) && (
                  <span className="block truncate text-[12px] text-muted-foreground">
                    {r.top && <>mest {r.top.toLowerCase()}</>}
                    {r.standout && r.standout !== r.top && <>{r.top && ' · '}<span style={{ color: CATEGORY_COLORS[r.standout] }}>mycket {r.standout.toLowerCase()}</span></>}
                  </span>
                )}
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-mono text-[15px] tabular-nums">{decimal(r.perTenK)}</span>
                <span className="block text-[11px] tabular-nums text-muted-foreground">{formatCount(r.reports)} st{r.change !== null && <> · {signed(r.change)}</>}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      {comparison.ranked.length > SHOWN && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 h-11 w-full rounded-xl bg-[#2c2c2e] text-[15px] font-semibold text-[#0a84ff] active:opacity-60">
          {all ? 'Visa färre' : `Visa alla ${comparison.ranked.length} kommuner`}
        </button>
      )}
      <p className="mt-2 text-[12px] text-muted-foreground">
        {base && <>Förändringen är mot {monthLabel(base.month)}, räknat per dag. </>}
        "Mycket" betyder att brottet är en tydligt större del av kommunens brott än i riket. Kommuner med färre än {MIN_RANKED_REPORTS} anmälningar räknas
        inte med: några få brott säger lite i en liten kommun.
      </p>
    </div>
  );
};

export default KommunRanking;
