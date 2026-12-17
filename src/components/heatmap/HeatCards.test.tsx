import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const access = { pro: false };
const rpc = vi.fn();
vi.mock('@/hooks/useReportedCrimes', () => ({ useCanSeeReported: () => access.pro }));
vi.mock('@/hooks/useProOffer', () => ({ useProOffer: () => ({ canBuy: true, trial: true, cta: 'Prova Pro gratis i 7 dagar', note: '' }) }));
vi.mock('@/lib/reportedCrimeRpc', () => ({ reportedRpc: (...a: unknown[]) => rpc(...a) }));
vi.mock('@/lib/crimeAreas', () => ({ loadAreaNames: () => Promise.resolve((d: string) => (d.startsWith('0180') ? { id: 'r1', name: 'Södermalm' } : null)) }));

const { HeatLegend, HeatPick } = await import('./HeatCards');

const cell = { x: 0.55, y: 0.29, reports: 162, desos: ['0180C1010', '0180C1020'] };
const reports = { '0180C1010': 100, '0180C1020': 62 };

beforeEach(() => { access.pro = false; rpc.mockReset(); });

describe('the Värmekarta’s cards', () => {
  it('shows what the colours mean, as the zoom has it', () => {
    render(<HeatLegend tier={{ max: 1000, steps: [1000, 500, 300, 200, 100], level: 'Sverige' }} month="2026-11-01" loading={false} failed={false} variant="web" />);
    expect(screen.getByText('november 2026')).toBeInTheDocument();
    expect(screen.getByText('1 000+')).toBeInTheDocument();
    expect(screen.getByText('100')).toBeInTheDocument();
    expect(screen.getByText(/Zooma in för att se enskilda områden/)).toBeInTheDocument();
  });

  it('gives everyone the number, and which crimes only with Pro', async () => {
    render(<MemoryRouter><HeatPick cell={cell} month="2026-11-01" reports={reports} onClose={vi.fn()} variant="app" /></MemoryRouter>);
    expect(screen.getByText('162')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Södermalm, Stockholm' })).toBeInTheDocument());
    expect(screen.getByText('Vilka brott det är ingår i Pro')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Prova Pro gratis i 7 dagar' })).toHaveAttribute('href', '/prisplan');
    // The database is never asked which crimes for someone without Pro
    expect(rpc).not.toHaveBeenCalled();
  });

  it('lists the crimes for Pro, largest first, the rest as one', async () => {
    access.pro = true;
    rpc.mockResolvedValue({ data: [['Stöld', 60], ['Våld', 30], ['Inbrott', 20], ['Bedrägeri', 14], ['Skadegörelse', 12], ['Narkotika', 10], ['Trafikbrott', 9], ['Rån', 6]].map(([category, n]) => ({ category, reports: n })), error: null });
    render(<MemoryRouter><HeatPick cell={cell} month="2026-11-01" reports={reports} onClose={vi.fn()} variant="web" /></MemoryRouter>);
    expect(await screen.findByText('Stöld')).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('heatmap_areas', { _desos: cell.desos, _month: '2026-11-01' });
    expect(screen.getByText('Övriga')).toBeInTheDocument();
    expect(screen.getByText('15', { selector: 'span' })).toBeInTheDocument();
    expect(screen.queryByText('Rån')).toBeNull();
    expect(screen.queryByText(/ingår i Pro/)).toBeNull();
  });
});
