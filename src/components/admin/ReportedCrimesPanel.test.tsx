import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { strToU8, zipSync } from 'fflate';

const rpc = vi.fn();
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));

import { rpcAnswer } from '@/test/rpcAnswer';
import ReportedCrimesPanel from './ReportedCrimesPanel';

/** A monthly file from Polisen with inline strings: two crimes in Malmö on 4 November */
function monthFile(): File {
  const cells = (r: number, values: string[]) => values.map((v, j) => `<c r="${String.fromCharCode(65 + j)}${r}" t="inlineStr"><is><t>${v}</t></is></c>`).join('');
  const rows = [
    ['Län', 'Kommun', 'Deso', 'Brottskod kod/text', 'Inskrivningsdatum', 'Antal brott'],
    ['Skåne', 'Malmö', '1280C1010', '9801 Inbrottsstöld, fullbordat, i villa/radhus', '46330', '2'],
  ].map((r, i) => `<row r="${i + 1}">${cells(i + 1, r)}</row>`).join('');
  const xml = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows}</sheetData></worksheet>`;
  const bytes = zipSync({ 'xl/worksheets/sheet1.xml': new Uint8Array(strToU8(xml)) });
  const file = new File([bytes], 'Ärendehantering_261208.xlsx');
  // jsdom's File has no arrayBuffer
  Object.defineProperty(file, 'arrayBuffer', { value: () => Promise.resolve(bytes.buffer) });
  return file;
}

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
    rpc.mockImplementation((name: string) => rpcAnswer({ data: name === 'reported_crime_lists' ? lists : stats, error: null }));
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
    rpc.mockImplementation(() => rpcAnswer({ data: null, error: { message: 'function not found' } }));
    render(<ReportedCrimesPanel />);
    expect(await screen.findByText('Kör migreringen för dygnslistorna först.')).toBeInTheDocument();
  });

  it('uploads Polisen\'s monthly file for its whole month, after asking', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { container } = render(<ReportedCrimesPanel />);
    await screen.findByText('1 075');
    fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [monthFile()] } });
    expect(await screen.findByText(/Klart: .*2 brott, med områden/)).toBeInTheDocument();
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('Polisens månadsfil: 2 brott'));
    expect(rpc).toHaveBeenCalledWith('import_reported_month', {
      _from: '2026-11-01', _to: '2026-11-30', _replace: true,
      _rows: [{ d: '2026-11-04', crime: '9801 Inbrottsstöld, fullbordat, i villa/radhus', category: 'Inbrott', lan: 'Skåne', kommun: 'Malmö', deso: '1280C1010', reports: 2, dated: 0, late: 0 }],
    });
    confirm.mockRestore();
  });
});
