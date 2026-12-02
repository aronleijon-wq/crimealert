import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const invoke = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { functions: { invoke: (...a: unknown[]) => invoke(...a) } } }));

import DailyStatsPanel from './DailyStatsPanel';

const day = (d: string, o: object = {}) => ({ day: d, newUsers: 0, newTrials: 0, newPaying: 0, cancellations: 0, cancelledTrials: 0, paying: 0, trials: 0, mrr: 0, ...o });
const answer = {
  generated_at: '2026-12-02T09:00:00Z',
  notes: ['Stripe-nyckeln saknas.'],
  days: [
    day('2026-12-01', { newUsers: 3, newTrials: 1, cancellations: 1, cancelledTrials: 1, paying: 4, trials: 2, mrr: 76 }),
    day('2026-12-02', { newUsers: 2, newPaying: 1, paying: 5, trials: 1, mrr: 1295 }),
  ],
};

describe('DailyStatsPanel', () => {
  beforeEach(() => invoke.mockReset());

  it('shows the numbers per day, newest first, with the sums', async () => {
    invoke.mockResolvedValue({ data: answer, error: null });
    render(<DailyStatsPanel />);
    expect(await screen.findByText('Summa 30 dagar')).toBeInTheDocument();
    expect(invoke).toHaveBeenCalledWith('admin-stats', { body: { days: 30 } });
    const rows = screen.getAllByRole('row');
    expect(rows[2]).toHaveTextContent('2 dec');
    expect(rows[2]).toHaveTextContent('1 295 kr');
    expect(rows[3]).toHaveTextContent('(1 i prov)');
    // The sum of new accounts
    expect(rows[1]).toHaveTextContent('5');
    expect(screen.getByText('Stripe-nyckeln saknas.')).toBeInTheDocument();
  });

  it('asks for another range and sends the Monday report on request', async () => {
    invoke.mockResolvedValue({ data: answer, error: null });
    render(<DailyStatsPanel />);
    await screen.findByText('Summa 30 dagar');
    fireEvent.click(screen.getByRole('button', { name: '90 dagar' }));
    await waitFor(() => expect(invoke).toHaveBeenCalledWith('admin-stats', { body: { days: 90 } }));
    invoke.mockResolvedValue({ data: { sent: true }, error: null });
    fireEvent.click(screen.getByRole('button', { name: /Skicka veckorapporten nu/ }));
    expect(await screen.findByText('Veckorapporten är skickad.')).toBeInTheDocument();
    expect(invoke).toHaveBeenCalledWith('admin-stats', { body: { mode: 'weekly', test: true } });
  });

  it('says so when the function is missing', async () => {
    invoke.mockResolvedValue({ data: null, error: new Error('404') });
    render(<DailyStatsPanel />);
    expect(await screen.findByText(/admin-stats deployad/)).toBeInTheDocument();
  });
});
