import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const rpc = vi.fn();
let admin = false;
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock('@/hooks/useIsAdmin', () => ({ useIsAdmin: () => admin }));
vi.mock('@/hooks/usePremiumInterest', () => ({ usePremiumInterest: () => ({ signedIn: true, joined: false, join: vi.fn(), busy: false, error: null }) }));

import KommunReportedCrimes from './KommunReportedCrimes';
import MonthReportedCrimes from './MonthReportedCrimes';

const week = (category: string, reports: number, previous: number) =>
  ({ week_from: '2026-11-24', week_to: '2026-11-30', category, reports, previous, riket: reports * 50 });
const weekRows = [week('Stöld', 40, 30), week('Inbrott', 12, 12), week('Bedrägeri', 9, 10), week('Narkotika', 5, 2), week('Rån', 1, 0)];
const details = [
  { list_date: '2026-11-24', category: 'Inbrott', crime: 'Inbrottsstöld, fullbordat, i villa/radhus', reports: 7 },
  { list_date: '2026-11-30', category: 'Inbrott', crime: 'Stöld genom inbrott från källare, vind', reports: 5 },
];

const show = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('Anmälda brott on the kommun pages', () => {
  beforeEach(() => {
    admin = false;
    rpc.mockReset();
    rpc.mockImplementation((name: string) => Promise.resolve({
      data: name === 'kommun_reported_week' ? weekRows : name === 'kommun_reported_month'
        ? [{ category: 'Stöld', reports: 120, previous: 100, lists: 21, previous_lists: 22 }]
        : details,
      error: null,
    }));
  });

  it('shows everyone the newest week and the three commonest groups, and Premium as coming', async () => {
    show(<KommunReportedCrimes kommun="Lund" />);
    expect(await screen.findByText('Anmälda brott i Lund')).toBeInTheDocument();
    expect(screen.getByText('67')).toBeInTheDocument();
    expect(screen.getByText('+24 %')).toBeInTheDocument();
    expect(screen.getByText(/registrerade 24–30 nov/)).toBeInTheDocument();
    expect(screen.getByText('Bedrägeri')).toBeInTheDocument();
    expect(screen.queryByText('Narkotika')).not.toBeInTheDocument();
    expect(screen.getByText(/alla 5 typer av brott/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Anmäl intresse/ })).toBeInTheDocument();
    expect(rpc).not.toHaveBeenCalledWith('reported_crime_details', expect.anything());
  });

  it('lets the admin see what Premium will show: the crime codes', async () => {
    admin = true;
    show(<KommunReportedCrimes kommun="Lund" />);
    expect(await screen.findByText('Inbrottsstöld, fullbordat, i villa/radhus')).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('reported_crime_details', { _kommun: 'Lund', _from: '2026-10-12', _to: '2026-11-30' });
    expect(screen.queryByRole('button', { name: /Anmäl intresse/ })).not.toBeInTheDocument();
  });

  it('shows nothing before any lists are uploaded', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'function not found' } });
    const { container } = show(<KommunReportedCrimes kommun="Lund" />);
    await vi.waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it('adds the month to the monthly report, with what it rests on', async () => {
    show(<MonthReportedCrimes kommun="Lund" month="2026-11" />);
    expect(await screen.findByText(/Bygger på Polisens listor över anmälda brott, 21 dagar/)).toBeInTheDocument();
    expect(screen.getByText('+20 %')).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('kommun_reported_month', { _kommun: 'Lund', _month: '2026-11-01' });
  });
});
