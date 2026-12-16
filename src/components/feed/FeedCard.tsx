import { memo, useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpRight, Camera, ChevronRight, Construction, Eye, Lock, MapPin, Megaphone, MessageCircle, Newspaper, Shield, type LucideIcon } from 'lucide-react';
import { incidentTypeConfig } from '@/data/mockIncidents';
import { useAuth } from '@/hooks/useAuth';
import { useProOffer } from '@/hooks/useProOffer';
import type { Engagement } from '@/hooks/useEngagementCounts';
import ShareButton from '@/components/ShareButton';
import { REACTION_TYPES } from '@/hooks/useIncidentReactions';
import type { FeedItem } from '@/lib/feed';
import { sourceName } from '@/lib/externalEvents';
import { trackEventView } from '@/lib/monitoring';
import { eventPath } from '@/lib/share';
import { distanceFrom } from '@/lib/nearMe';
import { useNearMe } from '@/hooks/useNearMe';
import { formatTimeAgo } from '@/lib/timeAgo';
import { incidentTypeIcon } from '@/lib/typeIcons';
import CommentThread from './CommentThread';
import MediaBanner from './MediaBanner';

const KINDS: Record<FeedItem['kind'], { label: string; icon: LucideIcon; accent: string }> = {
  police: { label: 'Polisen', icon: Shield, accent: incidentTypeConfig.police.color },
  community: { label: 'Medborgarrapport', icon: Eye, accent: '#f97316' },
  traffic: { label: 'Trafik', icon: Construction, accent: 'hsl(42, 92%, 50%)' },
  vma: { label: 'VMA', icon: Megaphone, accent: 'hsl(0, 78%, 52%)' },
  crisis: { label: 'Kris', icon: Megaphone, accent: incidentTypeConfig.crisis.color },
  news: { label: 'Nyhet', icon: Newspaper, accent: 'hsl(205, 30%, 45%)' },
};

const SOURCE_BADGES: Record<string, string> = {
  Polisen: 'POL',
  Trafikverket: 'TRV',
  'Sveriges Radio (VMA)': 'SR',
  'Krisinformation.se': 'KRIS',
  'SVT Nyheter': 'SVT',
  'Svenska Dagbladet': 'SvD',
  Aftonbladet: 'AB',
  Expressen: 'EXP',
  Medborgarrapport: 'MED',
};

const sourceBadge = (source: string) =>
  SOURCE_BADGES[source] ?? source.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

interface FeedCardProps {
  item: FeedItem;
  engagement?: Engagement;
  onToggleReaction: (id: string, type: string) => void;
  onCommentCount: (id: string, count: number) => void;
  /** Photos people on the spot added to this police event (hooks/useEventReports) */
  photoCount?: number;
}

