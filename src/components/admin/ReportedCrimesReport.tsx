import { useMemo, useState } from 'react';
import { Download, FileText, Loader2 } from 'lucide-react';
import { KOMMUN_POPULATION } from '@/data/kommunPopulation';
import { AREA_ORDER, DETAIL_ORDER, downloadText, reportedRpcAll } from '@/lib/reportedCrimeRpc';
import { detailsCsv, groupDetails, perTenThousand, weeklyTotals, type DetailRow } from '@/lib/reportedCrimeSummary';
import { CategoryDetailList, formatCount, WeekTrend } from '@/components/reportedCrimes/ReportedCrimeParts';
import { ALL_GROUPS, buildReportHtml, PURPOSES, type PurposeId } from '@/lib/reportPurpose';
import { loadAreaNames, summarizeAreas, type AreaNames, type AreaRow } from '@/lib/crimeAreas';
import { monthOptions, previousPeriod } from '@/lib/reportPeriods';
import type { DelayRow } from '@/lib/reportInsights';
import type { StatRow } from '@/lib/kommunCompare';
import type { EventRow } from '@/lib/policeTiming';

const KOMMUNER = Object.keys(KOMMUN_POPULATION).sort((a, b) => a.localeCompare(b, 'sv'));
const shiftDay = (day: string, days: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/**
 * A report for one municipality and period, for a kommun or a company: every group and crime
 * code, week by week, the areas with the most reports, and the rows as CSV. Built from the uploaded
 * dygnslistor and Polisen's monthly files (only those have areas).
 */
const ReportedCrimesReport = ({ first, last }: { first: string; last: string }) => {
  const [kommun, setKommun] = useState('');
  const [from, setFrom] = useState(() => (shiftDay(last, -27) < first ? first : shiftDay(last, -27)));
  const [to, setTo] = useState(last);
  const [rows, setRows] = useState<DetailRow[] | null>(null);
  const [previous, setPrevious] = useState<DetailRow[] | null>(null);
  const [areas, setAreas] = useState<AreaRow[] | null>(null);
  const [previousAreas, setPreviousAreas] = useState<AreaRow[] | null>(null);
  const [delays, setDelays] = useState<DelayRow[] | null>(null);
  const [stats, setStats] = useState<StatRow[] | null>(null);
  const [events, setEvents] = useState<EventRow[] | null>(null);
  const [areaNames, setAreaNames] = useState<AreaNames | null>(null);
  const [purpose, setPurpose] = useState<PurposeId>('kommun');
  const [receiver, setReceiver] = useState('');
  const [ownPurpose, setOwnPurpose] = useState('');
  const [ownGroups, setOwnGroups] = useState<string[]>([]);
  const [shownPeriod, setShownPeriod] = useState({ from, to });
  const [shownFor, setShownFor] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = KOMMUN_POPULATION[kommun] !== undefined && from <= to;
  const months = useMemo(() => monthOptions(first, last), [first, last]);
  const show = async () => {
    if (!valid) return;
    setBusy(true);
    setError(null);
    // The month before for a whole month, else as many days just before, when the lists reach that far
    const prev = previousPeriod(from, to);
    const hasPrev = prev.from >= first;
    const [now, before, inAreas, beforeAreas, late, named, all, published] = await Promise.all([
      // Each can pass the 1 000 rows of one answer in a large municipality, so fetched in pages
      reportedRpcAll<DetailRow>('reported_crime_details', { _kommun: kommun, _from: from, _to: to }, DETAIL_ORDER),
      hasPrev ? reportedRpcAll<DetailRow>('reported_crime_details', { _kommun: kommun, _from: prev.from, _to: prev.to }, DETAIL_ORDER) : Promise.resolve(null),
      reportedRpcAll<AreaRow>('reported_crime_areas', { _kommun: kommun, _from: from, _to: to }, AREA_ORDER),
      hasPrev ? reportedRpcAll<AreaRow>('reported_crime_areas', { _kommun: kommun, _from: prev.from, _to: prev.to }, AREA_ORDER) : Promise.resolve(null),
      reportedRpcAll<DelayRow>('reported_crime_delays', { _kommun: kommun, _from: from, _to: to }, ['category', 'crime']),
      loadAreaNames().catch(() => null),
      // Every kommun, to compare with; and Polisen's published events, for when in the day things happen
      reportedRpcAll<StatRow>('reported_crime_stats', { _from: from, _to: to }, ['kommun', 'category']),
      reportedRpcAll<EventRow>('report_events', { _kommun: kommun, _from: from, _to: to }, ['happened', 'title', 'area']),
    ]);
    setBusy(false);
    if (now.error) { setError(`Rapporten gick inte att hämta: ${now.error.message}`); return; }
    setRows(now.data ?? []);
    setPrevious(before && !before.error ? before.data ?? [] : null);
    // Without the monthly file's migration or areas for the period, the report just has no area table
    setAreas(inAreas.error ? null : inAreas.data ?? []);
    setPreviousAreas(beforeAreas && !beforeAreas.error ? beforeAreas.data ?? [] : null);
    setDelays(late.error ? null : late.data ?? []);
    setStats(all.error ? null : all.data ?? []);
    setEvents(published.error ? null : published.data ?? []);
    setAreaNames(() => named);
    setShownFor(kommun);
    setShownPeriod({ from, to });
  };

  const details = useMemo(() => groupDetails(rows ?? []), [rows]);
  const total = details.reduce((n, d) => n + d.reports, 0);
  const lists = new Set((rows ?? []).map((r) => r.list_date)).size;
  const perTenK = perTenThousand(total, KOMMUN_POPULATION[shownFor] ?? 0);
  const topAreas = useMemo(() => summarizeAreas(areas ?? [], [], areaNames).slice(0, 10), [areas, areaNames]);

  const openReport = () => {
    if (!rows) return;
    const html = buildReportHtml({
      purpose, kommun: shownFor, population: KOMMUN_POPULATION[shownFor] ?? 0, from: shownPeriod.from, to: shownPeriod.to,
      rows, previous, areas, previousAreas, delays, stats, events, areaNames, receiver, ownPurpose, ownGroups, made: new Date().toLocaleDateString('sv-SE'),
    });
    const page = window.open('', '_blank');
    if (!page) { setError('Webbläsaren stoppade det nya fönstret. Tillåt popup-fönster för crimealert.se.'); return; }
    page.document.write(html);
    page.document.close();
  };
  const toggleGroup = (g: string) => setOwnGroups((gs) => (gs.includes(g) ? gs.filter((x) => x !== g) : [...gs, g]));

  return (
    <div className="rounded-xl border border-border p-4">
      <h3 className="text-base font-semibold">Rapport per kommun</h3>
      <p className="mt-0.5 text-sm text-muted-foreground">För en kommun eller ett företag: alla typer och brottskoder för en period, och en CSV-fil att skicka.</p>
      {months.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-muted-foreground">Månad:</span>
          {months.map((m) => (
            <button key={m.from} type="button" onClick={() => { setFrom(m.from); setTo(m.to); }}
              className={`rounded-full border px-2.5 py-1 ${from === m.from && to === m.to ? 'border-primary text-primary' : 'border-border text-muted-foreground'}`}>
              {m.label}
            </button>
          ))}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="text-xs text-muted-foreground">
          Kommun
          <input list="rapport-kommuner" value={kommun} onChange={(e) => setKommun(e.target.value)} placeholder="Till exempel Lund"
            className="mt-1 block h-9 w-44 rounded-md border border-border bg-background px-2 text-sm text-foreground" />
          <datalist id="rapport-kommuner">{KOMMUNER.map((k) => <option key={k} value={k} />)}</datalist>
        </label>
        <label className="text-xs text-muted-foreground">
          Från
          <input type="date" value={from} min={first} max={last} onChange={(e) => setFrom(e.target.value)}
            className="mt-1 block h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground" />
        </label>
        <label className="text-xs text-muted-foreground">
          Till
          <input type="date" value={to} min={first} max={last} onChange={(e) => setTo(e.target.value)}
            className="mt-1 block h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground" />
        </label>
        <button type="button" onClick={() => void show()} disabled={!valid || busy}
          className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-50">
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Visa rapport
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
      {rows && (rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">Inga anmälda brott i {shownFor} för perioden.</p>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm">
              <strong>{shownFor}</strong>: {formatCount(total)} anmälda brott på {lists} dagar
              {perTenK !== null && <>, {perTenK.toLocaleString('sv-SE')} per 10 000 invånare</>}.
            </p>
            <button type="button" onClick={() => downloadText(detailsCsv(rows, shownFor), `anmalda-brott-${shownFor.toLowerCase().replace(/\s+/g, '-')}-${from}-${to}.csv`)}
              className="inline-flex h-9 items-center rounded-md border border-border px-3 text-sm font-medium">
              <Download className="mr-2 h-4 w-4" /> Ladda ner CSV
            </button>
          </div>
          <div className="rounded-lg bg-muted/40 p-3">
            <p className="text-sm font-medium">Lägesrapport att skicka</p>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="text-xs text-muted-foreground">
                Rapport för
                <select value={purpose} onChange={(e) => setPurpose(e.target.value as PurposeId)}
                  className="mt-1 block h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground">
                  {PURPOSES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </select>
              </label>
              <label className="text-xs text-muted-foreground">
                Mottagare (valfritt)
                <input value={receiver} onChange={(e) => setReceiver(e.target.value)} placeholder="Till exempel Bostadsbolaget AB"
                  className="mt-1 block h-9 w-56 rounded-md border border-border bg-background px-2 text-sm text-foreground" />
              </label>
              <button type="button" onClick={openReport}
                className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">
                <FileText className="mr-2 h-4 w-4" /> Skapa rapport
              </button>
            </div>
            {purpose === 'fritt' && (
              <div className="mt-3 space-y-2">
                <label className="block text-xs text-muted-foreground">
                  Vad rapporten är till för
                  <input value={ownPurpose} onChange={(e) => setOwnPurpose(e.target.value)} placeholder="Till exempel Trygghet runt skolor inför vårterminen"
                    className="mt-1 block h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground" />
                </label>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {ALL_GROUPS.map((g) => (
                    <label key={g} className="inline-flex items-center gap-1.5 text-sm">
                      <input type="checkbox" checked={ownGroups.includes(g)} onChange={() => toggleGroup(g)} /> {g}
                    </label>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">Inget valt betyder alla typer.</p>
              </div>
            )}
            <p className="mt-2 text-xs text-muted-foreground">Rapporten öppnas i ett nytt fönster. Tryck på Spara som PDF där.</p>
          </div>
          <WeekTrend weeks={weeklyTotals(rows)} />
          <CategoryDetailList details={details} />
          {topAreas.length > 0 && (
            <div>
              <p className="text-sm font-medium">Områden med flest anmälda brott</p>
              <p className="text-xs text-muted-foreground">SCB:s statistikområden, ungefär stadsdelar. Bara Polisens månadsfil har områden.</p>
              <table className="mt-2 w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted-foreground">
                    <th className="py-1 font-medium">Område</th>
                    <th className="py-1 text-right font-medium">Brott</th><th className="py-1 pl-4 font-medium">Vanligast</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {topAreas.map((a) => (
                    <tr key={a.id}>
                      <td className="py-1.5">{a.name}</td>
                      <td className="py-1.5 text-right font-mono tabular-nums">{formatCount(a.total)}</td>
                      <td className="py-1.5 pl-4 text-muted-foreground">{a.top}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

export default ReportedCrimesReport;
