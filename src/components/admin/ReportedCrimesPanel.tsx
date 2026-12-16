import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { countDygnslista, countMonthList, isListDate, isMonthList, listDateFromFileName, monthRange, monthTimed, parseDygnslistaSheets, readXlsxSheets, suggestListDate, timedNote } from '@/lib/reportedCrimes';
import { reportedRpc as rpc, reportedRpcAll } from '@/lib/reportedCrimeRpc';
import MonthlyEmailPanel from './MonthlyEmailPanel';
import ReportedCrimesReport from './ReportedCrimesReport';

interface ListRow { list_date: string; reports: number }
interface StatRow { kommun: string | null; category: string; reports: number }

const CHUNK = 2000;
/** The monthly file's rows carry a date and an area too, so fewer per call */
const MONTH_CHUNK = 1500;
const nf = new Intl.NumberFormat('sv-SE');
const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** Sums reports per key, largest first */
function totals(rows: StatRow[], key: (r: StatRow) => string): [string, number][] {
  const sums = new Map<string, number>();
  rows.forEach((r) => sums.set(key(r), (sums.get(key(r)) ?? 0) + r.reports));
  return [...sums.entries()].sort((a, b) => b[1] - a[1]);
}

/** Polisens dygnslistor: upload the Excel files Polisen sends, and see all reported crimes per municipality */
const ReportedCrimesPanel = () => {
  const [lists, setLists] = useState<ListRow[] | null>(null);
  const [stats, setStats] = useState<StatRow[]>([]);
  const [category, setCategory] = useState('Alla');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await reportedRpcAll<ListRow>('reported_crime_lists', {}, ['-list_date']);
    if (error) { setStatus('Kör migreringen för dygnslistorna först.'); setLists([]); return; }
    const rows = data ?? [];
    setLists(rows);
    if (!rows.length) { setStats([]); return; }
    // One row per municipality and group: several thousand for a month, so fetched in pages
    const { data: s } = await reportedRpcAll<StatRow>('reported_crime_stats', { _from: rows[rows.length - 1].list_date, _to: rows[0].list_date }, ['kommun', 'category']);
    setStats(s ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  /** Polisen's monthly file: every day of its months, replacing the dygnslistor for those days */
  const uploadMonth = async (name: string, sheet: string[][], touched: string[]) => {
    const counts = countMonthList(sheet);
    const range = monthRange(counts);
    if (!range) throw new Error('filen har inga brott.');
    const total = counts.reduce((n, c) => n + c.reports, 0);
    const period = `${dayLabel(range.from)} till ${dayLabel(range.to)}`;
    if (!window.confirm(`${name} är Polisens månadsfil: ${nf.format(total)} brott, ${period}. Den ersätter allt som är uppladdat för de dagarna, även dygnslistor. Fortsätta?`)) {
      throw new Error('avbruten.');
    }
    // Before the upload, so a stopped upload is counted again too
    touched.push(range.from, range.to);
    for (let i = 0; i < counts.length; i += MONTH_CHUNK) {
      setStatus(`Laddar upp ${period}: ${Math.round((Math.min(i + MONTH_CHUNK, counts.length) / counts.length) * 100)} %…`);
      const { error } = await rpc<number>('import_reported_month', { _from: range.from, _to: range.to, _rows: counts.slice(i, i + MONTH_CHUNK), _replace: i === 0 });
      if (error) {
        throw new Error(/import_reported_month/.test(error.message)
          ? 'kör databasfilen för månadsfilen i Lovable först (20261208090000_reported_crime_areas.sql).'
          : `uppladdningen stoppade (${error.message}). Ladda upp filen igen.`);
      }
    }
    const { reports, timed } = monthTimed(sheet);
    return `${period} (${nf.format(total)} brott, med områden, ${timedNote(reports, timed)})`;
  };

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    const done: string[] = [];
    const failed: string[] = [];
    // The days uploaded, so the monthly sums behind Djupanalys are counted again for those months
    const touched: string[] = [];
    // One file that fails does not stop the others
    for (const file of Array.from(files)) {
      try {
        setStatus(`Läser ${file.name}…`);
        // Let the status show before the browser is busy reading
        await new Promise((resolve) => setTimeout(resolve, 0));
        const sheets = readXlsxSheets(new Uint8Array(await file.arrayBuffer()));
        const monthSheet = sheets.find(isMonthList);
        if (monthSheet) {
          done.push(await uploadMonth(file.name, monthSheet, touched));
          continue;
        }
        const rows = parseDygnslistaSheets(sheets);
        // A file named after Polisen's case number has no date: suggest one from its crimes and let the admin confirm
        const listDate = listDateFromFileName(file.name) ?? window.prompt(
          `${file.name} har inget datum i namnet. Vilket datum gäller listan? Skriv som 2026-11-27.`,
          suggestListDate(rows) ?? '',
        )?.trim();
        if (!isListDate(listDate)) throw new Error('inget giltigt datum.');
        // Summed per municipality and crime code first: about half as many rows to send and store
        const counts = countDygnslista(rows);
        touched.push(listDate);
        for (let i = 0; i < counts.length; i += CHUNK) {
          setStatus(`Laddar upp ${dayLabel(listDate)}: ${Math.round((Math.min(i + CHUNK, counts.length) / counts.length) * 100)} %…`);
          const { error } = await rpc<number>('import_reported_crime_counts', { _list_date: listDate, _rows: counts.slice(i, i + CHUNK), _replace: i === 0 });
          if (error) throw new Error(`uppladdningen stoppade (${error.message}).`);
        }
        done.push(`${dayLabel(listDate)} (${timedNote(rows.length, rows.filter((r) => r.has_time).length)})`);
      } catch (e) {
        failed.push(`${file.name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (touched.length) {
      touched.sort();
      setStatus('Räknar om månaderna för Alla anmälda brott…');
      const { error } = await rpc('refresh_reported_crime_sums', { _from: touched[0], _to: touched[touched.length - 1] });
      if (error) failed.push(`Alla anmälda brott visar inte de nya siffrorna än (${error.message}). Kör databasfilen 20261209090000_reported_crimes_pro.sql i Lovable och ladda upp igen.`);
    }
    setStatus([done.length ? `Klart: ${done.join(', ')}.` : '', ...failed.map((f) => (f.startsWith('Alla anmälda brott') ? f : `Inte uppladdad: ${f}`))].filter(Boolean).join(' '));
    setBusy(false);
    void load();
  };

  const categories = useMemo(() => totals(stats, (r) => r.category), [stats]);
  const kommuner = useMemo(
    () => totals(stats.filter((r) => r.kommun && (category === 'Alla' || r.category === category)), (r) => r.kommun!).slice(0, 15),
    [stats, category],
  );
  const total = categories.reduce((n, [, c]) => n + c, 0);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <FileSpreadsheet className="h-6 w-6 text-primary" />
          <div className="min-w-0 flex-1">
            <CardTitle className="text-xl">Polisens brottslistor</CardTitle>
            <CardDescription>Alla anmälda brott. Ladda upp dygnslistor eller Polisens månadsfil (Excel). Månadsfilen ersätter dygnslistorna för samma dagar. En fil som laddas upp igen ersätter den gamla.</CardDescription>
          </div>
          <label className={`inline-flex h-9 cursor-pointer items-center rounded-md border border-border px-3 text-sm font-medium ${busy ? 'pointer-events-none opacity-60' : ''}`}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />} Ladda upp
            <input type="file" accept=".xlsx" multiple className="sr-only" disabled={busy} onChange={(e) => { void upload(e.target.files); e.target.value = ''; }} />
          </label>
        </div>
        {status && <p className="pt-2 text-sm text-muted-foreground">{status}</p>}
      </CardHeader>
      <CardContent className="space-y-6">
        {lists === null ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : lists.length === 0 ? (
          <p className="text-sm text-muted-foreground">Inga listor uppladdade än.</p>
        ) : (
          <>
            <p className="text-sm">
              {lists.length} dagar, {dayLabel(lists[lists.length - 1].list_date)} till {dayLabel(lists[0].list_date)}:{' '}
              <strong>{nf.format(total)}</strong> anmälda brott (förlustanmälningar och liknande inte medräknade).
            </p>
            <div className="grid gap-6 md:grid-cols-2">
              <div>
                <h3 className="mb-2 text-sm font-semibold">Typ av brott</h3>
                <Table>
                  <TableBody>
                    {categories.map(([name, n]) => (
                      <TableRow key={name} className="cursor-pointer" onClick={() => setCategory(name === category ? 'Alla' : name)}>
                        <TableCell className={name === category ? 'font-semibold text-primary' : ''}>{name}</TableCell>
                        <TableCell className="text-right tabular-nums">{nf.format(n)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <p className="mt-1 text-xs text-muted-foreground">Klicka på en typ för att se kommunerna för den.</p>
              </div>
              <div>
                <h3 className="mb-2 text-sm font-semibold">Flest anmälningar: {category === 'Alla' ? 'alla brott' : category.toLowerCase()}</h3>
                <Table>
                  <TableHeader>
                    <TableRow><TableHead>Kommun</TableHead><TableHead className="text-right">Antal</TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {kommuner.map(([name, n]) => (
                      <TableRow key={name}>
                        <TableCell>{name}</TableCell>
                        <TableCell className="text-right tabular-nums">{nf.format(n)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
            <ReportedCrimesReport first={lists[lists.length - 1].list_date} last={lists[0].list_date} />
            <MonthlyEmailPanel />
            <details className="text-sm">
              <summary className="cursor-pointer text-muted-foreground">Uppladdade dagar</summary>
              <ul className="mt-2 space-y-1">
                {lists.map((l) => <li key={l.list_date}>{dayLabel(l.list_date)}: {nf.format(l.reports)} anmälningar</li>)}
              </ul>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default ReportedCrimesPanel;
