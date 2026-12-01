import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

type Untyped = { from: (table: string) => any }; // eslint-disable-line @typescript-eslint/no-explicit-any
const db = supabase as unknown as Untyped;

/**
 * "Premium kommer snart" (premium_interest): whether this account has asked to hear when Premium
 * opens, and the button to ask. One row per account; asking again does nothing.
 */
export function usePremiumInterest() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [joined, setJoined] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) { setJoined(null); return; }
    let live = true;
    db.from('premium_interest').select('user_id').eq('user_id', userId).maybeSingle()
      .then(({ data }: { data: unknown }) => { if (live) setJoined(!!data); });
    return () => { live = false; };
  }, [userId]);

  const join = useCallback(async () => {
    if (!userId || busy) return;
    setBusy(true);
    setError(null);
    const { error: failed } = await db.from('premium_interest').upsert({ user_id: userId }, { onConflict: 'user_id', ignoreDuplicates: true });
    setBusy(false);
    if (failed) setError('Det gick inte att spara just nu. Försök igen.');
    else setJoined(true);
  }, [userId, busy]);

  return { signedIn: !!userId, joined, join, busy, error };
}
