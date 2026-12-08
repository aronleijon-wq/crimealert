import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const auth: { user: { id: string } | null } = { user: null };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));
const upsert = vi.fn(async () => ({ error: null }));
let saved = false;
vi.mock('@/integrations/supabase/client', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: saved ? { user_id: 'u1' } : null }) }) }), upsert }) },
}));

const { default: PremiumTeaser } = await import('./PremiumTeaser');
const { PREMIUM_FEATURE_TEXTS } = await import('../../../supabase/functions/_shared/planFacts');
const show = () => render(<MemoryRouter><PremiumTeaser /></MemoryRouter>);

beforeEach(() => { auth.user = null; saved = false; upsert.mockClear(); });

describe('Premium, coming', () => {
  it('says what Premium adds, the address analysis first, and asks those signed out to make an account', () => {
    show();
    expect(screen.getByRole('heading', { name: 'Premium' })).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent(/runt din adress/);
    expect(screen.getAllByRole('listitem')).toHaveLength(PREMIUM_FEATURE_TEXTS.length);
    expect(screen.getByRole('link', { name: /Skapa konto och anmäl intresse/ })).toHaveAttribute('href', expect.stringContaining('/auth?mode=signup'));
  });

  it('signs an account up once, and says so', async () => {
    auth.user = { id: 'u1' };
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Anmäl intresse' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Du står på listan'));
    expect(upsert).toHaveBeenCalledWith({ user_id: 'u1' }, { onConflict: 'user_id', ignoreDuplicates: true });
  });

  it('remembers that the account is on the list', async () => {
    auth.user = { id: 'u1' };
    saved = true;
    show();
    expect(await screen.findByRole('status')).toHaveTextContent('Du står på listan');
    expect(screen.queryByRole('button', { name: 'Anmäl intresse' })).toBeNull();
  });
});
