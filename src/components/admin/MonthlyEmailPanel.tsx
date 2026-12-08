import { useCallback, useEffect, useState } from 'react';
import { Loader2, Mail, Send, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { monthLabel } from '@/lib/monthlyReport';

interface Count { month: string; recipients: number; done: number; pro: number; withKommun: number; queued: boolean; perDay: number; days: number }
type Answer<T> = T & { error?: string };

const nf = new Intl.NumberFormat('sv-SE');

/** lifecycle-emails' monthly mode; anything that goes wrong comes back as an error, never thrown */
async function call<T>(monthly: Record<string, unknown>): Promise<{ data: Answer<T> | null; error: string | null }> {
  try {
    const { data, error } = await supabase.functions.invoke<Answer<T>>('lifecycle-emails', { body: { monthly } });
    if (error || !data) return { data: null, error: 'Kunde inte nå lifecycle-emails. Är den deployad?' };
    if (data.error) return { data: null, error: data.error };
    return { data, error: null };
  } catch {
    return { data: null, error: 'Kunde inte nå lifecycle-emails. Är den deployad?' };
  }
}

/**
 * The month's reported crimes to every account: a test to the admin first, then in line. The
 * hourly run sends a little a day, under Resend's free 100 a day, until everyone has it.
 */
const MonthlyEmailPanel = () => {
  const [count, setCount] = useState<Count | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await call<Count>({ count: true });
    if (error) { setStatus(error); return; }
    setCount(data);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const test = async () => {
    setBusy(true);
    setStatus('Skickar testmejlen…');
    const { data, error } = await call<{ sent: number; to: string; kommun: string }>({ preview: true, month: count?.month });
    setStatus(error ?? `${data!.sent} av 3 testmejl skickade till ${data!.to} (${data!.kommun}): med Pro, utan Pro och utan kommun.`);
    setBusy(false);
  };

  const start = async () => {
    if (!count) return;
    if (!window.confirm(`Skicka månadsmejlet för ${monthLabel(count.month)} till ${nf.format(count.recipients)} konton? Det går ut av sig självt, högst ${count.perDay} om dagen, så det tar ungefär ${count.days} ${count.days === 1 ? 'dag' : 'dagar'}.`)) return;
    setBusy(true);
    setStatus('Startar…');
    const { data, error } = await call<{ sent: number }>({ start: true, month: count.month });
    setStatus(error ?? `Startat. ${nf.format(data!.sent)} mejl skickade nu, resten går ut av sig självt.`);
    setBusy(false);
    void load();
  };

  const stop = async () => {
    setBusy(true);
    const { error } = await call<{ stopped: boolean }>({ stop: true });
    setStatus(error ?? 'Utskicket är stoppat. De som redan fått mejlet får det inte igen om du startar på nytt.');
    setBusy(false);
    void load();
  };

  return (
    <section className="rounded-lg border border-border p-4">
      <h3 className="text-sm font-semibold">Månadsmejl</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        Ett mejl till alla konton om månadens anmälda brott i deras kommun. Utan Pro ser de antalet, Polisens publicerade händelser och det vanligaste brottet. Med Pro ser de allt. Skicka ett test till dig själv först.
      </p>
      {count && (
        <p className="mt-2 text-sm">
          {monthLabel(count.month).replace(/^./, (c) => c.toUpperCase())}: <strong>{nf.format(count.recipients)}</strong> konton har inte fått mejlet än
          {count.recipients > 0 && <> ({nf.format(count.pro)} med Pro, {nf.format(count.recipients - count.withKommun)} utan kommun)</>}.
          {count.done > 0 && <> {nf.format(count.done)} har redan fått det.</>}
          {count.queued && count.recipients > 0 && <> Utskicket pågår: högst {count.perDay} om dagen mellan 8 och 19, så att välkomstmejlen till nya konton alltid får plats. Ungefär {count.days} {count.days === 1 ? 'dag' : 'dagar'} kvar.</>}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={test} disabled={busy || !count}>
          <Mail className="mr-2 h-4 w-4" /> Skicka testmejl till mig
        </Button>
        {count?.queued ? (
          <Button size="sm" variant="outline" onClick={stop} disabled={busy}>
            <Square className="mr-2 h-4 w-4" /> Stoppa utskicket
          </Button>
        ) : (
          <Button size="sm" onClick={start} disabled={busy || !count || count.recipients === 0}>
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />} Skicka till alla
          </Button>
        )}
      </div>
      {status && <p className="mt-2 text-sm text-muted-foreground" role="status">{status}</p>}
    </section>
  );
};

export default MonthlyEmailPanel;
