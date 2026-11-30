import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

const auth: { user: { id: string } | null } = { user: { id: 'u1' } };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));

const calls: string[] = [];
let failWrite = false;
const rows = [{ incident_id: 'pol-1' }];
const chain = (result: () => unknown) => {
  const c: Record<string, unknown> = {};
  for (const m of ['select', 'eq', 'limit', 'delete']) c[m] = (...args: unknown[]) => { calls.push(`${m}:${args.join(',')}`); return m === 'limit' || (m === 'eq' && calls.some((x) => x.startsWith('delete')) && args[0] === 'incident_id') ? Promise.resolve(result()) : c; };
  c.insert = (row: unknown) => { calls.push(`insert:${JSON.stringify(row)}`); return Promise.resolve({ error: failWrite ? { message: 'no' } : null }); };
  return c;
};
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: () => chain(() => (calls.some((x) => x.startsWith('delete')) ? { error: failWrite ? { message: 'no' } : null } : { data: rows, error: null })) },
}));

const { useEventFollow, forgetFollows } = await import('./useEventFollow');

beforeEach(() => { calls.length = 0; failWrite = false; forgetFollows(); auth.user = { id: 'u1' }; });

describe('Följ händelse', () => {
  it('knows what the account follows, and follows and unfollows at once', async () => {
    const followed = renderHook(() => useEventFollow('pol-1'));
    await waitFor(() => expect(followed.result.current.ready).toBe(true));
    expect(followed.result.current.following).toBe(true);

    const other = renderHook(() => useEventFollow('pol-2'));
    expect(other.result.current.following).toBe(false);
    await act(() => other.result.current.toggle());
    expect(other.result.current.following).toBe(true);
    expect(calls).toContain('insert:{"user_id":"u1","incident_id":"pol-2"}');

    await act(() => followed.result.current.toggle());
    expect(followed.result.current.following).toBe(false);
  });

  it('goes back and says so when it could not be saved', async () => {
    const h = renderHook(() => useEventFollow('pol-3'));
    await waitFor(() => expect(h.result.current.ready).toBe(true));
    failWrite = true;
    await act(() => h.result.current.toggle());
    expect(h.result.current.following).toBe(false);
    expect(h.result.current.error).toMatch(/gick inte/);
  });

  it('is not ready for someone signed out', () => {
    auth.user = null;
    const h = renderHook(() => useEventFollow('pol-1'));
    expect(h.result.current).toMatchObject({ signedIn: false, ready: false, following: false });
  });
});
