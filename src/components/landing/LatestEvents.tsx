import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { eventPath } from '@/lib/share';
import { FREE_DELAY_MINUTES } from '../../../supabase/functions/_shared/planFacts';
import type { OpsEvent } from './OpsMap';
import type { LandingLive } from './useLandingLive';

const DOT: Record<OpsEvent['tone'], string> = {
  red: 'bg-[hsl(var(--ca-red))]',
  amber: 'bg-[hsl(var(--ca-amber))]',
  steel: 'bg-[hsl(var(--ca-steel))]',
  violet: 'bg-[hsl(280_70%_64%)]',
};

const ROWS = 5;

/** The newest of Polisen's events in plain words, each opening its own page. */
const LatestEvents = ({ live }: { live: LandingLive }) => {
  const rows = live.events.slice(0, ROWS);
  return (
    <section aria-labelledby="senaste-rubrik" className="w-full overflow-hidden rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-[hsl(var(--ca-panel)/0.85)] shadow-[0_40px_100px_-40px_rgba(0,0,0,0.9)] backdrop-blur-md">
      <div className="flex items-center justify-between gap-3 border-b border-[hsl(var(--ca-line))] px-5 py-4">
        <h2 id="senaste-rubrik" className="text-[17px] font-semibold text-[hsl(var(--ca-text))]">Senaste händelserna</h2>
        <span className="flex items-center gap-2 text-[14px] text-[hsl(var(--ca-text-2))]">
          <span className="h-2 w-2 rounded-full bg-[hsl(var(--ca-red))] animate-pulse-dot" aria-hidden />
          {live.updatedAt ? `Uppdaterad ${live.updatedAt}` : 'Hela Sverige'}
        </span>
      </div>

      {live.failed ? (
        <p className="px-5 py-8 text-[16px] text-[hsl(var(--ca-text-2))]">Händelserna kunde inte hämtas just nu. Försök igen om en stund.</p>
      ) : live.loading || rows.length === 0 ? (
        <ul aria-label="Laddar händelser" className="divide-y divide-[hsl(var(--ca-line))]">
          {Array.from({ length: ROWS }, (_, i) => (
            <li key={i} className="flex items-center gap-3 px-5 py-4">
              <span className="h-2.5 w-2.5 rounded-full bg-[hsl(var(--ca-panel-3))]" />
              <span className="h-4 w-40 animate-pulse rounded bg-[hsl(var(--ca-panel-3))]" />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="divide-y divide-[hsl(var(--ca-line))]">
          {rows.map((e) => (
            <li key={e.id}>
              <Link to={eventPath(e.id)} className="group flex items-center gap-3.5 px-5 py-3.5 transition hover:bg-[hsl(var(--ca-panel-3))]">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[e.tone]}`} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[16px] font-semibold text-[hsl(var(--ca-text))]">{e.label}</span>
                  <span className="block truncate text-[15px] text-[hsl(var(--ca-text-2))]">{e.area}</span>
                </span>
                <span className="shrink-0 text-[15px] tabular-nums text-[hsl(var(--ca-text-2))]">{e.time}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-[hsl(var(--ca-line))] px-5 py-4">
        <p className="text-[14px] text-[hsl(var(--ca-text-2))]">Utan Pro visas händelserna {FREE_DELAY_MINUTES} minuter efter Polisen.</p>
        <Link to="/karta" className="group inline-flex items-center gap-1.5 text-[15px] font-semibold text-[hsl(var(--ca-text))]">
          Öppna kartan
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </div>
    </section>
  );
};

export default LatestEvents;
