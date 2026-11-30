import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Bell, BellRing, Heart, MessageCircle } from 'lucide-react';
import { useIncidentReactions, REACTION_TYPES } from '@/hooks/useIncidentReactions';
import { knownComments, useIncidentComments } from '@/hooks/useIncidentComments';
import { useAuth } from '@/hooks/useAuth';
import { useEventFollow } from '@/hooks/useEventFollow';
import { supabase } from '@/integrations/supabase/client';
import { useDisplayNames } from '@/lib/displayNames';
import { personColor } from '@/native/chatRoom';
import ShareButton from '@/components/ShareButton';
import ModerationMenu from '@/components/ModerationMenu';
import { blockReportAuthor, communityReportId, reportContent } from '@/lib/moderation';
import './popupEngagement.css';

interface Props {
  incidentId: string;
  /** Police events can be shared: they have a page of their own */
  share?: { title: string; area?: string };
  /** A recent police event: where "Är du på plats?" reports from (lib/communityReports) */
  onTheSpot?: string;
}

const timeAgo = (dateStr: string): string => {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const mins = Math.floor((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return 'nu';
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
};

/** Counts of comments seen during this visit, so the bubble shows its number at once */
const counts = new Map<string, number>();

/**
 * Reactions and comments in the map's event popup: emoji chips, then the comments the way the
 * feed shows them (the name and the words together, a heart to the right) with a round field and
 * the send arrow in it. Names and comments are kept for the visit, so nothing pops in on reopening.
 */
const PopupEngagement = ({ incidentId, share, onTheSpot }: Props) => {
  const { user } = useAuth();
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [text, setText] = useState('');
  const [showAuthNudge, setShowAuthNudge] = useState(false);
  const [commentCount, setCommentCount] = useState<number | null>(
    () => knownComments(incidentId, user?.id)?.length ?? counts.get(incidentId) ?? null,
  );
  const { reactions, toggleReaction } = useIncidentReactions(incidentId);
  const { comments, loading, addComment, toggleLike, deleteComment, reportComment, blockAuthor } = useIncidentComments(incidentId, commentsOpen);
  const names = useDisplayNames(comments.map((c) => c.user_id));
  const follow = useEventFollow(incidentId);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  // A citizen report can itself be reported, by anyone but its author
  const reportId = communityReportId(incidentId);
  const [ownReport, setOwnReport] = useState(true);
  useEffect(() => {
    if (!reportId || !user) return;
    supabase.from('community_reports').select('id').eq('id', reportId).eq('user_id', user.id).maybeSingle()
      .then(({ data }) => setOwnReport(!!data));
  }, [reportId, user]);

  // The number of comments, before they are opened
  useEffect(() => {
    if (!incidentId) return;
    let live = true;
    supabase
      .from('incident_comments')
      .select('id', { count: 'exact', head: true })
      .eq('incident_id', incidentId)
      .then(({ count }) => {
        counts.set(incidentId, count ?? 0);
        if (live) setCommentCount((now) => (commentsOpen && now !== null ? now : count ?? 0));
      });
    return () => { live = false; };
    // commentsOpen: once open, the comments themselves count
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incidentId]);

  useEffect(() => {
    if (commentsOpen && !loading) {
      setCommentCount(comments.length);
      counts.set(incidentId, comments.length);
    }
  }, [comments.length, commentsOpen, loading, incidentId]);

  // The newest comment in view when the thread opens or one is added
  useEffect(() => {
    const el = list.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [comments.length, commentsOpen]);

  const handleSubmit = async () => {
    if (!text.trim() || sending) return;
    setSending(true);
    const error = await addComment(text);
    setSending(false);
    setCommentError(error);
    if (!error) setText('');
  };

  const signedOutTap = () => setShowAuthNudge(true);

  return (
    <div className="ca-pe" onClick={(e) => e.stopPropagation()}>
      <div className="ca-pe-row">
        {REACTION_TYPES.map((r, i) => {
          const data = reactions[i];
          return (
            <button
              key={r.type}
              type="button"
              className="ca-pe-chip"
              aria-pressed={!!data?.userReacted}
              aria-label={`${r.emoji} ${data?.count || 0}`}
              onClick={() => { if (!user) { signedOutTap(); return; } toggleReaction(r.type); }}
            >
              <span className="ca-pe-emoji" aria-hidden>{r.emoji}</span>
              <span>{data?.count || 0}</span>
            </button>
          );
        })}

        <button
          type="button"
          className="ca-pe-chip ca-pe-push"
          aria-pressed={commentsOpen}
          aria-expanded={commentsOpen}
          aria-label={commentsOpen ? 'Dölj kommentarerna' : 'Visa kommentarerna'}
          onClick={() => {
            setCommentsOpen((open) => !open);
            if (!commentsOpen) requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
          }}
        >
          <MessageCircle size={13} aria-hidden />
          <span>{commentCount ?? 0}</span>
        </button>

        {/* Följ händelse: a notification when someone writes here */}
        <button
          type="button"
          className="ca-pe-chip"
          aria-pressed={follow.following}
          aria-label={follow.following ? 'Sluta följa händelsen' : 'Följ händelsen'}
          title="Få en notis när någon skriver"
          disabled={!!user && (!follow.ready || follow.busy)}
          onClick={() => { if (!user) { signedOutTap(); return; } follow.toggle(); }}
        >
          {follow.following ? <BellRing size={13} aria-hidden /> : <Bell size={13} aria-hidden />}
          <span>{follow.following ? 'Följer' : 'Följ'}</span>
        </button>

        {share && (
          <ShareButton
            event={{ id: incidentId, title: share.title }}
            className="ca-pe-chip [&_svg]:h-3 [&_svg]:w-3"
          />
        )}

        {reportId && user && !ownReport && (
          <ModerationMenu
            tone="popup"
            what="rapporten"
            author="skribenten"
            onReport={async (reason) => {
              await reportContent(user.id, 'community_report', reportId, reason);
              setNotice('Tack. Vi granskar rapporten inom 24 timmar, och du ser den inte längre.');
            }}
            onBlock={async () => {
              await blockReportAuthor(reportId);
              setNotice('Skribenten är blockerad. Du ser inte längre det hen rapporterar.');
            }}
          />
        )}
      </div>

      {notice && <div className="ca-pe-note">{notice}</div>}

      {onTheSpot && <a className="ca-pe-link" href={onTheSpot}>Är du på plats? Berätta vad du ser ›</a>}

      {showAuthNudge && !user && (
        <div className="ca-pe-note"><a href="/auth">Logga in</a> för att reagera och kommentera</div>
      )}

      {commentsOpen && (
        <div className="ca-pe-thread">
          <div ref={list} className="ca-pe-list" aria-live="polite">
            {loading && !comments.length ? (
              [70, 45].map((w) => (
                <div key={w} className="ca-pe-skel" aria-hidden>
                  <span style={{ width: 26, height: 26 }} />
                  <span style={{ width: `${w}%`, height: 9 }} />
                </div>
              ))
            ) : !comments.length ? (
              <div className="ca-pe-empty">Inga kommentarer än. Skriv den första.</div>
            ) : (
              comments.map((c) => {
                const name = names[c.user_id];
                const shown = name || 'Anonym';
                const mine = user?.id === c.user_id;
                return (
                  <div key={c.id} className="ca-pe-c">
                    <span className="ca-pe-avatar" style={{ background: personColor(c.user_id) }} aria-hidden>
                      {name === undefined ? '' : shown.charAt(0).toUpperCase()}
                    </span>
                    <div className="ca-pe-body">
                      <p className="ca-pe-text">
                        {name === undefined
                          ? <span className="ca-pe-name-wait" aria-hidden />
                          : <span className="ca-pe-name">{shown}</span>}
                        {c.text}
                      </p>
                      <div className="ca-pe-meta">
                        <span>{timeAgo(c.created_at)}</span>
                        {c.likes_count > 0 && <span>{c.likes_count === 1 ? '1 gillar' : `${c.likes_count} gillar`}</span>}
                        {mine && (
                          <button type="button" onClick={() => deleteComment(c.id)} aria-label="Ta bort kommentaren">Radera</button>
                        )}
                        {user && !mine && (
                          <ModerationMenu
                            tone="popup"
                            what="kommentaren"
                            author={name || 'personen'}
                            onReport={async (reason) => {
                              await reportComment(c.id, reason);
                              setNotice('Tack. Vi granskar kommentaren inom 24 timmar.');
                            }}
                            onBlock={async () => {
                              await blockAuthor(c.user_id);
                              setNotice('Blockerad. Du ser inte längre personens kommentarer.');
                            }}
                          />
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="ca-pe-heart"
                      aria-pressed={c.user_has_liked}
                      aria-label={c.user_has_liked ? 'Ta bort gilla' : 'Gilla kommentaren'}
                      onClick={() => { if (!user) { signedOutTap(); return; } toggleLike(c.id, c.user_has_liked); }}
                    >
                      <Heart size={14} fill={c.user_has_liked ? 'currentColor' : 'none'} aria-hidden />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {user ? (
            <form className="ca-pe-form" onSubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
              <input
                ref={input}
                type="text"
                value={text}
                onChange={(e) => { setText(e.target.value); setCommentError(null); }}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="Skriv en kommentar…"
                aria-label="Kommentar"
                maxLength={500}
                enterKeyHint="send"
              />
              <button type="submit" className="ca-pe-send" disabled={!text.trim() || sending} aria-label="Skicka">
                <ArrowUp size={15} strokeWidth={2.8} aria-hidden />
              </button>
            </form>
          ) : (
            <div className="ca-pe-signin"><a href="/auth">Logga in</a> för att kommentera</div>
          )}
          {commentError && <div role="alert" className="ca-pe-error">{commentError}</div>}
        </div>
      )}
    </div>
  );
};

export default PopupEngagement;
