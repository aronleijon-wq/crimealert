import { useMemo } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ChevronRight, ExternalLink, Lock, Map as MapIcon } from 'lucide-react';
import Discussion from '@/components/community/Discussion';
import OnTheSpot from '@/components/community/OnTheSpot';
import FollowButton from '@/components/community/FollowButton';
import Header from '@/components/Header';
import ShareButton from '@/components/ShareButton';
import ShareCardButton from '@/components/ShareCardButton';
import SwedenLocator from '@/components/SwedenLocator';
import { SWEDISH_KOMMUNER } from '@/data/kommuner';
import { incidentTypeConfig } from '@/data/mockIncidents';
import { useIsPremium } from '@/hooks/useIsPremium';
import { usePoliceEvents } from '@/hooks/usePoliceEvents';
import { useTrafikverketEvents } from '@/hooks/useTrafikverketEvents';
import { useSEO } from '@/hooks/useSEO';
import { cleanPoliceTitle } from '@/lib/feed';
import { parseIncidentTime } from '@/lib/incidentTime';
import { kommunPath, kommunStats } from '@/lib/kommunPages';
import { eventPath, eventUrl } from '@/lib/share';
import { cardTime, drawEventCard } from '@/lib/shareCard';
import { formatTimeAgo } from '@/lib/timeAgo';
import { illustrationFocus, illustrationFor } from '@/lib/eventIllustration';
import { isSummaryPart } from '../../supabase/functions/_shared/summaryEvents';
import { watchedKommunFor } from '../../supabase/functions/_shared/notifications';

const fullTime = (time: string) =>
  parseIncidentTime(time)?.toLocaleString('sv-SE', {
    weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Stockholm',
  }) ?? '';

const primaryButton = 'inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-[0_0_24px_-8px_hsl(var(--ca-red))] transition hover:bg-primary/90';
const secondaryButton = 'inline-flex h-11 items-center gap-2 rounded-xl border border-[hsl(var(--ca-line-strong))] px-5 text-sm font-medium text-foreground transition hover:border-primary/50';

