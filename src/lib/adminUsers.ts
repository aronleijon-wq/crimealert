// The accounts on the admin page's "Användare och rapporter" (components/admin/UsersPanel), as the
// admin-users function sends them, and how the list is searched and narrowed.

export interface AdminUser {
  id: string;
  email: string;
  /** The name shown with comments, when the account has one */
  name: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  reports: number;
  comments: number;
  /** When the account was shut out from writing, or null */
  banned_at: string | null;
}

export type UserFilter = 'all' | 'writers' | 'banned';

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

/** The accounts whose e-mail or name holds the search, narrowed to writers or those shut out */
export function filterUsers(users: AdminUser[], search: string, filter: UserFilter): AdminUser[] {
  const q = fold(search);
  return users.filter((u) =>
    (filter === 'all' || (filter === 'writers' ? u.reports + u.comments > 0 : !!u.banned_at))
    && (!q || fold(u.email).includes(q) || fold(u.name ?? '').includes(q)));
}

/** How many there are in each narrowing, for the buttons */
export const filterCounts = (users: AdminUser[]): Record<UserFilter, number> => ({
  all: users.length,
  writers: users.filter((u) => u.reports + u.comments > 0).length,
  banned: users.filter((u) => u.banned_at).length,
});

/** "anna@example.se (Anna)" or the e-mail alone, for a report's author */
export const authorLabel = (user: AdminUser | undefined) =>
  !user ? 'Raderat konto' : user.name ? `${user.email} (${user.name})` : user.email;
