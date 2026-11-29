import { describe, it, expect, vi, beforeEach } from 'vitest';
import { TRIAL_DAYS } from '@/components/account/plans';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from '@/hooks/useTheme';
import { BILLING_PORTAL_URL } from '@/components/account/plans';
import type { SubscriptionState } from '@/hooks/useAuth';

const state = vi.hoisted(() => ({
  user: null as null | { id: string; email: string },
  subscription: { subscribed: false, productId: null, subscriptionEnd: null } as SubscriptionState,
  signOut: vi.fn(async () => {}),
  upsert: vi.fn(async (_row: unknown) => ({ error: null })),
  invoke: vi.fn(async (_name: string, _opts?: unknown) => ({ data: { deleted: true }, error: null })),
  native: false,
  blocks: [] as { blocked_id: string }[],
  reportBlocks: [] as { report_id: string; created_at: string }[],
  unblocked: [] as string[],
}));

vi.mock('@/lib/native', () => ({ isNativeApp: () => state.native, canSellPro: () => !state.native }));

vi.mock('@/hooks/useAuth', () => ({ useAuth: () => ({ user: state.user, subscription: state.subscription, signOut: state.signOut }) }));
vi.mock('@/hooks/useSEO', () => ({ useSEO: () => {} }));
vi.mock('@/components/Header', () => ({ default: () => null }));
vi.mock('@/integrations/supabase/client', () => ({
  supabase: {
    from: (table: string) => ({
      select: () => ({
        eq: () => (table === 'user_blocks'
          ? Promise.resolve({ data: state.blocks, error: null })
          : { maybeSingle: async () => ({ data: { display_name: 'Aron' }, error: null }) }),
        in: async () => ({ data: [{ id: 'u2', display_name: 'Bertil' }], error: null }),
      }),
      upsert: (row: unknown) => state.upsert(row),
      delete: () => ({ eq: () => ({ eq: async (_column: string, id: string) => { state.unblocked.push(id); return { error: null }; } }) }),
    }),
    rpc: async (name: string, args?: { _report_id?: string }) => {
      if (name === 'unblock_report_author') state.unblocked.push(args?._report_id ?? '');
      if (name === 'display_names') return { data: [{ id: 'u2', display_name: 'Bertil' }], error: null };
      return { data: name === 'my_report_blocks' ? state.reportBlocks : null, error: null };
    },
    functions: { invoke: (name: string, opts?: unknown) => state.invoke(name, opts) },
  },
}));

const PRO = 'prod_U0dsMg8IZZKY7c';

const renderPage = async () => {
  const { default: Installningar } = await import('./Installningar');
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={['/installningar']}>
        <Routes>
          <Route path="/installningar" element={<Installningar />} />
          <Route path="/" element={<p>Startsidan</p>} />
        </Routes>
      </MemoryRouter>
    </ThemeProvider>,
  );
};

beforeEach(() => {
  state.user = { id: 'u1', email: 'aron@example.se' };
  state.subscription = { subscribed: false, productId: null, subscriptionEnd: null, trialEligible: true };
  state.signOut.mockClear();
  state.upsert.mockClear();
  state.invoke.mockClear();
  state.native = false;
  state.blocks = [];
  state.reportBlocks = [];
  state.unblocked = [];
  localStorage.clear();
});

