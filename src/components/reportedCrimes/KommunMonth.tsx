import { useEffect, useMemo, useState } from 'react';
import { useMonthKommuner } from '@/hooks/useReportedCrimes';
import { areaProfile, loadAreaNames, summarizeAreas, type AreaNames, type AreaRow, type AreaSummary } from '@/lib/crimeAreas';
import { monthLabel } from '@/lib/monthlyReport';
import { AREA_ORDER, DETAIL_ORDER, reportedRpcAll } from '@/lib/reportedCrimeRpc';
import {
  baseCount, baselineFor, changeOver, compareKommuner, countryTotals, dayRange, daysInMonth, headingsByGroup, isWholeMonth, kommunVsRiket, monthBounds, monthKey, perTenThousand, standout,
  SWEDEN_POPULATION, type DetailRow, type MonthInfo,
} from '@/lib/reportedCrimeSummary';
import { kommunConclusions } from '@/lib/reportedConclusions';
import { kommunInsights } from '@/lib/reportedInsights';
import { VerdictBox } from './ConclusionsView';
import { KOMMUN_POPULATION } from '@/data/kommunPopulation';
import { AreaDetail, AreaList, Box, decimal, formatCount, GroupsVsRiket, InsightCard, signed, type GroupHeadings } from './ReportedCrimeParts';

const AREAS_SHOWN = 5;

/** Polisen's headings in the month, group by group, fetched the first time a group is opened */
function useHeadings(kommun: string, month: string): GroupHeadings {
  const [wanted, setWanted] = useState(false);
  const [rows, setRows] = useState<DetailRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setRows(null);
    setFailed(false);
    if (!wanted) return;
    let live = true;
    const [from, to] = monthBounds(month);
    reportedRpcAll<DetailRow>('reported_crime_details', { _kommun: kommun, _from: from, _to: to }, DETAIL_ORDER).then(({ data, error }) => {
      if (!live) return;
      if (error || !data) setFailed(true);
      else setRows(data);
    });
    return () => { live = false; };
  }, [wanted, kommun, month]);
  const byGroup = useMemo(() => (rows ? headingsByGroup(rows) : null), [rows]);
  return useMemo(() => ({ onOpen: () => setWanted(true), byGroup, failed }), [byGroup, failed]);
}

/**
 * The areas of the municipality with the most reports, each opened to show what is reported there
 * against the rest of the municipality. Only months from Polisen's monthly file have areas.
 */
const TopAreas = ({ kommun, month, focus }: { kommun: string; month: string; focus: { id: string; name: string } | null }) => {
  const [all, setAll] = useState(false);
  const [rows, setRows] = useState<AreaRow[] | null>(null);
  const [names, setNames] = useState<AreaNames | null>(null);
  useEffect(() => {
    let live = true;
    setRows(null);
    const [from, to] = monthBounds(month);
    reportedRpcAll<AreaRow>('reported_crime_areas', { _kommun: kommun, _from: from, _to: to }, AREA_ORDER).then(({ data }) => live && setRows(data ?? []));
    return () => { live = false; };
  }, [kommun, month]);
  useEffect(() => {
    if (!rows?.length) return;
    let live = true;
    loadAreaNames().then((n) => live && setNames(() => n)).catch(() => undefined);
    return () => { live = false; };
  }, [rows]);
  const areas = useMemo(() => (rows ? summarizeAreas(rows, [], names) : []), [rows, names]);
  // The area found in the search, once the names are there: shown, opened and scrolled to
  const focusAt = focus && names ? areas.findIndex((a) => a.id === focus.id) : -1;
  useEffect(() => {
    if (focusAt < 0) return;
    if (focusAt >= AREAS_SHOWN) setAll(true);
    const id = window.setTimeout(() => document.getElementById(`omrade-${focus!.id}`)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 80);
    return () => window.clearTimeout(id);
  }, [focusAt, focus]);
  const missing = focus && rows && (names || !rows.length) && focusAt < 0 ? (
    <p className="mt-5 rounded-xl bg-muted px-3 py-2.5 text-[14px] leading-snug text-foreground">
      {focus.name} har inga eller för få anmälningar i {monthLabel(month)} för att visas. Områden visas från 5 anmälningar.
    </p>
  ) : null;
  if (areas.length < 2) return missing;
  const detail = (a: AreaSummary) => {
    const area = rows && areaProfile(rows, a.id, names);
    return area ? <AreaDetail area={area} kommun={kommun} month={month} /> : null;
  };
  return (
    <div className="mt-5">
      {missing}
      <h3 className={`ca-meta !text-[10px] ${missing ? 'mt-5' : ''}`}>Områden med flest anmälningar</h3>
      <p className="mt-1 text-[12px] text-muted-foreground">Tryck på ett område för att se vilka brott som är vanligast där.</p>
      <div className="mt-2"><AreaList areas={all ? areas : areas.slice(0, AREAS_SHOWN)} detail={detail} openId={focusAt >= 0 ? focus!.id : null} /></div>
      {areas.length > AREAS_SHOWN && (
        <button type="button" onClick={() => setAll((v) => !v)} className="mt-2 h-10 w-full rounded-xl bg-[#2c2c2e] text-[14px] font-semibold text-[#0a84ff] active:opacity-60">
          {all ? 'Visa färre områden' : `Visa alla ${areas.length} områden`}
        </button>
      )}
      <p className="mt-1.5 text-[11px] text-muted-foreground">SCB:s områden. Områden med färre än 5 anmälningar visas inte.</p>
    </div>
  );
};

