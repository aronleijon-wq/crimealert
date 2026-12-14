// Citizen reports waiting before they are shown (submit-community-report, _shared/reportReview):
// a new account, words that point out a person, or what the AI check stopped. Approve shows it to
// everyone; remove deletes it; remove and shut out also stops the writer from posting again.
import { useCallback, useEffect, useState } from 'react';
import { Loader2, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';
import { REPORT_CATEGORY_LABELS } from '../../../supabase/functions/_shared/reportCategories';

interface Pending {
  id: string;
  user_id: string;
  category: string;
  title: string;
  description: string;
  area: string | null;
  created_at: string;
  review_reason: string | null;
  image_url: string | null;
}

const ago = (iso: string) => {
  const minutes = Math.floor((Date.now() - Date.parse(iso)) / 60000);
  return minutes < 60 ? `${minutes} min sedan` : minutes < 48 * 60 ? `${Math.floor(minutes / 60)} h sedan` : `${Math.floor(minutes / 1440)} d sedan`;
};

type Untyped = { from: (t: string) => { select: (c: string) => { eq: (k: string, v: string) => { order: (k: string) => { limit: (n: number) => PromiseLike<{ data: Pending[] | null; error: unknown }> } } } } };

const PendingReports = () => {
  const [items, setItems] = useState<Pending[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    // review_reason is new (migration 20261130090000_report_review), so the typed client may not know it yet
    const { data } = await (supabase as unknown as Untyped).from('community_reports')
      .select('id, user_id, category, title, description, area, created_at, review_reason, image_url')
      .eq('status', 'pending').order('created_at').limit(200);
    setItems(data ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const act = async (item: Pending, action: 'approve' | 'remove' | 'ban') => {
    setBusy(item.id);
    try {
      if (action === 'approve') {
        const { error } = await supabase.from('community_reports').update({ status: 'open' }).eq('id', item.id);
        if (error) throw error;
        // Those who watch the place are told now, if it is still news (send-push-notifications)
        supabase.functions.invoke('send-push-notifications', { body: { mode: 'report', reportId: item.id } }).catch(() => {});
        toast.success('Godkänd. Rapporten syns nu för alla.');
      } else {
        const { error } = await supabase.from('community_reports').delete().eq('id', item.id);
        if (error) throw error;
        if (action === 'ban') {
          const { error: banError } = await supabase.from('posting_bans').insert({ user_id: item.user_id, target_id: item.id });
          if (banError && banError.code !== '23505') throw banError;
        }
        toast.success(action === 'ban' ? 'Borttagen, och skribenten kan inte skriva mer.' : 'Rapporten är borttagen.');
      }
      setItems((all) => all?.filter((r) => r.id !== item.id) ?? null);
    } catch {
      toast.error('Det gick inte. Försök igen.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <ShieldCheck className="h-6 w-6 text-primary" aria-hidden />
          <div>
            <CardTitle className="text-xl">Rapporter som väntar{items && items.length > 0 ? ` (${items.length})` : ''}</CardTitle>
            <CardDescription>Alla nya rapporter hamnar här och visas inte förrän du godkänner dem. Etiketten säger vad granskningen såg.</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {items === null ? (
          <div className="flex justify-center py-4"><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>
        ) : items.length === 0 ? (
          <p className="text-sm text-muted-foreground">Inga rapporter väntar.</p>
        ) : items.map((item) => (
          <div key={item.id} className="rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">{(REPORT_CATEGORY_LABELS as Record<string, string>)[item.category] ?? item.category}</span>
              {item.area && <span>· {item.area}</span>}
              <span>· {ago(item.created_at)}</span>
              {item.review_reason && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-medium text-amber-700 dark:text-amber-300">{item.review_reason}</span>}
            </div>
            <p className="mt-2 text-sm font-semibold">{item.title}</p>
            {item.description && <p className="mt-1 whitespace-pre-wrap break-words text-sm">{item.description}</p>}
            {item.image_url && <img src={item.image_url} alt="Bild i rapporten" className="mt-2 max-h-48 rounded-md object-cover" />}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" disabled={busy === item.id} onClick={() => act(item, 'approve')}>Godkänn</Button>
              <Button size="sm" variant="destructive" disabled={busy === item.id} onClick={() => act(item, 'remove')}>Ta bort</Button>
              <Button size="sm" variant="destructive" disabled={busy === item.id} onClick={() => act(item, 'ban')}>Ta bort och stäng av skribenten</Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  );
};

export default PendingReports;
