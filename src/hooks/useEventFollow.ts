import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

// Följ händelse (event_follows): the events this account follows, read once per visit and shared by
// every button, so the event page and the map popup agree at once.
type Untyped = { from: (table: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as Untyped;

let owner: string | null = null;
let followed: Set<string> | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
let version = 0;
const changed = () => { version += 1; listeners.forEach((l) => l()); };

function load(userId: string) {
  if (owner === userId && (followed || loading)) return;
  owner = userId;
  followed = null;
  loading = db.from('event_follows').select('incident_id').eq('user_id', userId).limit(500)
    .then(({ data, error }: { data: { incident_id: string }[] | null; error: unknown }) => {
      if (owner !== userId) return;
      // Before the migration has run nothing is followed, and following says it can't
      followed = new Set(error ? [] : (data ?? []).map((r) => r.incident_id));
      loading = null;
      changed();
    });
}

/** For tests: forgets what was read */
export function forgetFollows() { owner = null; followed = null; loading = null; version += 1; }

/**
 * Whether the signed-in account follows this event, and a toggle. `ready` is false until the
 * account's follows are read. Following is free, for every account.
 */
export function useEventFollow(incidentId: string | null) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, () => version, () => version);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (userId) load(userId); }, [userId]);

  const ready = !!userId && owner === userId && followed !== null;
  const following = ready && !!incidentId && followed!.has(incidentId);

  const toggle = useCallback(async () => {
    if (!userId || !incidentId || !followed || busy) return;
    setBusy(true);
    setError(null);
    const was = followed.has(incidentId);
    // At once on screen; back again if it couldn't be saved
    if (was) followed.delete(incidentId); else followed.add(incidentId);
    changed();
    const { error: failed } = was
      ? await db.from('event_follows').delete().eq('user_id', userId).eq('incident_id', incidentId)
      : await db.from('event_follows').insert({ user_id: userId, incident_id: incidentId });
    if (failed) {
      if (was) followed.add(incidentId); else followed.delete(incidentId);
      changed();
      setError('Det gick inte att spara just nu. Försök igen.');
    }
    setBusy(false);
  }, [userId, incidentId, busy]);

  return { signedIn: !!userId, ready, following, toggle, busy, error };
}