/**
 * One municipality in one month, for Pro: its reported crimes, the month before, its rank among
 * the municipalities, each group against the whole country (opened, Polisen's headings in it) and its areas.
 */
const KommunMonth = ({ kommun, month, months, focusArea = null }: { kommun: string; month: string; months: MonthInfo[]; focusArea?: { id: string; name: string } | null }) => {
  const { rows, failed } = useMonthKommuner(month, true);
  const info = months.find((m) => monthKey(m) === month);
  const base = useMemo(() => baselineFor(month, months), [month, months]);

  const own = rows?.find((r) => r.kommun === kommun);
  const groups = useMemo(() => (rows ? kommunVsRiket(rows, kommun) : []), [rows, kommun]);
  const ranking = useMemo(() => (rows ? compareKommuner(rows, null, base) : null), [rows, base]);
  // The changes: what stands out against the country is in the verdict and under Upptäckter
  const changes = useMemo(() => (rows ? kommunInsights(rows, kommun, month, base).filter((i) => i.group === 'förändring') : []), [rows, kommun, month, base]);
  const verdict = useMemo(() => (rows ? kommunConclusions(rows, kommun, month, info, base)?.verdict ?? null : null), [rows, kommun, month, info, base]);
  const headings = useHeadings(kommun, month);

  if (failed) return <p className="mt-3 text-sm text-muted-foreground">Siffrorna gick inte att hämta just nu. Försök igen om en stund.</p>;
  if (!rows) return <div className="mt-3 h-40 animate-pulse rounded-xl bg-muted" aria-hidden />;
  if (!own || !own.reports) return <p className="mt-3 text-sm text-muted-foreground">Inga anmälda brott i {kommun} i {monthLabel(month)}.</p>;

  const rank = ranking?.ranked.find((r) => r.kommun === kommun);
  const apart = standout(own, countryTotals(rows));
  const riketTotal = rows.reduce((n, r) => n + r.reports, 0);
  return (
    <div>
      {verdict && <VerdictBox verdict={verdict} className="mt-3" />}
      <div className="mt-3 grid grid-cols-3 gap-2">
        <Box label="Anmälningar" value={formatCount(own.reports)} note={info && !isWholeMonth(info) ? dayRange(info.first_day, info.last_day) : 'Hela månaden'} />
        <Box
          label={base?.kind === 'year' ? 'Mot året innan' : 'Mot månaden innan'}
          value={signed(base ? changeOver(own.reports, baseCount(own, base), base.dayRatio) : null)}
          note={base ? `${formatCount(baseCount(own, base))} i ${monthLabel(base.month).split(' ')[0].slice(0, 3)}` : 'När båda är hela'}
        />
        <Box label="Per 10 000 inv." value={decimal(perTenThousand(own.reports, KOMMUN_POPULATION[kommun] ?? 0))} note={`Riket: ${decimal(perTenThousand(riketTotal, SWEDEN_POPULATION))}`} />
      </div>
      {base && base.dayRatio !== 1 && (
        <p className="mt-2 text-[12px] text-muted-foreground">
          Förändringen räknas per dag, eftersom {monthLabel(month).split(' ')[0]} har {daysInMonth(month)} dagar och {monthLabel(base.month).split(' ')[0]} {daysInMonth(base.month)}.
        </p>
      )}
      {rank && ranking && (
        <p className="mt-2 text-[13px] text-muted-foreground">
          Plats {rank.rank} av {ranking.ranked.length} kommuner räknat per invånare, där 1 har flest anmälningar.
        </p>
      )}
      {apart && (
        <p className="mt-3 rounded-xl bg-muted px-3 py-2 text-[13px] leading-snug text-foreground">
          <span className="font-semibold">Sticker ut:</span> {apart.category.toLowerCase()} är {apart.share} % av brotten i {kommun}, mot {apart.riketShare} % i riket.
        </p>
      )}
      {info && !isWholeMonth(info) && (
        <p className="mt-1 text-[13px] text-muted-foreground">Månaden är inte komplett: bara anmälningar registrerade {dayRange(info.first_day, info.last_day)}.</p>
      )}
      {changes.length > 0 && (
        <>
          <h3 className="ca-meta mt-5 !text-[10px]">Förändringar i {kommun}</h3>
          <ul className="mt-2 space-y-2">{changes.map((i) => <InsightCard key={i.id} insight={i} />)}</ul>
        </>
      )}
      <h3 className="ca-meta mt-5 !text-[10px]">Typ av brott jämfört med riket</h3>
      <p className="mt-1 text-[12px] text-muted-foreground">Tryck på en grupp för att se vilka brott den innehåller.</p>
      <div className="mt-2"><GroupsVsRiket groups={groups} headings={headings} /></div>
      <TopAreas kommun={kommun} month={month} focus={focusArea} />
    </div>
  );
};

export default KommunMonth;