const Handelse = () => {
  const { id = '' } = useParams();
  const wantsChat = new URLSearchParams(useLocation().search).has('chatt');
  const { incidents, loading: policeLoading } = usePoliceEvents();
  // Trafikverket's disruptions (ids "tv-…") open here too, from the same live list as the map
  const isTraffic = id.startsWith('tv-');
  const { incidents: traffic, loading: trafficLoading } = useTrafikverketEvents();
  const loading = isTraffic ? trafficLoading : policeLoading;
  const { isPremium } = useIsPremium();
  const incident = useMemo(() => (isTraffic ? traffic : incidents).find((i) => i.id === id) ?? null, [isTraffic, traffic, incidents, id]);
  const kommun = incident ? watchedKommunFor(incident.area, SWEDISH_KOMMUNER) : null;
  const title = incident ? cleanPoliceTitle(incident.title) : '';
  const more = useMemo(
    () => (incident && kommun ? kommunStats(incidents, kommun).events.filter((i) => i.id !== incident.id).slice(0, 5) : []),
    [incidents, incident, kommun],
  );

  useSEO({
    title: incident ? `${title} | CrimeAlert` : 'Händelse | CrimeAlert',
    description: incident
      ? `${incident.originalType || incidentTypeConfig[incident.type]?.label || 'Händelse'} i ${incident.area}, ${fullTime(incident.time)}. Se den på kartan på CrimeAlert.`
      : 'Polisens händelser i Sverige på karta.',
    canonical: `https://crimealert.se${eventPath(id)}`,
    // An event older than a week is gone from here; keep its empty page out of search results
    noindex: !loading && !incident,
  });

  const isSummary = !!incident?.originalType?.toLowerCase().includes('sammanfattning');
  // A picture of the kind of event (lib/eventIllustration); not of the place itself
  const illustration = incident ? illustrationFor(incident) : null;
  const policeUrl = incident?.url?.startsWith('/') ? `https://polisen.se${incident.url}` : incident?.url ?? null;
  const config = incident ? incidentTypeConfig[incident.type] ?? incidentTypeConfig.other : null;

  return (
    <div className="ca-dark flex h-[100dvh] flex-col">
      <Header />
      <main className="relative flex-1 overflow-y-auto">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[420px] ca-gridlines"
          style={{ maskImage: 'linear-gradient(to bottom, black, transparent)', WebkitMaskImage: 'linear-gradient(to bottom, black, transparent)' }}
          aria-hidden
        />
        <div className="relative mx-auto max-w-2xl px-4 pb-20">
          {loading && !incident ? (
            <div className="space-y-3 pt-10" aria-hidden>
              <div className="h-4 w-1/3 animate-pulse rounded bg-[hsl(var(--ca-panel-3))]" />
              <div className="h-10 w-4/5 animate-pulse rounded bg-[hsl(var(--ca-panel-3))]" />
              <div className="h-24 animate-pulse rounded-xl bg-[hsl(var(--ca-panel-3))]" />
            </div>
          ) : !incident || !config ? (
            <section className="py-16 text-center">
              <h1 className="ca-display text-4xl uppercase text-foreground">Händelsen visas inte</h1>
              <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-[hsl(var(--ca-text-2))]">
                {isTraffic
                  ? 'Trafikstörningen är över, eller så har Trafikverket tagit bort den.'
                  : 'Den är äldre än en vecka, eller så hände den nyss: utan Pro syns Polisens händelser efter 15 minuter.'}
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                <Link to="/karta" className={primaryButton}><MapIcon className="h-4 w-4" /> Till kartan</Link>
                {!isTraffic && <Link to="/prisplan" className={secondaryButton}>Om Pro</Link>}
              </div>
            </section>
          ) : (
            <>
              <nav aria-label="Brödsmulor" className="ca-meta flex items-center gap-1.5 pt-6 !text-[10px]">
                <Link to="/kommun" className="hover:text-foreground">Kommuner</Link>
                {kommun && (
                  <>
                    <ChevronRight className="h-3 w-3" aria-hidden />
                    <Link to={kommunPath(kommun)} className="hover:text-foreground">{kommun}</Link>
                  </>
                )}
              </nav>

              <article>
                <section className="flex items-start justify-between gap-4 pb-6 pt-4">
                  <div className="min-w-0">
                    <p className="ca-eyebrow flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ background: config.color }} aria-hidden />
                      {incident.originalType || config.label}
                    </p>
                    <h1 className="mt-3 break-words font-['Archivo',Inter,sans-serif] text-3xl font-extrabold leading-tight tracking-[-0.01em] text-foreground sm:text-4xl">
                      {title}
                    </h1>
                    <p className="ca-meta mt-3 !text-[11px]">
                      <time dateTime={parseIncidentTime(incident.time)?.toISOString()}>{fullTime(incident.time)}</time> · {formatTimeAgo(incident.time)}
                    </p>
                  </div>
                  <SwedenLocator lat={incident.lat} lng={incident.lng} label={`${incident.area} på Sverigekartan`} className="h-32 w-auto shrink-0 sm:h-40" />
                </section>

                {illustration && (
                  <figure className="relative mb-5 overflow-hidden rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-[hsl(var(--ca-base-3))]">
                    <img src={illustration} alt="" loading="lazy" decoding="async" className="aspect-[16/9] w-full object-cover" style={{ objectPosition: illustrationFocus(illustration) }} />
                    <figcaption className="absolute bottom-2 right-3 rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white/90 backdrop-blur">Illustration</figcaption>
                  </figure>
                )}

                {incident.description ? (
                  // Without Pro the server sends the start of the description; the rest is with Pro
                  <div className="rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-card p-5">
                    <p className="whitespace-pre-line text-[15px] leading-relaxed text-[hsl(var(--ca-text-2))]">
                      {incident.description}
                    </p>
                    {!isPremium && !isSummary && incident.descriptionTruncated && (
                      <Link to="/prisplan" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
                        <Lock className="h-3.5 w-3.5" aria-hidden /> Läs mer med Pro
                      </Link>
                    )}
                  </div>
                ) : incident.descriptionLocked ? (
                  // Signed out: Polisen's text is there for anyone with an account, a free one too
                  <div className="flex items-start gap-3 rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-card p-5">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <div>
                      <p className="text-sm leading-relaxed text-[hsl(var(--ca-text-2))]">Polisens beskrivning av vad som hänt läser du med ett gratis konto.</p>
                      <Link to="/auth?mode=signup" className={`${primaryButton} mt-3`}>Skapa gratis konto</Link>
                      <Link to="/auth" className="ml-3 text-sm font-medium text-primary hover:underline">Logga in</Link>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-3 rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-card p-5">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <p className="text-sm leading-relaxed text-[hsl(var(--ca-text-2))]">
                      Polisens beskrivning av händelsen finns med Pro.{' '}
                      <Link to="/prisplan" className="font-medium text-primary hover:underline">Se vad Pro ger</Link>
                    </p>
                  </div>
                )}

                <div className="mt-5 flex flex-wrap gap-2">
                  <Link to={`/karta?incident=${encodeURIComponent(incident.id)}`} className={primaryButton}>
                    <MapIcon className="h-4 w-4" /> Visa på kartan
                  </Link>
                  {/* A notification when someone writes in the comments (Följ händelse) */}
                  <FollowButton incidentId={incident.id} className={secondaryButton} />
                  <ShareButton event={incident} className={secondaryButton} />
                  <ShareCardButton
                    make={() => drawEventCard({ id: incident.id, kind: title.split(',')[0].trim(), area: incident.area, when: cardTime(parseIncidentTime(incident.time)?.getTime() ?? Date.now()), active: incident.status === 'active', color: config.color })}
                    title={title}
                    text={`${title} – på CrimeAlert`}
                    url={eventUrl(incident.id)}
                    fileName="crimealert.png"
                    className={secondaryButton}
                  />
                  {policeUrl && (
                    <a href={policeUrl} target="_blank" rel="noopener noreferrer" className={secondaryButton}>
                      <ExternalLink className="h-4 w-4" /> {isTraffic ? 'Trafikverket.se' : isSummaryPart(incident.id) ? 'Polisens sammanfattning' : 'Polisen.se'}
                    </a>
                  )}
                </div>
              </article>

              {/* What people on the spot saw, and "Är du på plats?" (not for a night's summary) */}
              {!isSummary && !isTraffic && <OnTheSpot event={incident} />}

              {kommun && more.length > 0 && (
                <section className="mt-10" aria-labelledby="mer">
                  <h2 id="mer" className="font-['Archivo',Inter,sans-serif] text-lg font-extrabold text-foreground">Mer från {kommun}</h2>
                  <ul className="mt-2 divide-y divide-[hsl(var(--ca-line))] rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-card">
                    {more.map((other) => (
                      <li key={other.id}>
                        <Link to={eventPath(other.id)} className="flex items-center gap-3 px-4 py-3 transition hover:bg-[hsl(var(--ca-panel-2))]">
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: (incidentTypeConfig[other.type] ?? incidentTypeConfig.other).color }} aria-hidden />
                          <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">{cleanPoliceTitle(other.title)}</span>
                          <span className="ca-meta shrink-0 !text-[10px]">{formatTimeAgo(other.time)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <Link to={kommunPath(kommun)} className="mt-3 inline-flex text-sm font-medium text-primary hover:underline">
                    Allt från {kommun}
                  </Link>
                </section>
              )}

              <Discussion
                threadId={incident.id}
                title="Kommentarer"
                intro="Vet du mer, eller hörde du något? Skriv vad du såg. Inga namn på misstänkta."
                focus={wantsChat}
                follow
                more={kommun ? { to: `${kommunPath(kommun)}?chatt=1`, label: <>Prata om {kommun} i kommunens diskussion</> } : undefined}
              />
            </>
          )}
        </div>
      </main>
    </div>
  );
};

export default Handelse;
