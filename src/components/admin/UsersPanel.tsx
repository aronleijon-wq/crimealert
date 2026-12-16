// "Användare och rapporter" on the admin page: the latest citizen reports and comments with who
// wrote them, and every account by e-mail and name (admin-users) with what it has written. From
// here an admin deletes a report or a comment, shuts a
// writer out from writing reports and comments (posting_bans, which submit-community-report and
// the comments' rule check), or lets them back in. The database allows admins all three
// (migration 20261020200000_moderation).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Search, Trash2, UserX, Users } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { authorLabel, filterCounts, filterUsers, type AdminUser, type UserFilter } from '@/lib/adminUsers';
import { REPORT_CATEGORY_LABELS } from '../../../supabase/functions/_shared/reportCategories';

interface Report {
  id: string;
  user_id: string;
  category: string;
  title: string;
  description: string;
  area: string | null;
  created_at: string;
  image_url: string | null;
  status: string;
}

interface Comment {
  id: string;
  user_id: string;
  incident_id: string;
  text: string;
  created_at: string;
}

const REPORT_COLUMNS = 'id, user_id, category, title, description, area, created_at, image_url, status';
const COMMENT_COLUMNS = 'id, user_id, incident_id, text, created_at';
const LATEST = 40;
const SHOWN = 50;

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('sv-SE', { dateStyle: 'short', timeStyle: 'short' }) : '–');
const dayOf = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
const categoryLabel = (c: string) => (REPORT_CATEGORY_LABELS as Record<string, string>)[c] ?? c;

// The reports table's columns are newer than the typed client in places
type Untyped<T> = { from: (t: string) => { select: (c: string) => { order: (k: string, o: { ascending: boolean }) => { limit: (n: number) => PromiseLike<{ data: T[] | null; error: unknown }> }; eq: (k: string, v: string) => { order: (k: string, o: { ascending: boolean }) => PromiseLike<{ data: T[] | null; error: unknown }> } } } };
const reportsTable = () => (supabase as unknown as Untyped<Report>).from('community_reports');
const commentsTable = () => (supabase as unknown as Untyped<Comment>).from('incident_comments');

/** Where a comment was written: a kommun's chat ("kommun:Nacka") or under an event */
const commentPlace = (incidentId: string) =>
  incidentId.startsWith('kommun:') ? { label: `Chatten för ${incidentId.slice(7)}`, to: null } : { label: 'Under en händelse', to: `/handelse/${encodeURIComponent(incidentId)}` };

