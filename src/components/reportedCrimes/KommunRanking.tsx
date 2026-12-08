import { useMemo, useState } from 'react';
import { useMonthKommuner } from '@/hooks/useReportedCrimes';
import { shiftMonth } from '@/lib/monthlyReport';
import { CATEGORY_COLORS } from '@/lib/reportedCrimes';
import { compareKommuner, isWholeMonth, MIN_RANKED_REPORTS, monthKey, type MonthInfo } from '@/lib/reportedCrimeSummary';
import { decimal, formatCount, signed } from './ReportedCrimeParts';

const SHOWN = 10;

/**
 * The municipalities ranked by reported crimes per 10 000 inhabitants in one month, for all crimes
 * or one group, with each one's commonest crime. A row picks that municipality.
 */
const KommunRanking = ({ month, months, selected, onSelect }: { month: string; months: MonthInfo[]; selected: string | null; onSelect: (kommun: string) => void }) => {
  const { rows } = useMonthKommuner(month, true);
  const [category, setCategory] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const whole = isWholeMonth(months.find((m) => monthKey(m) === month)) && isWholeMonth(months.find((m) => monthKey(m) === shiftMonth(month, -1)));

  const groups = useMemo(() => {
    const sums = new Map<string, number>();
    rows?.forEach((r) => Object.entries(r.categories).forEach(([g, n]) => sums.set(g, (sums.get(g) ?? 0) + n)));
    return [...sums.entries()].filter(([g]) => g !== 'Övrigt').sort((a, b) => b[1] - a[1]).map(([g]) => g);
  }, [rows]);
  const comparison = useMemo(() => (rows ? compareKommuner(rows, category, whole) : null), [rows, category, whole]);

  if (!rows || !comparison) return <div className="h-64 animate-pulse rounded-xl bg-muted" aria-hidden />;
  const mine = selected ? comparison.ranked.find((r) => r.kommun === selected) : undefined;
  const shown = all ? comparison.ranked : comparison.ranked.slice(0, SHOWN);
  const chip = (active: boolean) => `shrink-0 rounded-full px-3 py-1.5 text-[13px] font-medium transition active:opacity-60 ${active ? 'bg-white text-black' : 'bg-[#2c2c2e] text-white'}`;

  return (
    <div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="group" aria-label="Typ av brott">
        <button type="button" className={chip(category === null)} aria-pressed={category === null} onClick={() => setCategory(null)}>Alla brott</button>
        {groups.map((g) => (
          <button key={g} type="button" className={chip(category === g)} aria-pressed={category === g} onClick={() => setCategory(category === g ? null : g)}>{g}</button>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-muted-foreground">
        Riket: {decimal(comparison.riketPerTenK)} per 10 000 invånare{category ? `, ${category.toLowerCase()}` : ''}.
        {mine && <> {selected}: plats {mine.rank} av {comparison.ranked.length}.</>}
      </p>
      <div className="mt-2 flex justify-between text-[11px] uppercase tracking-[0.04em] text-muted-foreground">
        <span className="pl-10">Kommun</span><span>Per 10 000 inv.</span>
      </div>
      <ol className="divide-y divide-[rgba(84,84,88,0.65)]">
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
        "Mycket" betyder att brottet är en tydligt större del av kommunens brott än i riket. Kommuner med färre än {MIN_RANKED_REPORTS} anmälningar räknas
        inte med: några få brott säger lite i en liten kommun.
      </p>
    </div>
  );
};

export default KommunRanking;
