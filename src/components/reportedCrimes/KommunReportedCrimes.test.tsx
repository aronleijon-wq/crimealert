import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const rpc = vi.fn();
const access = { pro: false, admin: false };
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock('@/hooks/useIsAdmin', () => ({ useIsAdmin: () => access.admin }));
vi.mock('@/hooks/useIsPremium', () => ({ useIsPremium: () => ({ isPremium: access.pro, isLoggedIn: access.pro }) }));
vi.mock('@/hooks/useTrialOffer', () => ({ useTrialOffer: () => false }));

import { resetReportedCache } from '@/hooks/useReportedCrimes';
import KommunReportedCrimes from './KommunReportedCrimes';
import MonthReportedCrimes from './MonthReportedCrimes';
import ReportedCrimesDeep from './ReportedCrimesDeep';

const months = [
  { month: '2026-11-01', days: 30, first_day: '2026-11-01', last_day: '2026-11-30' },
  { month: '2026-10-01', days: 31, first_day: '2026-10-01', last_day: '2026-10-31' },
];
const kommuner = [
  { kommun: 'Lund', reports: 1200, previous: 1000, categories: { Stöld: 500, Inbrott: 120, Bedrägeri: 200, Övrigt: 380 } },
  { kommun: 'Malmö', reports: 4000, previous: 4100, categories: { Stöld: 1500, Våld: 600, Inbrott: 200, Övrigt: 1700 } },
  { kommun: 'Bjurholm', reports: 4, previous: 3, categories: { Stöld: 4 } },
];
const answers: Record<string, unknown> = {
  reported_crime_months: months,
  reported_month_kommuner: kommuner,
  reported_crime_areas: [],
  reported_crime_details: [{ list_date: '2026-11-03', category: 'Inbrott', crime: 'Inbrottsstöld, fullbordat, i villa/radhus', reports: 7 }],
};

const show = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('All reported crimes, for Pro', () => {
  beforeEach(() => {
    Object.assign(access, { pro: false, admin: false });
    resetReportedCache();
    rpc.mockReset();
    rpc.mockImplementation((name: string) => Promise.resolve({ data: answers[name] ?? null, error: null }));
  });

  it('shows a free visitor that the reported crimes exist, with no numbers and without asking the database for them', async () => {
    show(<KommunReportedCrimes kommun="Lund" />);
    expect(await screen.findByText('Ingår i Pro')).toBeInTheDocument();
    expect(screen.getByText(/Senast med november 2026/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Uppgradera till Pro/ })).toHaveAttribute('href', '/prisplan');
    expect(screen.queryByText('1 200')).not.toBeInTheDocument();
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('reported_crime_months', undefined);
  });

  it('shows Pro the newest month: change, rate against the country, rank and every group', async () => {
    access.pro = true;
    show(<KommunReportedCrimes kommun="Lund" />);
    expect(await screen.findByText('1 200')).toBeInTheDocument();
    expect(screen.getByText('+20 %')).toBeInTheDocument();
    expect(screen.getByText(/Plats 2 av 2 kommuner/)).toBeInTheDocument();
    expect(screen.getByText('Bedrägeri')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Jämför med alla kommuner/ })).toHaveAttribute('href', '/djupanalys?kommun=Lund');
    expect(rpc).toHaveBeenCalledWith('reported_month_kommuner', { _month: '2026-11-01' });
    expect(screen.queryByText('Ingår i Pro')).not.toBeInTheDocument();
  });

  it('opens Polisen\'s crime codes when asked', async () => {
    access.admin = true;
    show(<KommunReportedCrimes kommun="Lund" />);
    const codes = await screen.findByText('Visa Polisens brottskoder');
    const details = codes.closest('details')!;
    details.open = true;
    fireEvent(details, new Event('toggle'));
    expect(await screen.findByText('Inbrottsstöld, fullbordat, i villa/radhus')).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('reported_crime_details', { _kommun: 'Lund', _from: '2026-11-01', _to: '2026-11-30' });
  });

  it('shows nothing before any month is uploaded, and nothing in a monthly report without its month', async () => {
    answers.reported_crime_months = [];
    const { container } = show(<KommunReportedCrimes kommun="Lund" />);
    await vi.waitFor(() => expect(rpc).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    answers.reported_crime_months = months;
    resetReportedCache();
    const report = show(<MonthReportedCrimes kommun="Lund" month="2026-08" />);
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    expect(report.container).toBeEmptyDOMElement();
  });

  it('ranks the municipalities in Djupanalys, per group too, and picks one', async () => {
    access.pro = true;
    const pick = vi.fn();
    show(<ReportedCrimesDeep kommun={null} onSelectKommun={pick} />);
    const ranked = () => screen.queryAllByRole('listitem').map((li) => li.textContent?.match(/^\d+([A-ZÅÄÖ][a-zåäö-]+?)(mest|\d)/)?.[1]);
    await vi.waitFor(() => expect(ranked()).toEqual(['Malmö', 'Lund']));
    fireEvent.click(screen.getByRole('button', { name: 'Inbrott' }));
    expect(ranked()).toEqual(['Lund', 'Malmö']);
    fireEvent.click(screen.getByRole('button', { name: 'Alla brott' }));
    expect(screen.getAllByText('mycket bedrägeri')).toHaveLength(1);
    fireEvent.click(screen.getAllByRole('button').find((b) => /^\d+Lund/.test(b.textContent ?? ''))!);
    expect(pick).toHaveBeenCalledWith('Lund');
  });
});
