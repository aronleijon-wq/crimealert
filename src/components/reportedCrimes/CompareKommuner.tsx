import { useMemo, useState } from 'react';
import { X } from 'lucide-react';
import { searchKommuner, SWEDISH_KOMMUNER } from '@/data/kommuner';
import { KOMMUN_POPULATION } from '@/data/kommunPopulation';
import { useMonthKommuner } from '@/hooks/useReportedCrimes';
import { neighbourKommuner } from '@/lib/kommunPages';
import { monthLabel } from '@/lib/monthlyReport';
import { CATEGORY_COLORS } from '@/lib/reportedCrimes';
import { baseCount, baselineFor, changeOver, perTenThousand, type MonthInfo } from '@/lib/reportedCrimeSummary';
import { biggestGap, compareGroups, formatTimes, groupWord } from '@/lib/reportedInsights';
import { decimal, formatCount, signed } from './ReportedCrimeParts';

const MAX = 3;
const DEFAULT = ['Stockholm', 'Göteborg', 'Malmö'];

/** Two or three municipalities side by side: in all, per inhabitant, the change and each group */
const CompareKommuner = ({ month, months, kommun }: { month: string; months: MonthInfo[]; kommun: string | null }) => {
  const { rows, failed } = useMonthKommuner(month, true);
  const [names, setNames] = useState<string[]>(() => (kommun ? [kommun, ...neighbourKommuner(kommun, MAX - 1)] : DEFAULT).slice(0, MAX));
  const [query, setQuery] = useState('');
  const base = useMemo(() => baselineFor(month, months), [month, months]);
  const groups = useMemo(() => (rows ? compareGroups(rows, names) : []), [rows, names]);
  const gap = useMemo(() => (names.length > 1 ? biggestGap(groups) : null), [groups, names]);
  const suggestions = query ? searchKommuner(query, 5).filter((k) => !names.includes(k)) : [];

  const add = (name: string) => {
    if (!SWEDISH_KOMMUNER.includes(name) || names.includes(name) || names.length >= MAX) return;
    setNames([...names, name]);
    setQuery('');
  };

  if (failed) return <p className="text-sm text-muted-foreground">Siffrorna gick inte att hämta just nu. Försök igen om en stund.</p>;
  if (!rows) return <div className="h-64 animate-pulse rounded-xl bg-muted" aria-hidden />;

  const own = names.map((k) => rows.find((r) => r.kommun === k));
  const highest = (values: (number | null)[]) => {
    const max = Math.max(...values.map((v) => v ?? -Infinity));
    return values.map((v) => names.length > 1 && v !== null && v === max && v > 0);
  };
  const perTenK = own.map((r, i) => perTenThousand(r?.reports ?? 0, KOMMUN_POPULATION[names[i]] ?? 0));
  const cell = 'px-1.5 py-2 text-right tabular-nums';

  return (
    <div>
      <ul className="flex flex-wrap gap-2" aria-label="Kommuner som jämförs">
        {names.map((k) => (
          <li key={k} className="flex items-center gap-1 rounded-full bg-[#2c2c2e] py-1 pl-3 pr-1 text-[13px] text-white">
            {k}
            <button type="button" aria-label={`Ta bort ${k}`} onClick={() => setNames(names.filter((n) => n !== k))} className="rounded-full p-1 active:opacity-60">
              <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {names.length < MAX && (
        <div className="relative mt-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && suggestions[0]) add(suggestions[0]); }}
            placeholder="Lägg till kommun"
            aria-label="Lägg till kommun"
            className="h-10 w-full rounded-xl bg-[#2c2c2e] px-3 text-[15px] text-white placeholder:text-[rgba(235,235,245,0.4)] focus:outline-none focus:ring-1 focus:ring-[#0a84ff]"
          />
          {suggestions.length > 0 && (
            <ul className="absolute inset-x-0 top-11 z-10 overflow-hidden rounded-xl bg-[#2c2c2e] shadow-lg">
              {suggestions.map((k) => (
                <li key={k}>
                  <button type="button" onClick={() => add(k)} className="block w-full px-3 py-2 text-left text-[15px] text-white active:bg-white/10">{k}</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {names.length < 2 ? (
        <p className="mt-4 text-[13px] text-muted-foreground">Välj minst två kommuner att jämföra.</p>
      ) : (
        <>
          {gap && (
            <p className="mt-4 rounded-xl bg-muted px-3 py-2 text-[13px] leading-snug text-foreground">
              <span className="font-semibold">Störst skillnad: {groupWord(gap.category)}.</span> {gap.high} har {formatTimes(gap.ratio)} gånger så många anmälningar per invånare som {gap.low}.
            </p>
          )}
          <div className="-mx-1 mt-3 overflow-x-auto">
            <table className="w-full min-w-[300px] text-[13px]">
              <caption className="sr-only">Anmälda brott i {monthLabel(month)}, per kommun</caption>
              <thead>
                <tr className="text-[11px] uppercase tracking-[0.04em] text-muted-foreground">
                  <th scope="col" className="px-1.5 py-1 text-left font-normal"><span className="sr-only">Mått</span></th>
                  {names.map((k) => <th key={k} scope="col" className="max-w-[90px] truncate px-1.5 py-1 text-right font-semibold normal-case tracking-normal text-foreground">{k}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgba(84,84,88,0.65)]">
                <tr>
                  <th scope="row" className="px-1.5 py-2 text-left font-normal text-muted-foreground">Anmälningar</th>
                  {own.map((r, i) => <td key={names[i]} className={cell}>{formatCount(r?.reports ?? 0)}</td>)}
                </tr>
                <tr>
                  <th scope="row" className="px-1.5 py-2 text-left font-normal text-muted-foreground">Per 10 000 inv.</th>
                  {perTenK.map((v, i) => <td key={names[i]} className={`${cell} ${highest(perTenK)[i] ? 'font-semibold text-[#ff9f0a]' : ''}`}>{decimal(v)}</td>)}
                </tr>
                {base && (
                  <tr>
                    <th scope="row" className="px-1.5 py-2 text-left font-normal text-muted-foreground">Mot {base.kind === 'year' ? 'året' : 'månaden'} innan</th>
                    {own.map((r, i) => <td key={names[i]} className={cell}>{signed(r ? changeOver(r.reports, baseCount(r, base), base.dayRatio) : null)}</td>)}
                  </tr>
                )}
                {groups.map((g) => {
                  const values = g.values.map((v) => v.perTenK);
                  const top = highest(values);
                  return (
                    <tr key={g.category}>
                      <th scope="row" className="px-1.5 py-2 text-left font-normal text-foreground">
                        <span className="flex items-center gap-2">
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: CATEGORY_COLORS[g.category] ?? CATEGORY_COLORS.Övrigt }} aria-hidden />
                          <span className="truncate">{g.category}</span>
                        </span>
                      </th>
                      {values.map((v, i) => <td key={names[i]} className={`${cell} ${top[i] ? 'font-semibold text-[#ff9f0a]' : ''}`}>{decimal(v)}</td>)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[12px] text-muted-foreground">
            Brotten räknas per 10 000 invånare, så stora och små kommuner kan jämföras. Orange visar den högsta i varje rad. {monthLabel(month).charAt(0).toUpperCase() + monthLabel(month).slice(1)}.
          </p>
        </>
      )}
    </div>
  );
};

export default CompareKommuner;