/** One report with its writer and what an admin can do with it */
const ReportRow = ({ report, author, busy, onDelete, onDeleteAndBan }: {
  report: Report; author?: AdminUser; busy: boolean; onDelete: () => void; onDeleteAndBan?: () => void;
}) => (
  <div className="rounded-lg border border-border p-3">
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      <span className="font-semibold text-foreground">{categoryLabel(report.category)}</span>
      {report.area && <span>· {report.area}</span>}
      <span>· {when(report.created_at)}</span>
      {report.status === 'pending' && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-medium text-amber-700 dark:text-amber-300">Väntar</span>}
    </div>
    {author !== undefined || onDeleteAndBan ? <p className="mt-1 text-xs text-muted-foreground">Av {authorLabel(author)}{author?.banned_at ? ' · avstängd' : ''}</p> : null}
    <p className="mt-2 text-sm font-semibold">{report.title}</p>
    {report.description && <p className="mt-1 whitespace-pre-wrap break-words text-sm">{report.description}</p>}
    {report.image_url && <img src={report.image_url} alt="Bild i rapporten" loading="lazy" className="mt-2 max-h-40 rounded-md object-cover" />}
    <div className="mt-3 flex flex-wrap gap-2">
      <Button size="sm" variant="destructive" disabled={busy} onClick={onDelete}><Trash2 className="mr-1.5 h-3.5 w-3.5" />Ta bort</Button>
      {onDeleteAndBan && !author?.banned_at && (
        <Button size="sm" variant="outline" disabled={busy} onClick={onDeleteAndBan}><UserX className="mr-1.5 h-3.5 w-3.5" />Ta bort och stäng av</Button>
      )}
    </div>
  </div>
);

/** One comment with its writer, where it was written and what an admin can do with it */
const CommentRow = ({ comment, author, busy, onDelete, onDeleteAndBan }: {
  comment: Comment; author?: AdminUser; busy: boolean; onDelete: () => void; onDeleteAndBan?: () => void;
}) => {
  const place = commentPlace(comment.incident_id);
  return (
    <div className="rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        {place.to ? <Link to={place.to} className="font-semibold text-foreground hover:underline">{place.label}</Link> : <span className="font-semibold text-foreground">{place.label}</span>}
        <span>· {when(comment.created_at)}</span>
      </div>
      {onDeleteAndBan && <p className="mt-1 text-xs text-muted-foreground">Av {authorLabel(author)}{author?.banned_at ? ' · avstängd' : ''}</p>}
      <p className="mt-2 whitespace-pre-wrap break-words text-sm">{comment.text}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" variant="destructive" disabled={busy} onClick={onDelete}><Trash2 className="mr-1.5 h-3.5 w-3.5" />Ta bort</Button>
        {onDeleteAndBan && !author?.banned_at && (
          <Button size="sm" variant="outline" disabled={busy} onClick={onDeleteAndBan}><UserX className="mr-1.5 h-3.5 w-3.5" />Ta bort och stäng av</Button>
        )}
      </div>
    </div>
  );
};

const UsersPanel = () => {
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [tab, setTab] = useState<'reports' | 'comments' | 'users'>('reports');
  const [latest, setLatest] = useState<Report[] | null>(null);
  const [latestComments, setLatestComments] = useState<Comment[] | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<UserFilter>('all');
  const [shown, setShown] = useState(SHOWN);
  /** The account whose reports or comments are open under it */
  const [open, setOpen] = useState<{ id: string; kind: 'reports' | 'comments' } | null>(null);
  const [theirs, setTheirs] = useState<Report[] | null>(null);
  const [theirComments, setTheirComments] = useState<Comment[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(null);
    const [{ data, error }, { data: reports }, { data: comments }] = await Promise.all([
      supabase.functions.invoke<{ users?: AdminUser[]; error?: string }>('admin-users', { body: {} }),
      reportsTable().select(REPORT_COLUMNS).order('created_at', { ascending: false }).limit(LATEST),
      commentsTable().select(COMMENT_COLUMNS).order('created_at', { ascending: false }).limit(LATEST),
    ]);
    if (error || !data?.users) setFailed(data?.error ?? 'Funktionen admin-users svarar inte. Är den deployad?');
    else setUsers(data.users);
    setLatest(reports ?? []);
    setLatestComments(comments ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const byId = useMemo(() => new Map((users ?? []).map((u) => [u.id, u])), [users]);
  const counts = useMemo(() => filterCounts(users ?? []), [users]);
  const found = useMemo(() => filterUsers(users ?? [], search, filter), [users, search, filter]);
  useEffect(() => setShown(SHOWN), [search, filter]);

  const patchUser = (id: string, change: Partial<AdminUser>) =>
    setUsers((all) => all?.map((u) => (u.id === id ? { ...u, ...change } : u)) ?? null);

  const ban = async (user: AdminUser, reportId: string | null = null) => {
    const { error } = await supabase.from('posting_bans').insert({ user_id: user.id, target_id: reportId });
    if (error && error.code !== '23505') throw error;
    patchUser(user.id, { banned_at: new Date().toISOString() });
  };

  const setBan = async (user: AdminUser, shutOut: boolean) => {
    if (shutOut && !window.confirm(`Stänga av ${user.email}? Hen kan då inte skriva rapporter eller kommentarer.`)) return;
    setBusy(user.id);
    try {
      if (shutOut) await ban(user);
      else {
        const { error } = await supabase.from('posting_bans').delete().eq('user_id', user.id);
        if (error) throw error;
        patchUser(user.id, { banned_at: null });
      }
      toast.success(shutOut ? 'Avstängd. Hen kan inte skriva mer.' : 'Släppt in igen. Hen kan skriva igen.');
    } catch {
      toast.error('Det gick inte. Försök igen.');
    } finally {
      setBusy(null);
    }
  };

  const remove = async (report: Report, andBan: boolean) => {
    const author = byId.get(report.user_id);
    const question = andBan
      ? `Ta bort rapporten "${report.title}" och stänga av ${author?.email ?? 'skribenten'}?`
      : `Ta bort rapporten "${report.title}"? Det går inte att ångra.`;
    if (!window.confirm(question)) return;
    setBusy(report.id);
    try {
      const { error } = await supabase.from('community_reports').delete().eq('id', report.id);
      if (error) throw error;
      if (andBan && author) await ban(author, report.id);
      setLatest((all) => all?.filter((r) => r.id !== report.id) ?? null);
      setTheirs((all) => all?.filter((r) => r.id !== report.id) ?? null);
      if (author) patchUser(author.id, { reports: Math.max(0, author.reports - 1) });
      toast.success(andBan ? 'Borttagen, och skribenten kan inte skriva mer.' : 'Rapporten är borttagen.');
    } catch {
      toast.error('Det gick inte. Försök igen.');
    } finally {
      setBusy(null);
    }
  };

  const removeComment = async (comment: Comment, andBan: boolean) => {
    const author = byId.get(comment.user_id);
    const question = andBan
      ? `Ta bort kommentaren och stänga av ${author?.email ?? 'skribenten'}?`
      : 'Ta bort kommentaren? Det går inte att ångra.';
    if (!window.confirm(question)) return;
    setBusy(comment.id);
    try {
      const { error } = await supabase.from('incident_comments').delete().eq('id', comment.id);
      if (error) throw error;
      if (andBan && author) await ban(author, comment.id);
      setLatestComments((all) => all?.filter((c) => c.id !== comment.id) ?? null);
      setTheirComments((all) => all?.filter((c) => c.id !== comment.id) ?? null);
      if (author) patchUser(author.id, { comments: Math.max(0, author.comments - 1) });
      toast.success(andBan ? 'Borttagen, och skribenten kan inte skriva mer.' : 'Kommentaren är borttagen.');
    } catch {
      toast.error('Det gick inte. Försök igen.');
    } finally {
      setBusy(null);
    }
  };

  const toggle = async (user: AdminUser, kind: 'reports' | 'comments') => {
    if (open?.id === user.id && open.kind === kind) { setOpen(null); return; }
    setOpen({ id: user.id, kind });
    if (kind === 'reports') {
      setTheirs(null);
      const { data } = await reportsTable().select(REPORT_COLUMNS).eq('user_id', user.id).order('created_at', { ascending: false });
      setTheirs(data ?? []);
    } else {
      setTheirComments(null);
      const { data } = await commentsTable().select(COMMENT_COLUMNS).eq('user_id', user.id).order('created_at', { ascending: false });
      setTheirComments(data ?? []);
    }
  };

  const FILTERS: { value: UserFilter; label: string }[] = [
    { value: 'all', label: 'Alla' },
    { value: 'writers', label: 'Har skrivit' },
    { value: 'banned', label: 'Avstängda' },
  ];

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <Users className="h-6 w-6 text-primary" aria-hidden />
          <div>
            <CardTitle className="text-xl">Användare och rapporter</CardTitle>
            <CardDescription>Ta bort rapporter och kommentarer, och stäng av den som missköter sig. En avstängd kan inte skriva rapporter eller kommentarer.</CardDescription>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap gap-2" role="tablist" aria-label="Visa">
          <Button size="sm" role="tab" aria-selected={tab === 'reports'} variant={tab === 'reports' ? 'default' : 'outline'} onClick={() => setTab('reports')}>Senaste rapporter</Button>
          <Button size="sm" role="tab" aria-selected={tab === 'comments'} variant={tab === 'comments' ? 'default' : 'outline'} onClick={() => setTab('comments')}>Senaste kommentarer</Button>
          <Button size="sm" role="tab" aria-selected={tab === 'users'} variant={tab === 'users' ? 'default' : 'outline'} onClick={() => setTab('users')}>
            Användare{users ? ` (${users.length})` : ''}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {failed && <p className="rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">{failed}</p>}

        {tab === 'reports' ? (
          latest === null ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : latest.length === 0 ? (
            <p className="text-sm text-muted-foreground">Inga rapporter.</p>
          ) : latest.map((r) => (
            <ReportRow key={r.id} report={r} author={byId.get(r.user_id)} busy={busy === r.id}
              onDelete={() => remove(r, false)} onDeleteAndBan={() => remove(r, true)} />
          ))
        ) : tab === 'comments' ? (
          latestComments === null ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : latestComments.length === 0 ? (
            <p className="text-sm text-muted-foreground">Inga kommentarer.</p>
          ) : latestComments.map((c) => (
            <CommentRow key={c.id} comment={c} author={byId.get(c.user_id)} busy={busy === c.id}
              onDelete={() => removeComment(c, false)} onDeleteAndBan={() => removeComment(c, true)} />
          ))
        ) : users === null ? (
          !failed && <Loader2 className="h-5 w-5 animate-spin text-primary" />
        ) : (
          <>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Sök på e-post eller namn" aria-label="Sök på e-post eller namn" className="pl-9" />
            </div>
            <div className="flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <Button key={f.value} size="sm" variant={filter === f.value ? 'secondary' : 'ghost'} aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
                  {f.label} ({counts[f.value]})
                </Button>
              ))}
            </div>
            {found.length === 0 && <p className="text-sm text-muted-foreground">Ingen träff.</p>}
            <ul className="divide-y divide-border rounded-lg border border-border">
              {found.slice(0, shown).map((u) => (
                <li key={u.id} className="p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="break-all text-sm font-semibold">{u.email}</p>
                      <p className="text-xs text-muted-foreground">
                        {u.name ? `${u.name} · ` : ''}Gick med {dayOf(u.created_at)} · senast inne {dayOf(u.last_sign_in_at)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {u.reports} rapporter · {u.comments} kommentarer
                        {u.banned_at && <span className="ml-2 rounded-full bg-destructive/15 px-2 py-0.5 font-medium text-destructive">Avstängd sedan {dayOf(u.banned_at)}</span>}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {u.reports > 0 && (
                        <Button size="sm" variant="outline" aria-expanded={open?.id === u.id && open.kind === 'reports'} onClick={() => toggle(u, 'reports')}>
                          {open?.id === u.id && open.kind === 'reports' ? 'Dölj rapporter' : `Rapporter (${u.reports})`}
                        </Button>
                      )}
                      {u.comments > 0 && (
                        <Button size="sm" variant="outline" aria-expanded={open?.id === u.id && open.kind === 'comments'} onClick={() => toggle(u, 'comments')}>
                          {open?.id === u.id && open.kind === 'comments' ? 'Dölj kommentarer' : `Kommentarer (${u.comments})`}
                        </Button>
                      )}
                      {u.banned_at ? (
                        <Button size="sm" variant="outline" disabled={busy === u.id} onClick={() => setBan(u, false)}>Släpp in igen</Button>
                      ) : (
                        <Button size="sm" variant="destructive" disabled={busy === u.id} onClick={() => setBan(u, true)}><UserX className="mr-1.5 h-3.5 w-3.5" />Stäng av</Button>
                      )}
                    </div>
                  </div>
                  {open?.id === u.id && open.kind === 'reports' && (
                    <div className="mt-3 space-y-2">
                      {theirs === null ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : theirs.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Inga rapporter kvar.</p>
                      ) : theirs.map((r) => (
                        <ReportRow key={r.id} report={r} busy={busy === r.id} onDelete={() => remove(r, false)} />
                      ))}
                    </div>
                  )}
                  {open?.id === u.id && open.kind === 'comments' && (
                    <div className="mt-3 space-y-2">
                      {theirComments === null ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : theirComments.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Inga kommentarer kvar.</p>
                      ) : theirComments.map((c) => (
                        <CommentRow key={c.id} comment={c} busy={busy === c.id} onDelete={() => removeComment(c, false)} />
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
            {found.length > shown && (
              <Button variant="outline" className="w-full" onClick={() => setShown((n) => n + SHOWN)}>
                Visa fler ({found.length - shown} kvar)
              </Button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
};

export default UsersPanel;
