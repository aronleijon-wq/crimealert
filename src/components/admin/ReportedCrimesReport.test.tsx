import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';

const rpc = vi.fn();
const download = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock('@/lib/reportedCrimeRpc', async (original) => ({ ...(await original<object>()), downloadText: (...a: unknown[]) => download(...a) }));

import { rpcAnswer } from '@/test/rpcAnswer';
import ReportedCrimesReport from './ReportedCrimesReport';

describe('ReportedCrimesReport', () => {
  it('builds a report for one municipality and period and downloads it as CSV', async () => {
    rpc.mockImplementation(() => rpcAnswer({ data: [
      { list_date: '2026-11-24', category: 'Inbrott', crime: 'Inbrottsstöld, fullbordat, i villa/radhus', reports: 7 },
      { list_date: '2026-11-25', category: 'Stöld', crime: 'Stöld, utan inbrott, annan stöld', reports: 3 },
    ], error: null }));
    render(<ReportedCrimesReport first="2026-11-23" last="2026-11-30" />);
    const button = screen.getByRole('button', { name: /Visa rapport/ });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByPlaceholderText('Till exempel Lund'), { target: { value: 'Lund' } });
    fireEvent.click(button);
    expect(await screen.findByText(/10 anmälda brott på 2 dagar/)).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('reported_crime_details', { _kommun: 'Lund', _from: '2026-11-23', _to: '2026-11-30' });
    fireEvent.click(screen.getByRole('button', { name: /Ladda ner CSV/ }));
    expect(download).toHaveBeenCalledWith(expect.stringContaining('"Lund";2026-11-24;"Inbrott"'), 'anmalda-brott-lund-2026-11-23-2026-11-30.csv');

    // A report for a property company, opened in a new window to save as PDF
    const page = { document: { write: vi.fn(), close: vi.fn() } };
    const open = vi.spyOn(window, 'open').mockReturnValue(page as unknown as Window);
    fireEvent.change(screen.getByLabelText(/Rapport för/), { target: { value: 'fastighet' } });
    fireEvent.change(screen.getByPlaceholderText('Till exempel Bostadsbolaget AB'), { target: { value: 'Lunds Bostäder' } });
    fireEvent.click(screen.getByRole('button', { name: /Skapa rapport/ }));
    expect(open).toHaveBeenCalled();
    expect(page.document.write).toHaveBeenCalledWith(expect.stringContaining('Till Lunds Bostäder'));
    open.mockRestore();
  });
});
