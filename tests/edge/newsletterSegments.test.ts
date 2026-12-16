import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('Deno', { env: { get: () => undefined } });
const { segmentChanges, syncSegments, tierOfName, isAllaName, addToSegment, findSegments } = await import('../../supabase/functions/_shared/newsletterSegments');

const env = { apiKey: 're_test', audienceId: undefined };
const noWait = async () => {};
const ok = (body: unknown = {}) => new Response(JSON.stringify(body), { status: 200 });

/** A small Resend: segments by id with their addresses, and the calls made */
function fakeResend(segments: { id: string; name: string; emails: string[] }[], known: string[] = []) {
  const calls: string[] = [];
  const contacts = new Set([...known, ...segments.flatMap((s) => s.emails)]);
  const fetcher = vi.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? 'GET';
    const path = url.replace('https://api.resend.com', '');
    calls.push(`${method} ${decodeURIComponent(path)}`);
    if (method === 'GET' && path.startsWith('/segments?')) return ok({ data: segments.map(({ id, name }) => ({ id, name })) });
    if (method === 'POST' && path === '/segments') {
      const made = { id: `seg_${segments.length + 1}`, name: JSON.parse(init.body as string).name, emails: [] };
      segments.push(made);
      return ok({ id: made.id });
    }
    const list = path.match(/^\/segments\/([^/]+)\/contacts\?(.*)$/);
    if (list) {
      const seg = segments.find((s) => s.id === list[1])!;
      const after = new URLSearchParams(list[2]).get('after');
      const rows = seg.emails.map((email, i) => ({ id: `c${i}`, email }));
      const start = after ? rows.findIndex((r) => r.id === after) + 1 : 0;
      const page = rows.slice(start, start + 2);
      return ok({ data: page, has_more: start + 2 < rows.length });
    }
    const member = decodeURIComponent(path).match(/^\/contacts\/([^/]+)\/segments\/([^/]+)$/);
    if (member) {
      const [, email, id] = member;
      const seg = segments.find((s) => s.id === id)!;
      if (!contacts.has(email)) return new Response('{}', { status: 404 });
      if (method === 'POST' && !seg.emails.includes(email)) seg.emails.push(email);
      if (method === 'DELETE') seg.emails = seg.emails.filter((e) => e !== email);
      return ok();
    }
    if (method === 'POST' && path === '/contacts') {
      const body = JSON.parse(init.body as string);
      contacts.add(body.email);
      for (const s of body.segments) segments.find((x) => x.id === s.id)!.emails.push(body.email);
      return ok({ id: 'new' });
    }
    return new Response('{}', { status: 500 });
  });
  return { fetcher: fetcher as unknown as typeof fetch, calls, segments };
}

