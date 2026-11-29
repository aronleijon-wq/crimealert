import { useState, useEffect } from 'react';
import { Heart, Lock, MessageCircle, Trash2 } from 'lucide-react';
import { useIncidentReactions, REACTION_TYPES } from '@/hooks/useIncidentReactions';
import { useIncidentComments } from '@/hooks/useIncidentComments';
import { useAuth } from '@/hooks/useAuth';
import { useIsPremium } from '@/hooks/useIsPremium';
import { supabase } from '@/integrations/supabase/client';
import { fetchDisplayNames } from '@/lib/displayNames';
import ShareButton from '@/components/ShareButton';
import ModerationMenu from '@/components/ModerationMenu';
import { blockReportAuthor, communityReportId, reportContent } from '@/lib/moderation';

interface Props {
  incidentId: string;
  /** Police events can be shared: they have a page of their own */
  share?: { title: string; area?: string };
  /** A recent police event: where "Är du på plats?" reports from (lib/communityReports) */
  onTheSpot?: string;
}

const AUTH_NUDGE_STYLE: React.CSSProperties = {
  fontSize: 10, color: '#f97316', background: '#fff7ed', border: '1px solid #fed7aa',
  borderRadius: 6, padding: '4px 8px', marginTop: 4, textAlign: 'center' as const,
};

const formatTimeAgo = (dateStr: string): string => {
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  const diff = Date.now() - d.getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'Just nu';
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
};

