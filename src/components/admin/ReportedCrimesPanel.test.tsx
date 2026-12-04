import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';

const rpc = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import ReportedCrimesPanel from './ReportedCrimesPanel';

const lists = [{ list_date: '2026-11-27', reports: 4691 }, { list_date: '2026-11-23', reports: 6798 }];
const stats = [
  { kommun: 'Stockholm', category: 'Inbrott', reports: 95 },
  { kommun: 'Stockholm', category: 'Stöld', reports: 400 },
  { kommun: 'Göteborg', category: 'Inbrott', reports: 50 },
  { kommun: 'Göteborg', category: 'Stöld', reports: 500 },
  { kommun: null, category: 'Stöld', reports: 30 },
];

describe('ReportedCrimesPanel', () => {
  beforeEach(() => {
    rpc.mockReset();
    rpc.mockImplementation((name: string) => Promise.resolve({ data: name === 'reported_crime_lists' ? lists : stats, error: null }));
  });

  it('sums the uploaded lists and ranks the municipalities, per type when one is picked', async () => {
    render(<ReportedCrimesPanel />);
    expect(await screen.findByText('1 075')).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('reported_crime_stats', { _from: '2026-11-23', _to: '2026-11-27' });
    const top = () => within(screen.getByText(/Flest anmälningar/).parentElement!).getAllByRole('row').slice(1).map((r) => r.textContent);
    expect(top()).toEqual(['Göteborg550', 'Stockholm495']);
    fireEvent.click(screen.getByText('Inbrott'));
    expect(top()).toEqual(['Stockholm95', 'Göteborg50']);
  });

  it('asks for the migration when the functions are missing', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'function not found' } });
    render(<ReportedCrimesPanel />);
    expect(await screen.findByText('Kör migreringen för dygnslistorna först.')).toBeInTheDocument();
  });
});