describe('the Gratis and Pro segments', () => {
  it('know a segment by its name', () => {
    expect(tierOfName('gratis användare')).toBe('gratis');
    expect(tierOfName('Pro-användare')).toBe('pro');
    expect(tierOfName('CrimeAlert Pro')).toBe('pro');
    expect(tierOfName('ALLA')).toBeNull();
    expect(tierOfName('Produktnyheter')).toBeNull();
    expect(isAllaName('ALLA')).toBe(true);
    expect(isAllaName('Alla användare')).toBe(true);
    expect(isAllaName('Allan')).toBe(false);
  });

  it('put every account in ALLA, free or Pro, and take nobody out', async () => {
    const r = fakeResend([
      { id: 'seg_g', name: 'Gratis användare', emails: ['a@x.se', 'b@x.se'] },
      { id: 'seg_p', name: 'Pro-användare', emails: ['p@x.se'] },
      { id: 'seg_a', name: 'ALLA', emails: ['a@x.se', 'handlagd@x.se'] },
    ]);
    const result = await syncSegments(env, [
      { email: 'a@x.se', pro: false },
      { email: 'b@x.se', pro: false },
      { email: 'p@x.se', pro: true },
    ], Date.now() + 60_000, r.fetcher, noWait);
    expect(result).toEqual({ added: 2, removed: 0, failed: 0, left: 0 });
    expect(r.segments[2].emails.sort()).toEqual(['a@x.se', 'b@x.se', 'handlagd@x.se', 'p@x.se']);
  });

  it('move someone who got Pro first, and back when Pro ends', () => {
    const changes = segmentChanges(
      [
        { email: 'ny@x.se', pro: false },
        { email: 'Betalar@x.se', pro: true },
        { email: 'slutat@x.se', pro: false },
        { email: 'klar@x.se', pro: false },
      ],
      { gratis: new Set(['betalar@x.se', 'klar@x.se']), pro: new Set(['slutat@x.se']) },
    );
    expect(changes).toEqual([
      { email: 'betalar@x.se', tier: 'gratis', op: 'remove' },
      { email: 'betalar@x.se', tier: 'pro', op: 'add' },
      { email: 'ny@x.se', tier: 'gratis', op: 'add' },
      { email: 'slutat@x.se', tier: 'gratis', op: 'add' },
      { email: 'slutat@x.se', tier: 'pro', op: 'remove' },
    ]);
  });

  it('change nothing when both segments are right', () => {
    expect(segmentChanges([{ email: 'a@x.se', pro: false }, { email: 'b@x.se', pro: true }], {
      gratis: new Set(['a@x.se']), pro: new Set(['b@x.se']),
    })).toEqual([]);
  });

  it('use the segments that are there and make the one that is missing', async () => {
    const r = fakeResend([{ id: 'seg_g', name: 'gratis användare', emails: [] }, { id: 'seg_a', name: 'ALLA', emails: [] }]);
    expect(await findSegments(env, r.fetcher, noWait)).toEqual({ gratis: 'seg_g', pro: 'seg_3', alla: 'seg_a' });
    expect(r.segments.map((s) => s.name)).toContain('Pro-användare');
    // Ids from the secrets need no lookup
    const quiet = fakeResend([]);
    expect(await findSegments({ ...env, gratisId: 'g', proId: 'p', allaId: 'a' }, quiet.fetcher, noWait)).toEqual({ gratis: 'g', pro: 'p', alla: 'a' });
    expect(quiet.calls).toEqual([]);
    // ALLA is never made
    const none = fakeResend([{ id: 'seg_g', name: 'Gratis', emails: [] }, { id: 'seg_p', name: 'Pro', emails: [] }]);
    expect(await findSegments(env, none.fetcher, noWait)).toEqual({ gratis: 'seg_g', pro: 'seg_p' });
    expect(none.segments).toHaveLength(2);
  });

  it('make the contact when Resend does not have the address yet', async () => {
    const r = fakeResend([{ id: 'seg_g', name: 'Gratis', emails: [] }]);
    expect(await addToSegment(env, 'ny@x.se', 'seg_g', r.fetcher)).toBe(true);
    expect(r.calls).toEqual(['POST /contacts/ny@x.se/segments/seg_g', 'POST /contacts']);
    expect(r.segments[0].emails).toEqual(['ny@x.se']);
  });

  it('bring both segments in line, over several pages', async () => {
    const r = fakeResend([
      { id: 'seg_g', name: 'Gratis användare', emails: ['a@x.se', 'b@x.se', 'betalar@x.se'] },
      { id: 'seg_p', name: 'Pro-användare', emails: ['slutat@x.se'] },
    ], ['ny@x.se']);
    const result = await syncSegments(env, [
      { email: 'a@x.se', pro: false },
      { email: 'b@x.se', pro: false },
      { email: 'ny@x.se', pro: false },
      { email: 'betalar@x.se', pro: true },
      { email: 'slutat@x.se', pro: false },
    ], Date.now() + 60_000, r.fetcher, noWait);
    expect(result).toEqual({ added: 3, removed: 2, failed: 0, left: 0 });
    expect(r.segments[0].emails.sort()).toEqual(['a@x.se', 'b@x.se', 'ny@x.se', 'slutat@x.se']);
    expect(r.segments[1].emails).toEqual(['betalar@x.se']);
  });

  it('stop at the deadline and leave the rest to the next run', async () => {
    const r = fakeResend([{ id: 'seg_g', name: 'Gratis', emails: [] }, { id: 'seg_p', name: 'Pro', emails: [] }], ['a@x.se', 'b@x.se']);
    let t = 0;
    const clock = () => (t += 1000);
    const result = await syncSegments(env, [{ email: 'a@x.se', pro: false }, { email: 'b@x.se', pro: false }], 2500, r.fetcher, noWait, clock);
    expect(result).toEqual({ added: 1, removed: 0, failed: 0, left: 1 });
  });

  it('do nothing without a key, and never throw', async () => {
    expect(await syncSegments({ apiKey: undefined, audienceId: undefined }, [], Date.now() + 1000)).toEqual({ skipped: 'RESEND_API_KEY saknas' });
    const broken = vi.fn(async () => new Response('nej', { status: 401 })) as unknown as typeof fetch;
    expect(await syncSegments(env, [{ email: 'a@x.se', pro: false }], Date.now() + 1000, broken, noWait)).toEqual({ skipped: expect.stringContaining('401') });
  });
});
