// Other people's usernames (comments, chats, moderation): profiles can only be read by their owner,
// so names come from the display_names function, which gives the username and nothing else.
//
// Names are kept for the whole visit (and on this device between visits), so a comment, a chat
// or a popup that opens again shows its names at once instead of "Anonym" for a moment. A name
// saved from an earlier visit is shown at once and asked for again once, in case it changed.
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { supabase } from '@/integrations/supabase/client';

export interface DisplayName {
  id: string;
  display_name: string | null;
}

type Rpc = (fn: 'display_names', args: { _ids: string[] }) => PromiseLike<{ data: DisplayName[] | null; error: { message: string } | null }>;

/** The usernames of these accounts; those without one are left out */
export async function fetchDisplayNames(ids: string[]): Promise<{ data: DisplayName[] | null }> {
  const unique = [...new Set(ids.filter(Boolean))];
  if (!unique.length) return { data: [] };
  const { data, error } = await (supabase.rpc as unknown as Rpc)('display_names', { _ids: unique });
  if (error) console.warn('display_names', error.message);
  return { data: data ?? null };
}

const STORE_KEY = 'ca-names';
const STORE_MAX = 1500;

/** id → username ('' when the account has none) */
const names = new Map<string, string>();
/** Asked for during this visit, or being asked for now */
const asked = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
let version = 0;

try {
  const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Record<string, string>;
  for (const [id, name] of Object.entries(saved)) if (typeof name === 'string') names.set(id, name);
} catch { /* nothing saved, or no storage: names are asked for */ }

function changed() {
  version += 1;
  listeners.forEach((l) => l());
  try {
    const entries = [...names.entries()].slice(-STORE_MAX);
    localStorage.setItem(STORE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch { /* kept for this visit only */ }
}

/** A username already known: the name, '' for none, undefined when not known yet */
export const knownName = (id: string): string | undefined => names.get(id);

/**
 * Makes sure these accounts' names are known; resolves once they are. Each account is asked for
 * once a visit, and accounts asked for at the same moment go in one request.
 */
export function loadDisplayNames(ids: string[]): Promise<void> {
  const missing = [...new Set(ids.filter((id) => id && !asked.has(id)))];
  const waiting = [...new Set(ids.filter((id) => id && asked.has(id)))].map((id) => asked.get(id)!);
  if (missing.length) {
    const request = fetchDisplayNames(missing).then(({ data }) => {
      if (!data) {
        // Not answered: asked again next time
        missing.forEach((id) => asked.delete(id));
        return;
      }
      for (const id of missing) names.set(id, '');
      for (const p of data) names.set(p.id, p.display_name ?? '');
      changed();
    });
    missing.forEach((id) => asked.set(id, request));
    waiting.push(request);
  }
  return Promise.all(waiting).then(() => undefined);
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snapshot = () => version;

/**
 * The names of these accounts, as known now, and loads those that aren't: id → name, '' for an
 * account without one. An id not in the result is still on its way.
 */
export function useDisplayNames(ids: string[]): Record<string, string> {
  const v = useSyncExternalStore(subscribe, snapshot, snapshot);
  const key = [...new Set(ids)].sort().join(',');
  useEffect(() => { if (key) loadDisplayNames(key.split(',')); }, [key]);
  return useMemo(() => {
    const out: Record<string, string> = {};
    for (const id of key ? key.split(',') : []) {
      const name = names.get(id);
      if (name !== undefined) out[id] = name;
    }
    return out;
    // v: a name came in
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, v]);
}

/** For tests: forgets every name */
export function forgetDisplayNames() {
  names.clear();
  asked.clear();
  version += 1;
}
