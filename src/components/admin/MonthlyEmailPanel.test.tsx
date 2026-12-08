import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));

import MonthlyEmailPanel from './MonthlyEmailPanel';

const plain = (s: string | null) => (s ?? '').replace(/[\u00a0\u202f]/g, ' ');
const count = { month: '2026-11', recipients: 344, done: 200, pro: 10, withKommun: 68, queued: false, perDay: 60, days: 6 };

describe('MonthlyEmailPanel', () => {
  beforeEach(() => invoke.mockReset());
  afterEach(() => vi.restoreAllMocks());

  it('shows how many will get the month, and sends the test to the admin', async () => {
    invoke.mockResolvedValueOnce({ data: count, error: null });
    render(<MonthlyEmailPanel />);
    await waitFor(() => expect(plain(document.body.textContent)).toContain('November 2026: 344 konton har inte fått mejlet än (10 med Pro, 276 utan kommun). 200 har redan fått det.'));
    expect(invoke).toHaveBeenCalledWith('lifecycle-emails', { body: { monthly: { count: true } } });

    invoke.mockResolvedValueOnce({ data: { sent: 3, to: 'admin@test.se', kommun: 'Lund' }, error: null });
    fireEvent.click(screen.getByRole('button', { name: /Skicka testmejl till mig/ }));
    expect(await screen.findByText(/3 av 3 testmejl skickade/)).toBeInTheDocument();
    expect(invoke).toHaveBeenLastCalledWith('lifecycle-emails', { body: { monthly: { preview: true, month: '2026-11' } } });
  });

  it('puts the month in line after a yes, and can stop it', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    invoke
      .mockResolvedValueOnce({ data: count, error: null })
      .mockResolvedValueOnce({ data: { month: '2026-11', queued: true, sent: 50 }, error: null })
      .mockResolvedValueOnce({ data: { ...count, recipients: 294, done: 250, queued: true, days: 5 }, error: null });
    render(<MonthlyEmailPanel />);
    const button = await screen.findByRole('button', { name: /Skicka till alla/ });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(plain(confirm.mock.calls[0][0] as string)).toContain('november 2026 till 344 konton? Det går ut av sig självt, högst 60 om dagen, så det tar ungefär 6 dagar.');
    expect(invoke).toHaveBeenCalledWith('lifecycle-emails', { body: { monthly: { start: true, month: '2026-11' } } });
    await waitFor(() => expect(plain(screen.getByRole('status').textContent)).toBe('Startat. 50 mejl skickade nu, resten går ut av sig självt.'));
    await waitFor(() => expect(plain(document.body.textContent)).toContain('Utskicket pågår: högst 60 om dagen'));

    invoke.mockResolvedValueOnce({ data: { stopped: true }, error: null }).mockResolvedValueOnce({ data: count, error: null });
    fireEvent.click(screen.getByRole('button', { name: /Stoppa utskicket/ }));
    expect(await screen.findByText(/Utskicket är stoppat/)).toBeInTheDocument();
    expect(invoke).toHaveBeenCalledWith('lifecycle-emails', { body: { monthly: { stop: true } } });
  });

  it('does nothing without a yes', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    invoke.mockResolvedValueOnce({ data: count, error: null });
    render(<MonthlyEmailPanel />);
    const button = await screen.findByRole('button', { name: /Skicka till alla/ });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('says so when the function is not there', async () => {
    invoke.mockResolvedValueOnce({ data: null, error: { message: 'not found' } });
    render(<MonthlyEmailPanel />);
    expect(await screen.findByText(/Är den deployad/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Skicka till alla/ })).toBeDisabled();
  });
});
