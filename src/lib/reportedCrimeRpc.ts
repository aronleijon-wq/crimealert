import { supabase } from '@/integrations/supabase/client';

/**
 * Polisens dygnslistor's database functions: newer than the generated types, so called untyped.
 * Anything that goes wrong comes back as an error, never thrown, so a section can just stay hidden.
 */
export const reportedRpc = <T,>(name: string, args?: Record<string, unknown>) =>
  (Promise.resolve()
    .then(() => supabase.rpc(name as never, args as never))
    .catch((e: unknown) => ({ data: null, error: { message: e instanceof Error ? e.message : String(e) } }))) as unknown as Promise<{
    data: T | null;
    error: { message: string } | null;
  }>;

/** Saves text as a file on the visitor's computer */
export function downloadText(text: string, fileName: string, mime = 'text/csv;charset=utf-8') {
  // The byte order mark makes Excel read å, ä and ö right
  const url = URL.createObjectURL(new Blob(['﻿', text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
