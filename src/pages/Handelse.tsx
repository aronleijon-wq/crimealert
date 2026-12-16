import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { ChevronRight, ExternalLink, Lock, Map as MapIcon, MapPin, Users } from 'lucide-react';
import Discussion from '@/components/community/Discussion';
import OnTheSpot, { isOnTheSpotTime } from '@/components/community/OnTheSpot';
import EventPhotos from '@/components/community/EventPhotos';
import FollowButton from '@/components/community/FollowButton';
import KommunGlance from '@/components/community/KommunGlance';
import Header from '@/components/Header';
import ShareButton from '@/components/ShareButton';
import ShareCardButton from '@/components/ShareCardButton';
import SwedenLocator from '@/components/SwedenLocator';
import { SWEDISH_KOMMUNER } from '@/data/kommuner';
import { incidentTypeConfig, type Incident } from '@/data/mockIncidents';
import { useAuth } from '@/hooks/useAuth';
import { photosOf, useEventReports } from '@/hooks/useEventReports';
import { useNearMe } from '@/hooks/useNearMe';
import { useIsPremium } from '@/hooks/useIsPremium';
import { useProOffer } from '@/hooks/useProOffer';
import { fetchPoliceEvent, usePoliceEvents } from '@/hooks/usePoliceEvents';
import { useTrafikverketEvents } from '@/hooks/useTrafikverketEvents';
import { useSEO } from '@/hooks/useSEO';
import { cleanPoliceTitle } from '@/lib/feed';
import { parseIncidentTime } from '@/lib/incidentTime';
import { kommunPath, kommunStats } from '@/lib/kommunPages';
import { eventPath, eventUrl } from '@/lib/share';
import { distanceFrom } from '@/lib/nearMe';
import { reportFromEventUrl } from '@/lib/communityReports';
import { cardTime, drawEventCard } from '@/lib/shareCard';
import { formatTimeAgo } from '@/lib/timeAgo';
import { fetchCommunityReport } from '@/lib/reportEvents';
import { trackEventView } from '@/lib/monitoring';
import { illustrationFocus, illustrationFor } from '@/lib/eventIllustration';
import { isSummaryPart } from '../../supabase/functions/_shared/summaryEvents';
import { watchedKommunFor } from '../../supabase/functions/_shared/notifications';
import { teaserLine } from '@/lib/descriptionTeaser';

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
  // Citizen reports (ids "cr-…") open here too, like Polisen's events: from the map, the feed, and
  // a reply in their comments
  const isCitizen = id.startsWith('cr-');
  const { user, loading: authLoading } = useAuth();
  const { incidents: traffic, loading: trafficLoading } = useTrafikverketEvents();
  const { isPremium } = useIsPremium();
  const offer = useProOffer();
  const listed = useMemo(() => (isTraffic ? traffic : incidents).find((i) => i.id === id) ?? null, [isTraffic, traffic, incidents, id]);
  // Opened from a notification the event is new: fetched on its own at once, not after the whole list
  const [single, setSingle] = useState<{ id: string; incident: Incident | null } | null>(null);
  useEffect(() => {
    if (isTraffic || listed || !id) return;
    // A report is fetched only once the account is known: the database gives reports to signed-in users
    if (isCitizen && authLoading) return;
    let live = true;
    (isCitizen ? fetchCommunityReport(id) : fetchPoliceEvent(id)).catch(() => null).then((found) => { if (live) setSingle({ id, incident: found }); });
    return () => { live = false; };
  }, [id, isTraffic, isCitizen, listed, authLoading, user?.id]);
  const incident = listed ?? (single?.id === id ? single.incident : null);
  // Waiting, until the event is here or neither the list nor the single fetch has it
  const singlePending = !isTraffic && !listed && single?.id !== id;
  const loading = !incident && (isCitizen ? singlePending : (isTraffic ? trafficLoading : policeLoading) || singlePending);
  // Counts the opening once the event is found (lib/monitoring)
  const foundId = incident?.id;
  useEffect(() => { trackEventView(foundId); }, [foundId]);
  const kommun = incident ? watchedKommunFor(incident.area, SWEDISH_KOMMUNER) : null;
  const title = incident ? cleanPoliceTitle(incident.title) : '';
  // The kommun at a glance under the event (components/community/KommunGlance)
  const stats = useMemo(() => (kommun ? kommunStats(incidents, kommun) : null), [incidents, kommun]);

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
  // A report's own photo when it has one, else a picture of the kind of event
  const photo = isCitizen ? incident?.image_url ?? null : null;
  // Photos from people on the spot of a police event (their reports carry its id); they take the
  // illustration's place, since a real picture says more
  const forSpot = !!incident && !isSummary && !isTraffic && !isCitizen;
  const spotPhotos = photosOf(useEventReports(incident?.id ?? '', forSpot && Boolean(user)));
  const illustration = incident && !photo && spotPhotos.length === 0 ? illustrationFor(incident) : null;
  // "120 m från dig", when the browser already knows where the visitor is (lib/nearMe)
  const me = useNearMe();
  const away = incident ? distanceFrom(me, incident, isCitizen || !incident.approximate) : null;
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
                {isCitizen
                  ? (user ? 'Rapporten är borttagen, eller så väntar den fortfarande på granskning.' : 'Medborgarrapporter syns för alla med ett konto. Logga in för att se den.')
                  : isTraffic
                    ? 'Trafikstörningen är över, eller så har Trafikverket tagit bort den.'
                    : 'Den är äldre än en vecka, eller så hände den nyss: utan Pro syns Polisens händelser efter 15 minuter.'}
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2">
                {isCitizen && !user ? (
                  <Link to={`/auth?next=${encodeURIComponent(eventPath(id))}`} className={primaryButton}>Logga in</Link>
                ) : (
                  <Link to="/karta" className={primaryButton}><MapIcon className="h-4 w-4" /> Till kartan</Link>
                )}
                {!isTraffic && !isCitizen && <Link to="/prisplan" className={secondaryButton}>Om Pro</Link>}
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
                      <span className="h-2 w-2 rounded-full" style={{ background: isCitizen ? '#a855f7' : config.color }} aria-hidden />
                      {isCitizen ? (incident.originalType && incident.originalType !== 'Medborgarrapport' ? `Medborgarrapport · ${incident.originalType}` : 'Medborgarrapport') : incident.originalType || config.label}
                    </p>
                    <h1 className="mt-3 break-words font-['Archivo',Inter,sans-serif] text-3xl font-extrabold leading-tight tracking-[-0.01em] text-foreground sm:text-4xl">
                      {title}
                    </h1>
                    <p className="ca-meta mt-3 !text-[11px]">
                      <time dateTime={parseIncidentTime(incident.time)?.toISOString()}>{fullTime(incident.time)}</time> · {formatTimeAgo(incident.time)}
                    </p>
                    {away && (
                      <p className="mt-1.5 flex items-center gap-1 text-[13px] font-medium text-foreground">
                        <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden />{away} från dig
                      </p>
                    )}
                  </div>
                  <SwedenLocator lat={incident.lat} lng={incident.lng} label={`${incident.area} på Sverigekartan`} className="h-32 w-auto shrink-0 sm:h-40" />
                </section>

                {isCitizen && (
                  <p className="mb-5 flex items-start gap-2.5 rounded-xl border border-[hsl(270_70%_60%/0.35)] bg-[hsl(270_70%_60%/0.08)] px-4 py-3 text-[13px] leading-relaxed text-[hsl(var(--ca-text-2))]">
                    <Users className="mt-0.5 h-4 w-4 shrink-0 text-[#c084fc]" aria-hidden />
                    <span>
                      Rapporterad av en användare på plats, inte bekräftad av Polisen.
                      {incident.eventId && <> Hör ihop med <Link to={eventPath(incident.eventId)} className="font-semibold text-primary hover:underline">Polisens händelse</Link>.</>}
                    </span>
                  </p>
                )}

                {photo && (
                  <figure className="relative mb-5 overflow-hidden rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-[hsl(var(--ca-base-3))]">
                    <img src={photo} alt="Bild från rapporten" loading="lazy" decoding="async" className="max-h-[520px] w-full object-cover" />
                    <figcaption className="absolute bottom-2 right-3 rounded bg-black/55 px-1.5 py-0.5 text-[10px] text-white/90 backdrop-blur">Foto från rapporten</figcaption>
                  </figure>
                )}

                {forSpot && <EventPhotos photos={spotPhotos} addTo={isOnTheSpotTime(incident.time) ? reportFromEventUrl(incident) : null} />}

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
                      <>
                        {teaserLine(incident.descriptionHidden) && (
                          <p className="mt-3 text-[15px] font-medium leading-snug text-foreground">{teaserLine(incident.descriptionHidden)}</p>
                        )}
                        <Link to="/prisplan" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
                          <Lock className="h-3.5 w-3.5" aria-hidden /> {offer.trial ? `Läs resten: ${offer.cta.charAt(0).toLowerCase()}${offer.cta.slice(1)}` : 'Läs mer med Pro'}
                        </Link>
                        {offer.trial && <p className="mt-1 text-xs text-muted-foreground">{offer.note}</p>}
                      </>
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
                ) : isCitizen ? null : (
                  <div className="flex items-start gap-3 rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-card p-5">
                    <Lock className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                    <p className="text-sm leading-relaxed text-[hsl(var(--ca-text-2))]">
                      Polisens beskrivning av händelsen finns med Pro.{' '}
                      <Link to="/prisplan" className="font-medium text-primary hover:underline">{offer.trial ? offer.cta : 'Se vad Pro ger'}</Link>
                      {offer.trial && <span className="mt-1 block text-xs text-muted-foreground">{offer.note}</span>}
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
                  {/* Polisen's page holds the whole text, which without Pro is only its start */}
                  {policeUrl && (isPremium || isTraffic || isSummary || !incident.descriptionTruncated) && (
                    <a href={policeUrl} target="_blank" rel="noopener noreferrer" className={secondaryButton}>
                      <ExternalLink className="h-4 w-4" /> {isTraffic ? 'Trafikverket.se' : isSummaryPart(incident.id) ? 'Polisens sammanfattning' : 'Polisen.se'}
                    </a>
                  )}
                </div>
              </article>

              {/* What people on the spot saw, and "Är du på plats?" (not for a night's summary) */}
              {!isSummary && !isTraffic && !isCitizen && <OnTheSpot event={incident} />}

              <Discussion
                threadId={incident.id}
                title="Kommentarer"
                intro={isCitizen ? 'Såg du också något? Skriv vad du vet. Inga namn på misstänkta.' : 'Vet du mer, eller hörde du något? Skriv vad du såg. Inga namn på misstänkta.'}
                focus={wantsChat}
                follow
                more={kommun ? { to: `${kommunPath(kommun)}?chatt=1`, label: <>Prata om {kommun} i kommunens diskussion</> } : undefined}
              />

              {/* The kommun at a glance, after the comments */}
              {kommun && stats && <KommunGlance kommun={kommun} stats={stats} />}
            </>
          )}
        </div>
      </main>
    </div>
  );
};

export default Handelse;
