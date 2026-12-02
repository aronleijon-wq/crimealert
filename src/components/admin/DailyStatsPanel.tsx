import { useCallback, useEffect, useState } from 'react';
import { Loader2, Mail, RefreshCw } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { supabase } from '@/integrations/supabase/client';
import type { DayStats } from '../../../supabase/functions/_shared/dailyStats';

interface Answer {
  generated_at: string;
  notes: string[];
  days: DayStats[];
}

const nf = new Intl.NumberFormat('sv-SE');
const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('sv-SE', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const RANGES = [7, 30, 90] as const;

/** Sends the Monday report (admin-stats) to the owner's address now */
const SendReportButton = () => {
  const [state, setState] = useState<'idle' | 'sending' | string>('idle');
  const send = async () => {
    setState('sending');
    const { data, error } = await supabase.functions.invoke<{ sent: boolean; reason?: string }>('admin-stats', { body: { mode: 'weekly', test: true } });
    setState(error || !data?.sent ? 'Kunde inte skicka. Är admin-stats deployad?' : 'Veckorapporten är skickad.');
  };
  return (
    <div className="flex flex-col items-end gap-1">
      <Button size="sm" variant="outline" onClick={send} disabled={state === 'sending'}>
        {state === 'sending' ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Mail className="mr-2 h-4 w-4" />} Skicka veckorapporten nu
      </Button>
      {state !== 'idle' && state !== 'sending' && <p className="text-xs text-muted-foreground">{state}</p>}
    </div>
  );
};

/** Numbers per day, without names or e-mail addresses (admin-stats) */
const DailyStatsPanel = () => {
  const [range, setRange] = useState<(typeof RANGES)[number]>(30);
  const [d, setD] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (days: number) => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase.functions.invoke<Answer>('admin-stats', { body: { days } });
    if (err || !data?.days) setError('Kunde inte hämta siffrorna. Är funktionen admin-stats deployad?');
    else setD(data);
    setLoading(false);
  }, []);
  useEffect(() => { void load(range); }, [load, range]);

  const rows = d ? [...d.days].reverse() : [];
  const total = (key: 'newUsers' | 'newTrials' | 'newPaying' | 'cancellations') => (d ? d.days.reduce((a, r) => a + r[key], 0) : 0);

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle className="text-xl">Siffror per dag</CardTitle>
          <CardDescription>Bara antal, inga namn eller mejl. Varje måndag morgon kommer en kort veckorapport på mejl.</CardDescription>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {RANGES.map((r) => (
            <Button key={r} size="sm" variant={r === range ? 'default' : 'outline'} onClick={() => setRange(r)}>{r} dagar</Button>
          ))}
          <Button size="sm" variant="outline" onClick={() => load(range)} disabled={loading} aria-label="Uppdatera">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </Button>
          <SendReportButton />
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {!d && (
          <div className="flex items-center gap-3 py-4 text-sm text-muted-foreground">
            {error ?? <><Loader2 className="h-4 w-4 animate-spin" /> Hämtar siffrorna…</>}
          </div>
        )}
        {d && (
          <>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Dag</TableHead>
                    <TableHead className="text-right">Nya konton</TableHead>
                    <TableHead className="text-right">Nya provperioder</TableHead>
                    <TableHead className="text-right">Nya betalande</TableHead>
                    <TableHead className="text-right">Uppsägningar</TableHead>
                    <TableHead className="text-right">Betalande Pro</TableHead>
                    <TableHead className="text-right">I provperiod</TableHead>
                    <TableHead className="text-right">MRR</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow className="font-medium">
                    <TableCell>Summa {range} dagar</TableCell>
                    <TableCell className="text-right tabular-nums">{nf.format(total('newUsers'))}</TableCell>
                    <TableCell className="text-right tabular-nums">{nf.format(total('newTrials'))}</TableCell>
                    <TableCell className="text-right tabular-nums">{nf.format(total('newPaying'))}</TableCell>
                    <TableCell className="text-right tabular-nums">{nf.format(total('cancellations'))}</TableCell>
                    <TableCell colSpan={3} />
                  </TableRow>
                  {rows.map((r) => (
                    <TableRow key={r.day}>
                      <TableCell className="whitespace-nowrap">{dayLabel(r.day)}</TableCell>
                      <TableCell className="text-right tabular-nums">{nf.format(r.newUsers)}</TableCell>
                      <TableCell className="text-right tabular-nums">{nf.format(r.newTrials)}</TableCell>
                      <TableCell className="text-right tabular-nums">{nf.format(r.newPaying)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {nf.format(r.cancellations)}
                        {r.cancelledTrials > 0 && <span className="text-xs text-muted-foreground"> ({nf.format(r.cancelledTrials)} i prov)</span>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{nf.format(r.paying)}</TableCell>
                      <TableCell className="text-right tabular-nums">{nf.format(r.trials)}</TableCell>
                      <TableCell className="text-right tabular-nums whitespace-nowrap">{nf.format(r.mrr)} kr</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {d.notes.map((note) => <p key={note} className="text-xs text-muted-foreground">{note}</p>)}
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default DailyStatsPanel;
