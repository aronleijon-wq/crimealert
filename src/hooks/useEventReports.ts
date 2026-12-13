import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import type { Incident } from '@/data/mockIncidents';
import { reportToIncident, type ReportRow } from '@/lib/reportEvents';

/** Reports from the spot of one police event, however old ("Är du på plats?" carries its id) */
const cache = new Map<string, Promise<Incident[]>>();

function loadReports(eventId: string): Promise<Incident[]> {
  let pending = cache.get(eventId);
  if (!pending) {
    pending = Promise.resolve(
      supabase.from('community_reports_public').select('*').eq('event_id', eventId).order('created_at', { ascending: true }).limit(100),
    ).then(({ data }) => (data ?? []).map((r) => reportToIncident(r as ReportRow)));
    cache.set(eventId, pending);
    // A new report shows the next time the page opens
    pending.finally(() => setTimeout(() => cache.delete(eventId), 30_000));
  }
  return pending;
}

/** The reports about a police event, shared by its photo gallery and "Från platsen" (one request) */
export function useEventReports(eventId: string, enabled = true) {
  const [reports, setReports] = useState<Incident[]>([]);
  useEffect(() => {
    if (!enabled || !eventId) return;
    let live = true;
    loadReports(eventId).then((r) => { if (live) setReports(r); }).catch(() => {});
    return () => { live = false; };
  }, [eventId, enabled]);
  return reports;
}

/** The photos among them, oldest first */
export const photosOf = (reports: Incident[]) => reports.filter((r) => !!r.image_url);

export interface SpotPhotos {
  count: number;
  /** The newest photo, which takes the illustration's place on the card */
  latest: string;
}

/**
 * The photos people on the spot added to each of these police events, for the feed. Reports are
 * for signed-in visitors only, so nothing is asked without an account.
 */
export function useEventPhotoCounts(ids: string[], enabled: boolean): Record<string, SpotPhotos> {
  const [found, setFound] = useState<Record<string, SpotPhotos>>({});
  const key = useMemo(() => ids.filter((id) => !id.startsWith('cr-') && !id.startsWith('tv-')).sort().join(','), [ids]);
  useEffect(() => {
    if (!enabled || !key) return;
    let live = true;
    Promise.resolve(
      supabase.from('community_reports_public').select('event_id, image_url, created_at').in('event_id', key.split(','))
        .not('image_url', 'is', null).order('created_at', { ascending: false }).limit(1000),
    ).then(({ data }) => {
      if (!live) return;
      const next: Record<string, SpotPhotos> = {};
      for (const row of (data ?? []) as { event_id: string | null; image_url: string | null }[]) {
        if (!row.event_id || !row.image_url) continue;
        const seen = next[row.event_id];
        next[row.event_id] = seen ? { ...seen, count: seen.count + 1 } : { count: 1, latest: row.image_url };
      }
      setFound(next);
    }).catch(() => {});
    return () => { live = false; };
  }, [key, enabled]);
  return found;
}

/** A feed item with the newest photo from the spot as its picture, in place of the illustration */
export const withSpotPhoto = <T extends { image: { url: string; credit: string | null } | null }>(item: T, photos?: SpotPhotos): T =>
  photos && !item.image ? { ...item, image: { url: photos.latest, credit: 'en användare på plats' } } : item;
