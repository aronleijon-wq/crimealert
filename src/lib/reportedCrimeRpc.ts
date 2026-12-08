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

type Answer<T> = { data: T | null; error: { message: string } | null };
interface Pageable<T> extends PromiseLike<Answer<T>> {
  order: (column: string, options?: { ascending?: boolean }) => Pageable<T>;
  range: (from: number, to: number) => PromiseLike<Answer<T>>;
}

/** Rows asked for at a time; the database sends at most 1 000 per answer */
export const RPC_PAGE = 1000;
/** A guard against a loop that never ends: 200 000 rows */
const MAX_PAGES = 200;

/**
 * Every row of a function whose answer can be longer than the 1 000 rows the database sends at a
 * time (a large municipality's crime codes for a month, or every municipality and group), fetched
 * page by page in a fixed order. `order` names the columns, "-list_date" for newest first. Like
 * reportedRpc, an error comes back and is never thrown.
 */
export async function reportedRpcAll<T>(name: string, args: Record<string, unknown>, order: string[]): Promise<Answer<T[]>> {
  const rows: T[] = [];
  try {
    for (let page = 0; page < MAX_PAGES; page++) {
      let query = supabase.rpc(name as never, args as never) as unknown as Pageable<T[]>;
      for (const column of order) query = query.order(column.replace(/^-/, ''), { ascending: !column.startsWith('-') });
      const { data, error } = await query.range(rows.length, rows.length + RPC_PAGE - 1);
      if (error) return { data: null, error };
      // Until an empty page: a short page could also mean that the database sends fewer at a time
      if (!data?.length) break;
      rows.push(...data);
    }
  } catch (e) {
    return { data: null, error: { message: e instanceof Error ? e.message : String(e) } };
  }
  return { data: rows, error: null };
}

/** The order of reported_crime_details and reported_crime_areas, so their pages fit together */
export const DETAIL_ORDER = ['list_date', 'category', 'crime'];
export const AREA_ORDER = ['deso', 'category'];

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
