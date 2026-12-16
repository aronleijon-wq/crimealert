import { describe, expect, it } from 'vitest';
import { authorLabel, filterCounts, filterUsers, type AdminUser } from './adminUsers';

const user = (over: Partial<AdminUser>): AdminUser => ({
  id: 'u', email: 'x@example.se', name: null, created_at: '2026-12-01T10:00:00Z', last_sign_in_at: null, reports: 0, comments: 0, banned_at: null, ...over,
});
const users = [
  user({ id: 'a', email: 'anna@example.se', name: 'Anna Ö', reports: 2 }),
  user({ id: 'b', email: 'bo@example.se', comments: 1, banned_at: '2026-12-10T10:00:00Z' }),
  user({ id: 'c', email: 'cia@example.se' }),
];

describe('the admin list of accounts', () => {
  it('finds an account by e-mail or name, without minding case or accents', () => {
    expect(filterUsers(users, 'BO@', 'all').map((u) => u.id)).toEqual(['b']);
    expect(filterUsers(users, 'anna o', 'all').map((u) => u.id)).toEqual(['a']);
    expect(filterUsers(users, '', 'all')).toHaveLength(3);
  });

  it('narrows to those who have written, or those shut out', () => {
    expect(filterUsers(users, '', 'writers').map((u) => u.id)).toEqual(['a', 'b']);
    expect(filterUsers(users, '', 'banned').map((u) => u.id)).toEqual(['b']);
    expect(filterCounts(users)).toEqual({ all: 3, writers: 2, banned: 1 });
  });

  it('names a report’s author by e-mail and name', () => {
    expect(authorLabel(users[0])).toBe('anna@example.se (Anna Ö)');
    expect(authorLabel(users[1])).toBe('bo@example.se');
    expect(authorLabel(undefined)).toBe('Raderat konto');
  });
});
