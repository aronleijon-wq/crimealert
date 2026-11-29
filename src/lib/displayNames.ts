// Other people's usernames (comments, chats, moderation): profiles can only be read by their owner,
// so names come from the display_names function, which gives the username and nothing else.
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
