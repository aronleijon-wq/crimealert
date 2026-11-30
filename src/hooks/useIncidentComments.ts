import { useState, useEffect, useCallback } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { loadDisplayNames } from '@/lib/displayNames';
import { BLOCKED_WORDS_MESSAGE, blockUser, hasBlockedWords, refusalMessage, reportContent, type ReportReason } from '@/lib/moderation';

export interface IncidentComment {
  id: string;
  incident_id: string;
  user_id: string;
  text: string;
  created_at: string;
  likes_count: number;
  user_has_liked: boolean;
}

// The comments last seen on each item, for this visit: an item opened again shows them at once
// and brings them up to date in the background
const seen = new Map<string, IncidentComment[]>();
const cacheKey = (incidentId: string | null, userId: string | undefined) => (incidentId ? `${incidentId}|${userId ?? ''}` : '');

/** The comments already known for an item (for a count before they are opened), or undefined */
export const knownComments = (incidentId: string, userId?: string) => seen.get(cacheKey(incidentId, userId));

/** For tests: forgets every item's comments */
export const forgetComments = () => seen.clear();

export function useIncidentComments(incidentId: string | null, enabled = false) {
  const { user } = useAuth();
  const key = cacheKey(incidentId, user?.id);
  const [comments, setCommentsState] = useState<IncidentComment[]>(() => seen.get(key) ?? []);
  const [loading, setLoading] = useState(false);
  const [hasFetched, setHasFetched] = useState(false);
  // Every change is remembered for the next time the item opens
  const setComments = useCallback((next: IncidentComment[] | ((prev: IncidentComment[]) => IncidentComment[])) => {
    setCommentsState((prev) => {
      const value = typeof next === 'function' ? next(prev) : next;
      if (key) seen.set(key, value);
      return value;
    });
  }, [key]);

  const fetchComments = useCallback(async () => {
    if (!incidentId) return;
    setLoading(true);
    try {
      const { data: commentsData } = await supabase
        .from('incident_comments')
        .select('*')
        .eq('incident_id', incidentId)
        .order('created_at', { ascending: true });

      if (!commentsData) { setComments([]); return; }

      const commentIds = commentsData.map(c => c.id);
      const { data: likesData } = commentIds.length > 0
        ? await supabase.from('comment_likes').select('comment_id, user_id').in('comment_id', commentIds)
        : { data: [] };

      // The names with the comments, so they never show as "Anonym" first
      const namesReady = loadDisplayNames(commentsData.map((c) => c.user_id));

      const likesMap = new Map<string, { count: number; userLiked: boolean }>();
      (likesData || []).forEach(l => {
        const existing = likesMap.get(l.comment_id) || { count: 0, userLiked: false };
        existing.count++;
        if (user && l.user_id === user.id) existing.userLiked = true;
        likesMap.set(l.comment_id, existing);
      });

      await namesReady;
      setComments(commentsData.map(c => ({
        ...c,
        likes_count: likesMap.get(c.id)?.count || 0,
        user_has_liked: likesMap.get(c.id)?.userLiked || false,
      })));
      setHasFetched(true);
    } finally {
      setLoading(false);
    }
  }, [incidentId, user, setComments]);

  // Only fetch when enabled (user opened comments)
  useEffect(() => {
    if (enabled && !hasFetched) fetchComments();
  }, [enabled, hasFetched, fetchComments]);

  // Another item (or another account): what is known of it, brought up to date
  useEffect(() => {
    setHasFetched(false);
    setCommentsState(seen.get(key) ?? []);
  }, [key]);

  /** Posts a comment; returns why it wasn't posted, or null */
  const addComment = useCallback(async (text: string): Promise<string | null> => {
    if (!user || !incidentId || !text.trim()) return null;
    const sanitized = text.replace(/<[^>]*>/g, '').trim().slice(0, 500);
    if (!sanitized) return null;
    if (hasBlockedWords(sanitized)) return BLOCKED_WORDS_MESSAGE;
    const { data, error } = await supabase.from('incident_comments').insert({
      incident_id: incidentId,
      user_id: user.id,
      text: sanitized,
    }).select().single();
    if (error) return refusalMessage(error) ?? 'Kommentaren kunde inte skickas just nu.';
    if (data) {
      setComments(prev => [...prev, { ...data, likes_count: 0, user_has_liked: false }]);
      // The others who have written in the thread hear of it (send-push-notifications, mode "reply")
      supabase.functions.invoke('send-push-notifications', { body: { mode: 'reply', commentId: data.id } }).catch(() => {});
    }
    return null;
  }, [user, incidentId, setComments]);

  /** Reports a comment; it disappears for the reporter at once */
  const reportComment = useCallback(async (commentId: string, reason: ReportReason) => {
    if (!user) return;
    await reportContent(user.id, 'comment', commentId, reason);
    setComments(prev => prev.filter(c => c.id !== commentId));
  }, [user, setComments]);

  /** Blocks a comment's author; their comments disappear for the blocker */
  const blockAuthor = useCallback(async (authorId: string) => {
    if (!user) return;
    await blockUser(user.id, authorId);
    setComments(prev => prev.filter(c => c.user_id !== authorId));
  }, [user, setComments]);

  const toggleLike = useCallback(async (commentId: string, hasLiked: boolean) => {
    if (!user) return;
    // Optimistic
    setComments(prev => prev.map(c => c.id === commentId ? {
      ...c,
      likes_count: hasLiked ? c.likes_count - 1 : c.likes_count + 1,
      user_has_liked: !hasLiked,
    } : c));
    if (hasLiked) {
      await supabase.from('comment_likes').delete().eq('comment_id', commentId).eq('user_id', user.id);
    } else {
      await supabase.from('comment_likes').insert({ comment_id: commentId, user_id: user.id });
    }
  }, [user, setComments]);

  const deleteComment = useCallback(async (commentId: string) => {
    if (!user) return;
    setComments(prev => prev.filter(c => c.id !== commentId));
    await supabase.from('incident_comments').delete().eq('id', commentId).eq('user_id', user.id);
  }, [user, setComments]);

  return { comments, loading, addComment, toggleLike, deleteComment, reportComment, blockAuthor, refetch: fetchComments };
}
