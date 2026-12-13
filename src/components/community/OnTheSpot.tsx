import { Link } from 'react-router-dom';
import { ChevronRight, Megaphone } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { useEventReports } from '@/hooks/useEventReports';
import { parseIncidentTime } from '@/lib/incidentTime';
import { reportFromEventUrl } from '@/lib/communityReports';
import { formatTimeAgo } from '@/lib/timeAgo';

/** How long after an event someone can still be on the spot */
const ON_THE_SPOT_MS = 12 * 60 * 60 * 1000;
export const isOnTheSpotTime = (time: string, now = Date.now()) => {
  const at = parseIncidentTime(time)?.getTime();
  return at !== undefined && now - at < ON_THE_SPOT_MS;
};

interface Props {
  event: { id: string; title: string; area: string; lat: number; lng: number; time: string };
  now?: number;
}

/**
 * "Från platsen" on a police event's page: what people there have reported about it
 * (medborgarrapporter carrying its id, from hooks/useEventReports), and, while it is recent, "Är du på plats?" to add one.
 */
const OnTheSpot = ({ event, now = Date.now() }: Props) => {
  const { user } = useAuth();
  // All reports about this event, however old (one request, shared with its photo gallery)
  const here = useEventReports(event.id, Boolean(user));
  const recent = isOnTheSpotTime(event.time, now);
  if (!recent && here.length === 0) return null;

  return (
    <section className="mt-10" aria-labelledby="fran-platsen">
      <p className="ca-meta !text-[10px]">Medborgarrapporter</p>
      <h2 id="fran-platsen" className="mt-1 font-['Archivo',Inter,sans-serif] text-lg font-extrabold text-foreground">Från platsen</h2>
      {here.length > 0 && (
        <ul className="mt-3 divide-y divide-[hsl(var(--ca-line))] rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-card">
          {here.map((r) => (
            <li key={r.id} className="px-4 py-3">
              <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <span className="h-2 w-2 shrink-0 rotate-45 rounded-[1px] bg-[#f97316]" aria-hidden />
                <span className="min-w-0 flex-1 truncate">{r.title}</span>
                <span className="ca-meta shrink-0 !text-[10px]">{formatTimeAgo(r.time)}</span>
              </p>
              {r.description && <p className="mt-1 text-sm leading-relaxed text-[hsl(var(--ca-text-2))]">{r.description}</p>}
              {r.image_url && <img src={r.image_url} alt="Bild från platsen" loading="lazy" className="mt-2 h-20 w-28 rounded-lg object-cover" />}
            </li>
          ))}
        </ul>
      )}
      {recent && (
        <Link
          to={reportFromEventUrl(event)}
          className="mt-3 flex items-center gap-3 rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-card px-4 py-3.5 transition hover:bg-[hsl(var(--ca-panel-2))]"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
            <Megaphone className="h-[18px] w-[18px]" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold text-foreground">Är du på plats? Berätta vad du ser</span>
            <span className="block text-xs text-[hsl(var(--ca-text-2))]">
              {user ? 'Polis, rök, avspärrning: det syns här och på kartan för alla i närheten.' : 'Gratis med ett konto. Det syns här och på kartan.'}
            </span>
          </span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        </Link>
      )}
    </section>
  );
};

export default OnTheSpot;
