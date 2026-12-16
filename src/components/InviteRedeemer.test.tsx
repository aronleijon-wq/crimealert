import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

type User = { id: string; email_confirmed_at: string | null; user_metadata: Record<string, unknown> };
const state = { user: null as User | null, redeem: 'ok' };
const redeemInvite = vi.fn(async (_code: string) => state.redeem);
const keepInviteOnAccount = vi.fn(async (_code: string | null) => {});
vi.mock('@/integrations/supabase/client', () => ({ supabase: {} }));
vi.mock('@/hooks/use-toast', () => ({ toast: vi.fn() }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: state.user }) }));
vi.mock('@/lib/invite', async (actual) => ({
  ...(await actual<typeof import('@/lib/invite')>()),
  redeemInvite: (code: string) => redeemInvite(code),
  keepInviteOnAccount: (code: string | null) => keepInviteOnAccount(code),
}));

const { default: InviteRedeemer } = await import('./InviteRedeemer');
const { pendingInvite, rememberInvite } = await import('@/lib/invite');
const show = () => render(<MemoryRouter initialEntries={['/karta']}><InviteRedeemer /></MemoryRouter>);
const user = (over: Partial<User> = {}): User => ({ id: 'u1', email_confirmed_at: '2026-12-16T10:00:00Z', user_metadata: {}, ...over });

beforeEach(() => { state.user = null; state.redeem = 'ok'; redeemInvite.mockClear(); keepInviteOnAccount.mockClear(); });
afterEach(() => localStorage.clear());

describe('using a friend’s code', () => {
  it('uses the code kept on the account, also where the link was never opened', async () => {
    state.user = user({ user_metadata: { invite_code: 'K7QM2XPA' } });
    show();
    await waitFor(() => expect(redeemInvite).toHaveBeenCalledWith('K7QM2XPA'));
    // Used: taken off the account
    await waitFor(() => expect(keepInviteOnAccount).toHaveBeenCalledWith(null));
  });

  it('keeps a code from this device on the account while the e-mail is not confirmed', async () => {
    rememberInvite('K7QM2XPA');
    state.user = user({ email_confirmed_at: null });
    state.redeem = 'unconfirmed';
    show();
    await waitFor(() => expect(keepInviteOnAccount).toHaveBeenCalledWith('K7QM2XPA'));
    expect(pendingInvite()).toBe('K7QM2XPA');
  });

  it('forgets the code once it is used', async () => {
    rememberInvite('K7QM2XPA');
    state.user = user();
    show();
    await waitFor(() => expect(redeemInvite).toHaveBeenCalledWith('K7QM2XPA'));
    await waitFor(() => expect(pendingInvite()).toBeNull());
  });

  it('does nothing without a code', () => {
    state.user = user();
    show();
    expect(redeemInvite).not.toHaveBeenCalled();
  });
});
