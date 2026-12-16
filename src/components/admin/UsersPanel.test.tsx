import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const users = [
  { id: 'a', email: 'anna@example.se', name: 'Anna', created_at: '2026-12-01T10:00:00Z', last_sign_in_at: '2026-12-15T10:00:00Z', reports: 1, comments: 2, banned_at: null },
  { id: 'b', email: 'bo@example.se', name: null, created_at: '2026-12-02T10:00:00Z', last_sign_in_at: null, reports: 0, comments: 0, banned_at: '2026-12-10T10:00:00Z' },
];
const comment = { id: 'c1', user_id: 'a', incident_id: 'kommun:Nacka', text: 'Dumt skrivet här', created_at: '2026-12-16T11:00:00Z' };
const report = { id: 'r1', user_id: 'a', category: 'smoke_fire', title: 'Rök vid skolan', description: 'Mycket rök', area: 'Nacka', created_at: '2026-12-16T10:00:00Z', image_url: null, status: 'open' };

const calls: string[] = [];
const invoke = vi.fn(async () => ({ data: { users }, error: null }));
const rowsOf = (table: string) => (table === 'incident_comments' ? [comment] : [report]);
const chain = (table: string) => ({
  select: () => ({
    order: () => ({ limit: async () => ({ data: rowsOf(table), error: null }) }),
    eq: () => ({ order: async () => ({ data: rowsOf(table), error: null }) }),
  }),
  insert: async (row: { user_id: string }) => { calls.push(`ban ${table} ${row.user_id}`); return { error: null }; },
  delete: () => ({ eq: async (_k: string, v: string) => { calls.push(`delete ${table} ${v}`); return { error: null }; } }),
});
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: () => invoke() }, from: (t: string) => chain(t) } }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { default: UsersPanel } = await import('./UsersPanel');

beforeEach(() => { calls.length = 0; vi.spyOn(window, 'confirm').mockReturnValue(true); });

describe('Användare och rapporter', () => {
  it('shows the latest reports with their writer, and deletes one and shuts the writer out', async () => {
    render(<MemoryRouter><UsersPanel /></MemoryRouter>);
    expect(await screen.findByText('Rök vid skolan')).toBeInTheDocument();
    expect(screen.getByText('Av anna@example.se (Anna)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ta bort och stäng av' }));
    await waitFor(() => expect(calls).toEqual(['delete community_reports r1', 'ban posting_bans a']));
    expect(screen.queryByText('Rök vid skolan')).toBeNull();
  });

  it('finds an account by e-mail, and shuts out or lets back in', async () => {
    render(<MemoryRouter><UsersPanel /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('tab', { name: 'Användare (2)' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Sök på e-post eller namn' }), { target: { value: 'anna' } });
    const row = screen.getByText('anna@example.se').closest('li')!;
    expect(within(row).getByText(/1 rapporter · 2 kommentarer/)).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Stäng av' }));
    await waitFor(() => expect(calls).toEqual(['ban posting_bans a']));
    expect(within(row).getByRole('button', { name: 'Släpp in igen' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Avstängda/ }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Sök på e-post eller namn' }), { target: { value: 'bo@' } });
    const bo = screen.getByText('bo@example.se').closest('li')!;
    fireEvent.click(within(bo).getByRole('button', { name: 'Släpp in igen' }));
    await waitFor(() => expect(calls).toContain('delete posting_bans b'));
  });

  it("opens an account's own reports to delete one", async () => {
    render(<MemoryRouter><UsersPanel /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('tab', { name: 'Användare (2)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Rapporter (1)' }));
    const row = screen.getByText('anna@example.se').closest('li')!;
    fireEvent.click(await within(row).findByRole('button', { name: 'Ta bort' }));
    await waitFor(() => expect(calls).toEqual(['delete community_reports r1']));
  });

  it('shows the latest comments with their writer and where, and deletes one', async () => {
    render(<MemoryRouter><UsersPanel /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('tab', { name: 'Senaste kommentarer' }));
    expect(screen.getByText('Dumt skrivet här')).toBeInTheDocument();
    expect(screen.getByText('Chatten för Nacka')).toBeInTheDocument();
    expect(screen.getByText('Av anna@example.se (Anna)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ta bort och stäng av' }));
    await waitFor(() => expect(calls).toEqual(['delete incident_comments c1', 'ban posting_bans a']));
    expect(screen.queryByText('Dumt skrivet här')).toBeNull();
  });

  it("opens an account's own comments", async () => {
    render(<MemoryRouter><UsersPanel /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('tab', { name: 'Användare (2)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Kommentarer (2)' }));
    const row = screen.getByText('anna@example.se').closest('li')!;
    expect(await within(row).findByText('Dumt skrivet här')).toBeInTheDocument();
    fireEvent.click(within(row).getByRole('button', { name: 'Ta bort' }));
    await waitFor(() => expect(calls).toEqual(['delete incident_comments c1']));
  });

  it('asks before shutting someone out, and does nothing on no', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    render(<MemoryRouter><UsersPanel /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('tab', { name: 'Användare (2)' }));
    const row = screen.getByText('anna@example.se').closest('li')!;
    fireEvent.click(within(row).getByRole('button', { name: 'Stäng av' }));
    expect(calls).toEqual([]);
  });
});
