import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));

import MonthlyEmailPanel from './MonthlyEmailPanel';

const plain = (s: string | null) => (s ?? '').replace(/[\u00a0\u202f]/g, ' ');
const count = { month: '2026-11', recipients: 2500, done: 0, pro: 40, withKommun: 2100 };

describe('MonthlyEmailPanel', () => {
  beforeEach(() => invoke.mockReset());
  afterEach(() => vi.restoreAllMocks());

  it('shows how many will get the month, and sends the test to the admin', async () => {
    invoke.mockResolvedValueOnce({ data: count, error: null });
    render(<MonthlyEmailPanel />);
    await waitFor(() => expect(plain(document.body.textContent)).toContain('November 2026: 2 500 konton har inte fått mejlet än (40 med Pro, 400 utan kommun).'));
    expect(invoke).toHaveBeenCalledWith('lifecycle-emails', { body: { monthly: { count: true } } });

    invoke.mockResolvedValueOnce({ data: { sent: 3, to: 'admin@test.se', kommun: 'Lund' }, error: null });
    fireEvent.click(screen.getByRole('button', { name: /Skicka testmejl till mig/ }));
    expect(await screen.findByText(/3 av 3 testmejl skickade/)).toBeInTheDocument();
    expect(invoke).toHaveBeenLastCalledWith('lifecycle-emails', { body: { monthly: { preview: true, month: '2026-11' } } });
  });

  it('sends to everyone in rounds until nobody is left, after a yes', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    invoke
      .mockResolvedValueOnce({ data: count, error: null })
      .mockResolvedValueOnce({ data: { month: '2026-11', sent: 1500, failed: 0, left: 1000, done: 1500 }, error: null })
      .mockResolvedValueOnce({ data: { month: '2026-11', sent: 1000, failed: 0, left: 0, done: 2500 }, error: null })
      .mockResolvedValueOnce({ data: { ...count, recipients: 0, done: 2500 }, error: null });
    render(<MonthlyEmailPanel />);
    const button = await screen.findByRole('button', { name: /Skicka till alla/ });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(plain(screen.getByRole('status').textContent)).toBe('Klart. 2 500 mejl skickade.'));
    expect(plain(confirm.mock.calls[0][0] as string)).toContain('november 2026 till 2 500 konton');
    expect(invoke.mock.calls.filter(([, o]) => o.body.monthly.send)).toHaveLength(2);
  });

  it('stops when Resend takes nothing, and says a new try only sends to the rest', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    invoke
      .mockResolvedValueOnce({ data: count, error: null })
      .mockResolvedValueOnce({ data: { month: '2026-11', sent: 0, failed: 100, left: 2500, done: 0 }, error: null })
      .mockResolvedValue({ data: count, error: null });
    render(<MonthlyEmailPanel />);
    const button = await screen.findByRole('button', { name: /Skicka till alla/ });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Resend tog inte emot mejlen'));
    expect(screen.getByRole('status')).toHaveTextContent('bara till dem som inte fått mejlet');
  });

  it('says so when the function is not there', async () => {
    invoke.mockResolvedValueOnce({ data: null, error: { message: 'not found' } });
    render(<MonthlyEmailPanel />);
    expect(await screen.findByText(/Är den deployad/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Skicka till alla/ })).toBeDisabled();
  });
});