const FeedCard = ({ item, engagement, onToggleReaction, onCommentCount, photoCount = 0 }: FeedCardProps) => {
  const offer = useProOffer();
  const { user } = useAuth();
  const [expanded, setExpanded] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [showLoginNudge, setShowLoginNudge] = useState(false);
  // Reading on or opening the comments counts as opening the event (lib/monitoring); news are other sites' articles
  const countOpen = () => { if (item.kind !== 'news') trackEventView(item.id); };
  const handleCommentCount = useCallback((count: number) => onCommentCount(item.id, count), [item.id, onCommentCount]);

  const kind = item.kind === 'police' && item.incidentType
    ? {
      label: incidentTypeConfig[item.incidentType].label,
      icon: incidentTypeIcon(item.incidentType),
      accent: incidentTypeConfig[item.incidentType].color,
    }
    : KINDS[item.kind];
  const isLongBody = item.body.length > 260;
  const isNews = item.kind === 'news';
  // Polisen's events and citizen reports open on their own page (pages/Handelse), as in the app
  const page = item.kind === 'police' || item.kind === 'community' ? eventPath(item.id) : null;
  // "1,2 km från dig" when the browser already knows where the visitor is (lib/nearMe)
  const me = useNearMe();
  const away = item.kind === 'news' ? null : distanceFrom(me, item, item.precise === true);
  // Police events no longer link out to polisen.se; news items keep their article link.
  const showSourceLink = isNews && !!item.url;
  const totalReactions = engagement?.reactions.reduce((sum, r) => sum + r.count, 0) ?? 0;

  return (
    <article
      aria-labelledby={`feed-title-${item.id}`}
      className={`group overflow-hidden rounded-2xl border bg-card max-sm:rounded-none max-sm:border-x-0 max-sm:shadow-none shadow-[0_1px_0_hsl(var(--ca-line)),0_20px_40px_-24px_rgba(0,0,0,0.6)] transition-colors duration-300 ${
        item.pinned ? 'border-[hsl(var(--ca-red)/0.6)] ring-1 ring-[hsl(var(--ca-red)/0.35)]' : 'border-[hsl(var(--ca-line-strong))] hover:border-[hsl(var(--ca-steel)/0.35)]'
      }`}
    >
      <MediaBanner item={item} accent={kind.accent} icon={kind.icon} label={kind.label} />

      <div className="relative px-4 pb-4 pt-3 sm:px-5">
        {item.pinned && (
          <p className="ca-eyebrow mb-2">Viktigt meddelande till allmänheten</p>
        )}

        <div className="flex items-center gap-2">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[hsl(var(--ca-line-strong))] bg-[hsl(var(--ca-panel-3))] ca-mono text-[8.5px] font-semibold tracking-tight text-[hsl(var(--ca-text-2))]"
            aria-hidden
          >
            {sourceBadge(item.source)}
          </span>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-xs font-semibold text-foreground">{item.source}</p>
            <p className="ca-meta !text-[9px]">
              <time dateTime={item.time}>{formatTimeAgo(item.time)}</time>
              {away && <> · {away} från dig</>}
            </p>
          </div>
          {item.active && !isNews && (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[hsl(var(--ca-red)/0.35)] bg-[hsl(var(--ca-red)/0.1)] px-2 py-0.5 ca-mono text-[9px] uppercase tracking-[0.14em] text-[hsl(var(--ca-red))]">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[hsl(var(--ca-red))]" />
              Pågående
            </span>
          )}
        </div>

        <h2
          id={`feed-title-${item.id}`}
          className="mt-3 font-['Archivo',Inter,sans-serif] text-[19px] font-extrabold leading-snug tracking-[-0.01em] text-foreground sm:text-lg"
        >
          {isNews && item.url ? (
            <a href={item.url} target="_blank" rel="noopener noreferrer" className="hover:underline decoration-[hsl(var(--ca-red))] underline-offset-4">
              {item.title}
            </a>
          ) : page ? (
            <Link to={page} className="hover:underline decoration-[hsl(var(--ca-red))] underline-offset-4">{item.title}</Link>
          ) : item.title}
        </h2>

        {(item.image || item.lat === null) && (
          <p className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground">
            <MapPin className="h-3 w-3 shrink-0" />
            <span className="truncate">{item.area}</span>
          </p>
        )}

        {item.body && (
          <p className={`mt-2.5 whitespace-pre-line text-[15px] leading-relaxed text-[hsl(var(--ca-text-2))] sm:text-[13px] ${isLongBody && !expanded ? 'line-clamp-4' : ''}`}>
            {item.body}
          </p>
        )}
        {isLongBody && (
          <button type="button" onClick={() => { if (!expanded) countOpen(); setExpanded((v) => !v); }} className="mt-1 text-xs font-medium text-primary hover:underline">
            {expanded ? 'Visa mindre' : 'Läs mer'}
          </button>
        )}
        {item.bodyNeedsAccount && (
          <Link to="/auth?mode=signup" className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
            <Lock className="h-3 w-3" aria-hidden />
            Skapa ett gratis konto för att läsa vad som hänt
          </Link>
        )}
        {item.bodyLocked && (item.bodyIsPreview ? (
          <>
            {item.bodyTeaser && <p className="mt-1.5 text-xs leading-snug text-[hsl(var(--ca-text-2))]">{item.bodyTeaser}</p>}
            <Link to="/prisplan" className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline">
              <Lock className="h-3 w-3" aria-hidden />
              {offer.trial ? `Läs mer: ${offer.cta.charAt(0).toLowerCase()}${offer.cta.slice(1)}` : 'Läs mer med Pro'}
            </Link>
          </>
        ) : (
          <Link
            to="/prisplan"
            className="mt-3 flex items-center gap-2 rounded-lg border border-dashed border-[hsl(var(--ca-line-strong))] px-3 py-2 text-xs text-muted-foreground transition hover:border-primary/50 hover:text-foreground"
          >
            <Lock className="h-3.5 w-3.5 text-primary" />
            {offer.trial
              ? <>Hela beskrivningen ingår i Pro. <span className="font-semibold text-primary">{offer.cta}</span>, avsluta när du vill.</>
              : <>Hela beskrivningen ingår i <span className="font-semibold text-primary">Pro</span></>}
          </Link>
        ))}

        {item.alsoReported.length > 0 && (
          <p className="mt-3 flex items-start gap-1.5 text-xs text-muted-foreground">
            <Construction className="mt-px h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>Även rapporterat av Trafikverket: {item.alsoReported.map((t) => t.title).join(', ')}</span>
          </p>
        )}

        {(showSourceLink || item.mapLink || page) && (
          <div className="mt-3 flex flex-wrap gap-2">
            {page && (
              <Link
                to={page}
                className="inline-flex items-center gap-1 rounded-full border border-[hsl(var(--ca-red)/0.4)] bg-[hsl(var(--ca-red)/0.08)] px-3 py-1 text-xs font-semibold text-foreground transition hover:border-primary hover:bg-primary/15"
              >
                {item.kind === 'community' ? 'Öppna rapporten' : 'Öppna händelsen'} <ChevronRight className="h-3 w-3" />
              </Link>
            )}
            {page && photoCount > 0 && (
              <Link
                to={page}
                className="inline-flex items-center gap-1.5 rounded-full border border-[hsl(var(--ca-line-strong))] px-3 py-1 text-xs font-medium text-foreground transition hover:border-primary/50"
              >
                <Camera className="h-3 w-3" aria-hidden />{photoCount === 1 ? '1 foto' : `${photoCount} foton`} från platsen
              </Link>
            )}
            {showSourceLink && (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full border border-[hsl(var(--ca-line-strong))] px-3 py-1 text-xs text-foreground transition hover:border-primary/50 hover:bg-primary/10"
              >
                {isNews ? 'Läs artikeln' : 'Läs mer'} på {hostOf(item.url)} <ArrowUpRight className="h-3 w-3" />
              </a>
            )}
            {item.mapLink && (
              <Link
                to={item.mapLink}
                className="inline-flex items-center gap-1 rounded-full border border-[hsl(var(--ca-line-strong))] px-3 py-1 text-xs text-muted-foreground transition hover:border-primary/50 hover:text-foreground"
              >
                <MapPin className="h-3 w-3" /> Visa på kartan
              </Link>
            )}
          </div>
        )}

        {item.related.length > 0 && (
          <div className="mt-4 rounded-xl border border-[hsl(var(--ca-line))] bg-[hsl(var(--ca-panel-2))] p-3 max-sm:border-0 max-sm:bg-transparent max-sm:p-0">
            <p className="ca-meta mb-2 flex items-center gap-1.5 !text-[9px]">
              <Newspaper className="h-3 w-3" /> Relaterade nyheter
            </p>
            <ul className="space-y-2">
              {item.related.map((news) => (
                <li key={news.id} className="border-l-2 pl-2.5" style={{ borderColor: kind.accent }}>
                  <a href={news.url ?? undefined} target="_blank" rel="noopener noreferrer" className="text-[14px] font-medium leading-snug text-foreground hover:underline sm:text-[13px]">
                    {news.title}
                  </a>
                  <p className="ca-meta mt-0.5 !text-[9px]">{sourceName(news.source)} · {formatTimeAgo(news.published_at)}</p>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 flex items-center gap-1 border-t border-[hsl(var(--ca-line))] pt-3">
          {REACTION_TYPES.map((r) => {
            const data = engagement?.reactions.find((x) => x.type === r.type);
            return (
              <button
                key={r.type}
                type="button"
                onClick={() => (user ? onToggleReaction(item.id, r.type) : setShowLoginNudge(true))}
                aria-pressed={!!data?.userReacted}
                aria-label={`Reagera med ${r.emoji}`}
                className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs transition active:scale-95 ${
                  data?.userReacted ? 'bg-primary/15 text-primary ring-1 ring-primary/40' : 'text-muted-foreground hover:bg-[hsl(var(--ca-panel-3))]'
                }`}
              >
                <span aria-hidden className="text-sm">{r.emoji}</span>
                {user && !!data?.count && <span className="tabular-nums">{data.count}</span>}
              </button>
            );
          })}
          {user && totalReactions > 0 && (
            <span className="ca-meta ml-1 hidden !text-[9px] sm:inline">{totalReactions} reaktioner</span>
          )}
          <button
            type="button"
            onClick={() => { if (!commentsOpen) countOpen(); setCommentsOpen((v) => !v); }}
            aria-expanded={commentsOpen}
            aria-label={engagement?.commentCount ? `${engagement.commentCount} kommentarer` : 'Kommentera'}
            className={`ml-auto inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs transition ${
              commentsOpen ? 'bg-primary/15 text-primary ring-1 ring-primary/40' : 'text-muted-foreground hover:bg-[hsl(var(--ca-panel-3))]'
            }`}
          >
            <MessageCircle className="h-4 w-4" />
            {user && engagement?.commentCount ? <span className="tabular-nums">{engagement.commentCount}</span> : 'Kommentera'}
          </button>
          {item.kind === 'police' && (
            <ShareButton
              event={item}
              compact
              className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs text-muted-foreground transition hover:bg-[hsl(var(--ca-panel-3))]"
            />
          )}
        </div>

        {showLoginNudge && !user && (
          <p className="mt-2 text-center text-xs text-muted-foreground">
            <Link to="/auth" className="text-primary underline">Logga in</Link> för att reagera och kommentera
          </p>
        )}

        {/* Comments are only readable with an account */}
        {commentsOpen && (user ? (
          <CommentThread itemId={item.id} onCountChange={handleCommentCount} />
        ) : (
          <p className="mt-3 border-t border-[hsl(var(--ca-line))] pt-3 text-center text-xs text-muted-foreground">
            <Link to="/auth" className="text-primary underline">Logga in</Link> för att läsa och skriva kommentarer
          </p>
        ))}
      </div>
    </article>
  );
};

export default memo(FeedCard);