describe('Profil och inställningar', () => {
  it('shows a free account with its profile and the way to Pro', async () => {
    await renderPage();
    expect(screen.getByText('aron@example.se', { selector: 'p' })).toBeInTheDocument();
    expect(await screen.findByText('Aron')).toBeInTheDocument();
    expect(screen.getAllByText('Gratis').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: new RegExp(`Prova Pro gratis i ${TRIAL_DAYS} dagar`) })).toHaveAttribute('href', '/prisplan');
    expect(screen.getByRole('link', { name: /Kommuner och notiser/ })).toHaveAttribute('href', '/alerts');
    expect(screen.queryByRole('link', { name: /Hantera prenumeration/ })).toBeNull();
  });

  it('lets a Pro member manage the subscription, but not on lifetime Pro', async () => {
    state.subscription = { subscribed: true, productId: PRO, subscriptionEnd: '2026-11-05T00:00:00.000Z' };
    const { unmount } = await renderPage();
    expect(screen.getAllByText('Pro t.o.m. 2026-11-05').length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: /Hantera prenumeration/ })).toHaveAttribute('href', BILLING_PORTAL_URL);
    expect(screen.queryByRole('link', { name: /Uppgradera till Pro/ })).toBeNull();
    unmount();

    state.subscription = { subscribed: true, productId: PRO, subscriptionEnd: 'lifetime' };
    await renderPage();
    expect(screen.getAllByText('Pro livstid').length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: /Hantera prenumeration/ })).toBeNull();
  });

  it('switches between light and dark for the whole app', async () => {
    await renderPage();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: /Ljust/ }));
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(screen.getByRole('radio', { name: /Ljust/ })).toHaveAttribute('aria-checked', 'true');
    expect(localStorage.getItem('crimeradar-theme')).toBe('light');
    fireEvent.click(screen.getByRole('radio', { name: /Mörkt/ }));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('saves a new display name', async () => {
    await renderPage();
    fireEvent.click(await screen.findByRole('button', { name: /Användarnamn/ }));
    fireEvent.change(screen.getByLabelText('Användarnamn'), { target: { value: '  Aron L  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Spara' }));
    await waitFor(() => expect(state.upsert).toHaveBeenCalledWith({ id: 'u1', display_name: 'Aron L' }));
    expect(await screen.findByText('Aron L')).toBeInTheDocument();
  });

  it('signs out and goes to the start page', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: /Logga ut/ }));
    await waitFor(() => expect(screen.getByText('Startsidan')).toBeInTheDocument());
    expect(state.signOut).toHaveBeenCalledTimes(1);
  });

  it('offers sign-in when signed out, and keeps appearance and help', async () => {
    state.user = null;
    await renderPage();
    expect(screen.getByText('Du är inte inloggad')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Logga in' })).toHaveAttribute('href', '/auth');
    expect(screen.queryByRole('button', { name: /Logga ut/ })).toBeNull();
    expect(screen.getByRole('radiogroup', { name: 'Utseende' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Vanliga frågor/ })).toHaveAttribute('href', '/#vanliga-fragor');
  });

  it('sends reviews to Trustpilot, in a new tab', async () => {
    await renderPage();
    const link = screen.getByRole('link', { name: /Betygsätt oss på Trustpilot/ });
    expect(link).toHaveAttribute('href', 'https://se.trustpilot.com/evaluate/crimealert.se');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('in the iPhone app, sends Pro to Apple’s page and never to the payment portal', async () => {
    state.native = true;
    state.subscription = { subscribed: true, productId: PRO, subscriptionEnd: '2026-11-01T00:00:00Z' };
    await renderPage();
    expect(screen.queryByRole('link', { name: /Hantera prenumeration/ })).toBeNull();
    expect(screen.queryByText(/Prova Pro gratis|Uppgradera till Pro/)).toBeNull();
    expect(screen.getByRole('link', { name: /CrimeAlert Pro/ })).toHaveAttribute('href', '/prisplan');
    expect(document.querySelector(`a[href="${BILLING_PORTAL_URL}"]`)).toBeNull();
  });

  it('in the iPhone app, offers Pro to a free account', async () => {
    state.native = true;
    await renderPage();
    expect(screen.getByRole('link', { name: /Skaffa Pro/ })).toHaveAttribute('href', '/prisplan');
  });

  it('deletes the account only after RADERA is typed, then signs out', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: /Radera konto/ }));
    const confirm = await screen.findByRole('button', { name: 'Radera kontot' });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Skriv RADERA/), { target: { value: 'radera' } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(state.invoke).toHaveBeenCalledWith('delete-account', { method: 'POST' }));
    await waitFor(() => expect(state.signOut).toHaveBeenCalled());
    expect(await screen.findByText('Startsidan')).toBeInTheDocument();
  });

  it('lists blocked people, report authors anonymously, and unblocks them', async () => {
    state.blocks = [{ blocked_id: 'u2' }];
    state.reportBlocks = [{ report_id: 'r1', created_at: '2026-10-20T10:00:00Z' }];
    await renderPage();
    expect(await screen.findByText('Bertil')).toBeInTheDocument();
    expect(screen.getByText(/Skribenten av en medborgarrapport/)).toBeInTheDocument();
    const [first, second] = screen.getAllByRole('button', { name: 'Häv' });
    fireEvent.click(first);
    await waitFor(() => expect(screen.queryByText('Bertil')).toBeNull());
    fireEvent.click(second);
    await waitFor(() => expect(screen.queryByText(/Skribenten av en medborgarrapport/)).toBeNull());
    expect(state.unblocked).toEqual(['u2', 'r1']);
    expect(screen.getByText(/Tryck på flaggan/)).toBeInTheDocument();
  });
});