const PopupEngagement = ({ incidentId, share, onTheSpot }: Props) => {
  const { user } = useAuth();
  const { isPremium } = useIsPremium();
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [text, setText] = useState('');
  const [showAuthNudge, setShowAuthNudge] = useState(false);
  const [commentCount, setCommentCount] = useState<number | null>(null);
  const { reactions, toggleReaction } = useIncidentReactions(incidentId);
  const { comments, loading, addComment, toggleLike, deleteComment, reportComment, blockAuthor } = useIncidentComments(incidentId, commentsOpen);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // A citizen report can itself be reported, by anyone but its author
  const reportId = communityReportId(incidentId);
  const [ownReport, setOwnReport] = useState(true);
  useEffect(() => {
    if (!reportId || !user) return;
    supabase.from('community_reports').select('id').eq('id', reportId).eq('user_id', user.id).maybeSingle()
      .then(({ data }) => setOwnReport(!!data));
  }, [reportId, user]);

  // Eagerly fetch comment count
  useEffect(() => {
    if (!incidentId) return;
    supabase
      .from('incident_comments')
      .select('id', { count: 'exact', head: true })
      .eq('incident_id', incidentId)
      .then(({ count }) => {
        setCommentCount(count ?? 0);
      });
  }, [incidentId]);

  // Keep count in sync when comments are loaded or added/deleted
  useEffect(() => {
    if (commentsOpen) setCommentCount(comments.length);
  }, [comments.length, commentsOpen]);

  const [displayNames, setDisplayNames] = useState<Record<string, string>>({});

  const visibleComments = comments;
  const hiddenCount = 0;

  // Fetch display names for comment authors
  useEffect(() => {
    if (comments.length === 0) return;
    const userIds = [...new Set(comments.map(c => c.user_id))].filter(id => !displayNames[id]);
    if (userIds.length === 0) return;
    fetchDisplayNames(userIds).then(({ data }) => {
      if (!data) return;
      setDisplayNames(prev => {
        const next = { ...prev };
        data.forEach(p => { if (p.display_name) next[p.id] = p.display_name; });
        return next;
      });
    });
  }, [comments]);

  const handleSubmit = async () => {
    if (!text.trim()) return;
    const error = await addComment(text);
    setCommentError(error);
    if (!error) setText('');
  };

  return (
    <div style={{ borderTop: '1px solid #e5e7eb', marginTop: 8, paddingTop: 8 }}>
      {/* Reactions + comment toggle row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
        {REACTION_TYPES.map((r, i) => {
          const data = reactions[i];
          const active = data?.userReacted;
          return (
            <button
              key={r.type}
              onClick={(e) => {
                e.stopPropagation();
                if (!user) { setShowAuthNudge(true); return; }
                toggleReaction(r.type);
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 3,
                padding: '3px 8px',
                borderRadius: 12,
                border: active ? '1px solid rgba(59,130,246,0.4)' : '1px solid #e5e7eb',
                background: active ? 'rgba(59,130,246,0.08)' : '#f8f8f8',
                cursor: 'pointer',
                fontSize: 11,
                fontWeight: 500,
                color: active ? '#3b82f6' : '#888',
                lineHeight: 1,
                transition: 'all 0.15s',
              }}
            >
              <span style={{ fontSize: 13 }}>{r.emoji}</span>
              <span>{data?.count || 0}</span>
            </button>
          );
        })}

        {/* Comment toggle */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            setCommentsOpen(!commentsOpen);
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
            padding: '3px 8px',
            borderRadius: 12,
            border: commentsOpen ? '1px solid rgba(59,130,246,0.4)' : '1px solid #e5e7eb',
            background: commentsOpen ? 'rgba(59,130,246,0.08)' : '#f8f8f8',
            cursor: 'pointer',
            fontSize: 11,
            fontWeight: 500,
            color: commentsOpen ? '#3b82f6' : '#888',
            lineHeight: 1,
            marginLeft: 'auto',
            transition: 'all 0.15s',
          }}
        >
          <MessageCircle size={13} aria-hidden />
          <span>{commentCount ?? 0}</span>
        </button>

        {share && (
          <ShareButton
            event={{ id: incidentId, title: share.title }}
            className="inline-flex items-center gap-1 rounded-xl border border-[#e5e7eb] bg-[#f8f8f8] px-2 py-[3px] text-[11px] font-medium leading-none text-[#888] [&_svg]:h-3 [&_svg]:w-3"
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

      {notice && (
        <div style={{ fontSize: 10, color: '#555', marginTop: 6 }}>{notice}</div>
      )}

      {onTheSpot && (
        <a
          href={onTheSpot}
          onClick={(e) => e.stopPropagation()}
          style={{ display: 'block', marginTop: 6, fontSize: 11, fontWeight: 600, color: '#ea580c', textDecoration: 'none' }}
        >
          Är du på plats? Berätta vad du ser ›
        </a>
      )}

      {/* Auth nudge */}
      {showAuthNudge && !user && (
        <div style={AUTH_NUDGE_STYLE}>
          <a href="/auth" onClick={(e) => e.stopPropagation()} style={{ color: '#ea580c', fontWeight: 600, textDecoration: 'underline' }}>
            Logga in
          </a>{' '}
          för att reagera och kommentera
        </div>
      )}

      {/* Expandable comments section */}
      {commentsOpen && (
        <div style={{ marginTop: 8 }}>
          <div style={{ maxHeight: 180, overflowY: 'auto', paddingRight: 4 }}>
            {loading ? (
              <div style={{ textAlign: 'center', padding: '12px 0', fontSize: 11, color: '#aaa' }}>
                Laddar kommentarer...
              </div>
            ) : visibleComments.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '12px 0', fontSize: 11, color: '#aaa' }}>
                Inga kommentarer ännu
              </div>
            ) : (
              visibleComments.map((c) => (
                <div key={c.id} style={{ display: 'flex', gap: 6, marginBottom: 8 }}>
                  <div style={{
                    width: 22, height: 22, borderRadius: '50%', background: '#e5e7eb',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: 10, fontWeight: 700, color: '#888', flexShrink: 0, marginTop: 1,
                  }}>
                    {(displayNames[c.user_id] || 'A').charAt(0).toUpperCase()}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontSize: 10, fontWeight: 600, color: '#333' }}>{displayNames[c.user_id] || 'Anonym'}</span>
                      <span style={{ fontSize: 9, color: '#aaa' }}>{formatTimeAgo(c.created_at)}</span>
                    </div>
                    <p style={{ fontSize: 10, color: '#555', margin: '2px 0 0', lineHeight: 1.5, wordBreak: 'break-word' }}>
                      {c.text}
                    </p>
                    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 2 }}>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!user) { setShowAuthNudge(true); return; }
                          toggleLike(c.id, c.user_has_liked);
                        }}
                        style={{
                          fontSize: 9, color: c.user_has_liked ? '#3b82f6' : '#aaa',
                          cursor: 'pointer', background: 'none', border: 'none', padding: 0,
                          display: 'flex', alignItems: 'center', gap: 2,
                        }}
                      >
                        <Heart size={10} fill={c.user_has_liked ? 'currentColor' : 'none'} aria-label={c.user_has_liked ? 'Gillad' : 'Gilla'} /> {c.likes_count > 0 ? c.likes_count : ''}
                      </button>
                      {user && c.user_id === user.id && (
                        <button
                          onClick={(e) => { e.stopPropagation(); deleteComment(c.id); }}
                          style={{ fontSize: 9, color: '#ef4444', cursor: 'pointer', background: 'none', border: 'none', padding: 0, display: 'flex' }}
                          aria-label="Ta bort kommentaren"
                        >
                          <Trash2 size={10} aria-hidden />
                        </button>
                      )}
                      {user && c.user_id !== user.id && (
                        <ModerationMenu
                          tone="popup"
                          what="kommentaren"
                          author={displayNames[c.user_id] || 'personen'}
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
                </div>
              ))
            )}

            {hiddenCount > 0 && (
              <div style={{
                display: 'flex', alignItems: 'center', gap: 6, padding: '6px 8px',
                background: '#f8f8f8', borderRadius: 6, border: '1px solid #e5e7eb', marginTop: 4,
              }}>
                <Lock size={12} color="#888" aria-hidden />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 10, fontWeight: 600, color: '#333' }}>+{hiddenCount} fler kommentarer</div>
                  <div style={{ fontSize: 9, color: '#aaa' }}>Uppgradera till Pro</div>
                </div>
                <a
                  href="/prisplan"
                  onClick={(e) => e.stopPropagation()}
                  style={{ fontSize: 9, fontWeight: 600, color: '#3b82f6', textDecoration: 'none' }}
                >
                  Uppgradera
                </a>
              </div>
            )}
          </div>

          {/* Comment input */}
          <div style={{ marginTop: 6 }}>
            {user ? (
              <div style={{ display: 'flex', gap: 4 }}>
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); handleSubmit(); } }}
                  onClick={(e) => e.stopPropagation()}
                  placeholder="Skriv en kommentar..."
                  maxLength={500}
                  style={{
                    flex: 1, padding: '5px 10px', fontSize: 10, borderRadius: 14,
                    border: '1px solid #e5e7eb', background: '#f8f8f8', outline: 'none',
                    color: '#333',
                  }}
                />
                <button
                  onClick={(e) => { e.stopPropagation(); handleSubmit(); }}
                  disabled={!text.trim()}
                  style={{
                    padding: '4px 10px', borderRadius: 14, border: 'none',
                    background: text.trim() ? '#3b82f6' : '#e5e7eb',
                    color: text.trim() ? '#fff' : '#aaa',
                    fontSize: 10, fontWeight: 600, cursor: text.trim() ? 'pointer' : 'default',
                  }}
                >
                  Skicka
                </button>
              </div>
            ) : (
              <div
                onClick={(e) => { e.stopPropagation(); setShowAuthNudge(true); }}
                style={{
                  display: 'block', textAlign: 'center', padding: '6px 0',
                  fontSize: 10, color: '#888', cursor: 'pointer',
                  background: '#f8f8f8', borderRadius: 8, border: '1px solid #e5e7eb',
                }}
              >
                <a href="/auth" onClick={(e) => e.stopPropagation()} style={{ color: '#3b82f6', textDecoration: 'underline' }}>Logga in</a> för att kommentera
              </div>
            )}
            {commentError && (
              <div role="alert" style={{ fontSize: 10, color: '#ef4444', marginTop: 4 }}>{commentError}</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default PopupEngagement;
