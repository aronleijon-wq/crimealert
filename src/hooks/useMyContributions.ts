import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface Contributions {
  reports: number;
  photos: number;
  comments: number;
}

/** What this account has added: reports from the spot, their photos, and comments (counts only) */
export function useMyContributions(userId: string | null | undefined): Contributions | null {
  const [counts, setCounts] = useState<Contributions | null>(null);
  useEffect(() => {
    if (!userId) { setCounts(null); return; }
    let live = true;
    // A count that fails is 0; the rest still show
    const count = (query: () => PromiseLike<{ count: number | null }>) =>
      new Promise<number>((resolve) => {
        try { Promise.resolve(query()).then((r) => resolve(r.count ?? 0), () => resolve(0)); } catch { resolve(0); }
      });
    const mine = (table: 'community_reports' | 'incident_comments') => supabase.from(table).select('id', { count: 'exact', head: true }).eq('user_id', userId);
    Promise.all([
      count(() => mine('community_reports')),
      count(() => mine('community_reports').not('image_url', 'is', null)),
      count(() => mine('incident_comments')),
    ]).then(([reports, photos, comments]) => { if (live) setCounts({ reports, photos, comments }); });
    return () => { live = false; };
  }, [userId]);
  return counts;
}
