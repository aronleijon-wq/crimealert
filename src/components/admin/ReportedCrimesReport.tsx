import { useMemo, useState } from 'react';
import { Download, Loader2 } from 'lucide-react';
import { KOMMUN_POPULATION } from '@/data/kommunPopulation';
import { downloadText, reportedRpc } from '@/lib/reportedCrimeRpc';
import { detailsCsv, groupDetails, perTenThousand, weeklyTotals, type DetailRow } from '@/lib/reportedCrimeSummary';
import { CategoryDetailList, formatCount, WeekTrend } from '@/components/reportedCrimes/ReportedCrimeParts';

const KOMMUNER = Object.keys(KOMMUN_POPULATION).sort((a, b) => a.localeCompare(b, 'sv'));
const shiftDay = (day: string, days: number) => {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/**
 * A report for one municipality and period, for a kommun or a company: every group and crime
 * code, week by week, and the rows as CSV. Built from the uploaded dygnslistor.
 */
const ReportedCrimesReport = ({ first, last }: { first: string; last: string }) => {
  const [kommun, setKommun] = useState('');
  const [from, setFrom] = useState(() => (shiftDay(last, -27) < first ? first : shiftDay(last, -27)));
  const [to, setTo] = useState(last);
  const [rows, setRows] = useState<DetailRow[] | null>(null);
  const [shownFor, setShownFor] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valid = KOMMUN_POPULATION[kommun] !== undefined && from <= to;
  const show = async () => {
    if (!valid) return;
    setBusy(true);
    setError(null);
    const { data, error: failed } = await reportedRpc<DetailRow[]>('reported_crime_details', { _kommun: kommun, _from: from, _to: to });
    setBusy(false);
    if (failed) { setError('Rapporten gick inte att hämta. Försök igen.'); return; }
    setRows(data ?? []);
    setShownFor(kommun);
  };

  const details = useMemo(() => groupDetails(rows ?? []), [rows]);
  const total = details.reduce((n, d) => n + d.reports, 0);
  const lists = new Set((rows ?? []).map((r) => r.list_date)).size;
  const perTenK = perTenThousand(total, KOMMUN_POPULATION[shownFor] ?? 0);

  return (
    <div className="rounded-xl border border-border p-4">
      <h3 className="text-base font-semibold">Rapport per kommun</h3>
      <p className="mt-0.5 text-sm text-muted-foreground">För en kommun eller ett företag: alla typer och brottskoder för en period, och en CSV-fil att skicka.</p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label className="text-xs text-muted-foreground">
          Kommun
          <input list="rapport-kommuner" value={kommun} onChange={(e) => setKommun(e.target.value)} placeholder="Till exempel Lund"
            className="mt-1 block h-9 w-44 rounded-md border border-border bg-background px-2 text-sm text-foreground" />
          <datalist id="rapport-kommuner">{KOMMUNER.map((k) => <option key={k} value={k} />)}</datalist>
        </label>
        <label className="text-xs text-muted-foreground">
          Från lista
          <input type="date" value={from} min={first} max={last} onChange={(e) => setFrom(e.target.value)}
            className="mt-1 block h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground" />
        </label>
        <label className="text-xs text-muted-foreground">
          Till lista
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
              <strong>{shownFor}</strong>: {formatCount(total)} anmälda brott på {lists} listor
              {perTenK !== null && <>, {perTenK.toLocaleString('sv-SE')} per 10 000 invånare</>}.
            </p>
            <button type="button" onClick={() => downloadText(detailsCsv(rows, shownFor), `anmalda-brott-${shownFor.toLowerCase().replace(/\s+/g, '-')}-${from}-${to}.csv`)}
              className="inline-flex h-9 items-center rounded-md border border-border px-3 text-sm font-medium">
              <Download className="mr-2 h-4 w-4" /> Ladda ner CSV
            </button>
          </div>
          <WeekTrend weeks={weeklyTotals(rows)} />
          <CategoryDetailList details={details} />
        </div>
      ))}
    </div>
  );
};

export default ReportedCrimesReport;
