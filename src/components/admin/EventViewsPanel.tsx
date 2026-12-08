import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Loader2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';
import { cleanPoliceTitle } from '@/lib/feed';
import { sourceLabel } from '@/lib/monitoring';
import { eventPath } from '@/lib/share';

export interface EventViewRow {
  incident_id: string;
  views: number;
  sources: { source: string; views: number }[] | null;
  title: string | null;
  area: string | null;
  time: string | null;
  category: string | null;
}

const RANGES = [
  { days: 1, label: 'Idag' },
  { days: 7, label: '7 dagar' },
  { days: 30, label: '30 dagar' },
];

/** An event without Polisen's title: a traffic disruption, a citizen report or one gone from the archive */
const fallbackTitle = (id: string) => (id.startsWith('tv-') ? 'Trafikstörning' : `Händelse ${id}`);

const shortDate = (iso: string) =>
  new Date(iso).toLocaleString('sv-SE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Stockholm' });

/** The events opened most often (event_views, counted by lib/monitoring trackEventView), and from where */
const EventViewsPanel = () => {
  const [days, setDays] = useState(1);
  const [rows, setRows] = useState<EventViewRow[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    setRows(null);
    supabase.rpc('top_event_views', { _days: days, _limit: 20 }).then(({ data, error: rpcError }) => {
      if (!live) return;
      setError(!!rpcError);
      setRows(rpcError ? [] : ((data ?? []) as unknown as EventViewRow[]));
    });
    return () => { live = false; };
  }, [days]);

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <Eye className="h-6 w-6 text-primary" />
          <div>
            <CardTitle className="text-xl">Mest lästa händelser</CardTitle>
            <CardDescription>
              Hur många gånger varje händelse har öppnats: på kartan, i listan, på händelsesidan eller i flödet. Utan personuppgifter.
            </CardDescription>
          </div>
        </div>
        <div className="flex gap-2 pt-2" role="group" aria-label="Period">
          {RANGES.map((r) => (
            <button
              key={r.days}
              type="button"
              onClick={() => setDays(r.days)}
              aria-pressed={days === r.days}
              className={`rounded-full px-3 py-1 text-xs font-medium ${days === r.days ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground'}`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-muted-foreground">Räkningen finns inte än. Kör databasmigreringen för mest lästa händelser.</p>
        ) : !rows ? (
          <Loader2 className="h-5 w-5 animate-spin text-primary" />
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Inga öppnade händelser räknade under perioden än.</p>
        ) : (
          <ol className="space-y-3">
            {rows.map((r, i) => (
              <li key={r.incident_id} className="flex gap-3">
                <span className="w-6 shrink-0 pt-0.5 text-right text-sm tabular-nums text-muted-foreground">{i + 1}.</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-3">
                    <Link to={eventPath(r.incident_id)} className="text-sm font-medium text-foreground hover:underline">
                      {r.title ? cleanPoliceTitle(r.title) : fallbackTitle(r.incident_id)}
                    </Link>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">{r.views}</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground">
                    {[r.area, r.time ? shortDate(r.time) : null].filter(Boolean).join(' · ')}
                    {r.sources?.length ? `${r.area || r.time ? ' · ' : ''}${r.sources.slice(0, 3).map((s) => `${sourceLabel(s.source)} ${s.views}`).join(', ')}` : ''}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        )}
      </CardContent>
    </Card>
  );
};

export default EventViewsPanel;
