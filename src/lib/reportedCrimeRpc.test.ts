import { describe, it, expect, vi, beforeEach } from 'vitest';

const rpc = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { reportedRpcAll, RPC_PAGE } from './reportedCrimeRpc';

/** A database that sends at most `cap` rows per answer, as Supabase sends 1 000 */
function database(rows: number[], cap: number) {
  const calls: { order: [string, boolean][]; from: number; to: number }[] = [];
  rpc.mockImplementation(() => {
    const order: [string, boolean][] = [];
    const query = {
      order: (column: string, options?: { ascending?: boolean }) => { order.push([column, options?.ascending ?? true]); return query; },
      range: (from: number, to: number) => {
        calls.push({ order, from, to });
        return Promise.resolve({ data: rows.slice(from, Math.min(to + 1, from + cap)), error: null });
      },
    };
    return query;
  });
  return calls;
}

describe('reportedRpcAll', () => {
  beforeEach(() => rpc.mockReset());

  it('fetches every row page by page in a fixed order, past the 1 000 rows of one answer', async () => {
    const rows = Array.from({ length: 3400 }, (_, i) => i);
    const calls = database(rows, RPC_PAGE);
    const { data, error } = await reportedRpcAll<number>('reported_crime_stats', { _from: '2026-11-01' }, ['kommun', '-category']);
    expect(error).toBeNull();
    expect(data).toEqual(rows);
    expect(calls.map((c) => [c.from, c.to])).toEqual([[0, 999], [1000, 1999], [2000, 2999], [3000, 3999], [3400, 4399]]);
    expect(calls[0].order).toEqual([['kommun', true], ['category', false]]);
    expect(rpc).toHaveBeenCalledWith('reported_crime_stats', { _from: '2026-11-01' });
  });

  it('gets everything even when the database sends fewer rows at a time', async () => {
    const rows = Array.from({ length: 1200 }, (_, i) => i);
    database(rows, 500);
    expect((await reportedRpcAll<number>('reported_crime_details', {}, ['list_date'])).data).toHaveLength(1200);
  });

  it('gives back an error instead of part of the rows', async () => {
    rpc.mockImplementation(() => ({ order() { return this; }, range: () => Promise.resolve({ data: null, error: { message: 'not allowed' } }) }));
    expect(await reportedRpcAll('reported_crime_areas', {}, [])).toEqual({ data: null, error: { message: 'not allowed' } });
  });

  it('never throws, even when the database client is not there', async () => {
    rpc.mockImplementation(() => undefined);
    const { data, error } = await reportedRpcAll('reported_crime_areas', {}, ['deso']);
    expect(data).toBeNull();
    expect(error?.message).toMatch(/undefined/);
  });
});
