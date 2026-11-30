import { describe, expect, it, vi } from 'vitest';

const rpc = vi.fn(async () => ({ data: [{ id: 'a', display_name: 'Anna' }], error: null }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc } }));

const { fetchDisplayNames } = await import('./displayNames');

describe('other people\'s usernames', () => {
  it('asks the display_names function once per account, never the profiles table', async () => {
    expect(await fetchDisplayNames(['a', 'a', 'b', ''])).toEqual({ data: [{ id: 'a', display_name: 'Anna' }] });
    expect(rpc).toHaveBeenCalledWith('display_names', { _ids: ['a', 'b'] });
  });

  it('asks nothing for no one', async () => {
    rpc.mockClear();
    expect(await fetchDisplayNames([])).toEqual({ data: [] });
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe('names kept for the visit', () => {
  it('asks for each account once, and knows the names after', async () => {
    const { loadDisplayNames, knownName, forgetDisplayNames } = await import('./displayNames');
    forgetDisplayNames();
    rpc.mockClear();
    await Promise.all([loadDisplayNames(['a', 'x']), loadDisplayNames(['a'])]);
    await loadDisplayNames(['a', 'x']);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(knownName('a')).toBe('Anna');
    // An account without a name is known as having none, not asked for again
    expect(knownName('x')).toBe('');
  });
});
