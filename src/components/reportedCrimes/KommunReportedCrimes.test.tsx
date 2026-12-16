import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

const rpc = vi.fn();
const access = { pro: false, admin: false };
vi.mock('@/integrations/supabase/client', () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock('@/hooks/useIsAdmin', () => ({ useIsAdmin: () => access.admin }));
vi.mock('@/hooks/useIsPremium', () => ({ useIsPremium: () => ({ isPremium: access.pro, isLoggedIn: access.pro }) }));
vi.mock('@/hooks/useTrialOffer', () => ({ useTrialOffer: () => false }));

import { resetReportedCache } from '@/hooks/useReportedCrimes';
import { rpcAnswer } from '@/test/rpcAnswer';
import KommunReportedCrimes from './KommunReportedCrimes';
import MonthReportedCrimes from './MonthReportedCrimes';
import ReportedCrimesDeep from './ReportedCrimesDeep';

const months = [
  { month: '2026-11-01', days: 30, first_day: '2026-11-01', last_day: '2026-11-30' },
  { month: '2026-10-01', days: 31, first_day: '2026-10-01', last_day: '2026-10-31' },
];
const kommuner = [
  { kommun: 'Lund', reports: 1200, previous: 1000, categories: { Stöld: 500, Inbrott: 120, Bedrägeri: 200, Övrigt: 380 }, previous_categories: { Stöld: 400, Inbrott: 100, Bedrägeri: 150, Övrigt: 350 } },
  { kommun: 'Malmö', reports: 4000, previous: 4100, categories: { Stöld: 1500, Våld: 600, Inbrott: 200, Övrigt: 1700 }, previous_categories: { Stöld: 1550, Våld: 600, Inbrott: 250, Övrigt: 1700 } },
  // Without the newer columns, as before the database is updated
  { kommun: 'Bjurholm', reports: 4, previous: 3, categories: { Stöld: 4 } },
];
const series = [
  { month: '2026-10-01', category: 'Stöld', reports: 1950 },
  { month: '2026-10-01', category: 'Inbrott', reports: 350 },
  { month: '2026-11-01', category: 'Stöld', reports: 2004 },
  { month: '2026-11-01', category: 'Inbrott', reports: 320 },
];
const answers: Record<string, unknown> = {
  reported_crime_months: months,
  reported_month_kommuner: kommuner,
  reported_crime_areas: [],
  reported_crime_series: series,
  reported_crime_details: [
    { list_date: '2026-11-03', category: 'Inbrott', crime: '9801 Inbrottsstöld, fullbordat, i villa/radhus', reports: 7 },
    { list_date: '2026-11-03', category: 'Övrigt', crime: '4801 Hemfridsbrott', reports: 3 },
    { list_date: '2026-11-04', category: 'Övrigt', crime: '4801 Hemfridsbrott', reports: 2 },
    { list_date: '2026-11-04', category: 'Övrigt', crime: '0899', reports: 4 },
    { list_date: '2026-11-05', category: 'Övrigt', crime: '9302 Djurplågeri', reports: 1 },
  ],
};

const show = (ui: React.ReactElement) => render(<MemoryRouter>{ui}</MemoryRouter>);

describe('All reported crimes, for Pro', () => {
  beforeEach(() => {
    Object.assign(access, { pro: false, admin: false });
    resetReportedCache();
    rpc.mockReset();
    rpc.mockImplementation((name: string) => rpcAnswer({ data: answers[name] ?? null, error: null }));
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
    // Per day: 1 200 in 30 days of November against 1 000 in 31 of October
    expect(screen.getAllByText('+24 %')).toHaveLength(2);
    // Far more than the country's −1 %, so it is a finding of its own
    expect(screen.getByText('Anmälningarna ökade i Lund, mer än i riket')).toBeInTheDocument();
    expect(screen.getByText(/november har 30 dagar och oktober 31/)).toBeInTheDocument();
    expect(screen.getByText(/Plats 2 av 2 kommuner/)).toBeInTheDocument();
    expect(screen.getByText('Bedrägeri')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Jämför med alla kommuner/ })).toHaveAttribute('href', '/anmalda-brott?kommun=Lund');
    expect(rpc).toHaveBeenCalledWith('reported_month_kommuner', { _month: '2026-11-01' });
    expect(screen.queryByText('Ingår i Pro')).not.toBeInTheDocument();
  });

  it('opens a group, Övrigt too, to show Polisen\'s headings in it, fetched only then', async () => {
    access.admin = true;
    show(<KommunReportedCrimes kommun="Lund" />);
    const other = await screen.findByRole('button', { name: /^Övrigt/ });
    expect(other).toHaveAttribute('aria-expanded', 'false');
    expect(rpc).not.toHaveBeenCalledWith('reported_crime_details', expect.anything());
    fireEvent.click(other);
    expect(other).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByText(/Brott som inte hör till någon av de andra grupperna/)).toBeInTheDocument();
    // Without the code number, the same heading once, and a bare number as unclear, last
    const list = screen.getByText('Hemfridsbrott').closest('ul')!;
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Hemfridsbrott5', 'Djurplågeri1', 'Otydligt4']);
    expect(rpc).toHaveBeenCalledWith('reported_crime_details', { _kommun: 'Lund', _from: '2026-11-01', _to: '2026-11-30' });

    fireEvent.click(screen.getByRole('button', { name: /^Inbrott/ }));
    expect(screen.getByText('Inbrottsstöld, fullbordat, i villa/radhus')).toBeInTheDocument();
    expect(screen.queryByText('Hemfridsbrott')).toBeNull();
  });

  it('opens an area to show what is most common there, against the rest of the kommun', async () => {
    access.admin = true;
    answers.reported_crime_areas = [
      { deso: '1281A0010', category: 'Skadegörelse', reports: 30 },
      { deso: '1281A0010', category: 'Stöld', reports: 10 },
      { deso: '1281A0020', category: 'Stöld', reports: 90 },
      { deso: '1281A0020', category: 'Skadegörelse', reports: 10 },
      { deso: '1281A0030', category: 'Stöld', reports: 20 },
    ];
    answers.reported_crime_area_crimes = [
      { deso: '1281A0010', category: 'Skadegörelse', crime: '1209 Skadegörelse, övrigt klotter', reports: 30 },
      { deso: '1281A0010', category: 'Stöld', crime: '9829 Cykelstöld', reports: 10 },
      { deso: '1281A0010', category: 'Övrigt', crime: '0899', reports: 2 },
    ];
    try {
      show(<KommunReportedCrimes kommun="Lund" />);
      const area = await screen.findByRole('button', { name: /Genarps omnejd/ });
      fireEvent.click(area);
      expect(area).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getByText('Vanligast i Genarps omnejd är skadegörelse: 75 % av anmälningarna här, 8 % i resten av Lund.')).toBeInTheDocument();
      expect(screen.getByText('Vanligare här än i resten av Lund: skadegörelse.')).toBeInTheDocument();
      expect(screen.getByText('Ovanligare här: stöld.')).toBeInTheDocument();

      // Polisen's headings in the area, fetched only when asked for
      expect(rpc).not.toHaveBeenCalledWith('reported_crime_area_crimes', expect.anything());
      fireEvent.click(screen.getByRole('button', { name: 'Visa brottsrubriker i Genarps omnejd' }));
      expect(rpc).toHaveBeenCalledWith('reported_crime_area_crimes', { _kommun: 'Lund', _desos: ['1281A0010'], _from: '2026-11-01', _to: '2026-11-30' });
      const list = (await screen.findByText('Skadegörelse, övrigt klotter')).closest('ul')!;
      expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Skadegörelse, övrigt klotter30', 'Cykelstöld10', 'Otydligt2']);
    } finally {
      answers.reported_crime_areas = [];
      delete answers.reported_crime_area_crimes;
    }
  });

  it('opens an area found in the search, under Översikt, and says so when it has too few reports', async () => {
    access.pro = true;
    answers.reported_crime_areas = [
      { deso: '1281A0010', category: 'Skadegörelse', reports: 30 },
      { deso: '1281A0020', category: 'Stöld', reports: 90 },
      { deso: '1281A0030', category: 'Stöld', reports: 20 },
    ];
    try {
      const view = show(<ReportedCrimesDeep kommun="Lund" onSelectKommun={vi.fn()} focusArea={{ id: '1281R008', name: 'Genarps omnejd' }} />);
      const area = await screen.findByRole('button', { name: /Genarps omnejd/ });
      await vi.waitFor(() => expect(area).toHaveAttribute('aria-expanded', 'true'));
      expect(screen.getByText(/^Vanligast i Genarps omnejd är skadegörelse/)).toBeInTheDocument();

      view.rerender(<MemoryRouter><ReportedCrimesDeep kommun="Lund" onSelectKommun={vi.fn()} focusArea={{ id: '1281R999', name: 'Påhittat' }} /></MemoryRouter>);
      expect(await screen.findByText(/Påhittat har inga eller för få anmälningar i november 2026/)).toBeInTheDocument();
    } finally {
      answers.reported_crime_areas = [];
    }
  });

  it('says Otydligt when a group has no headings', async () => {
    access.admin = true;
    show(<KommunReportedCrimes kommun="Lund" />);
    fireEvent.click(await screen.findByRole('button', { name: /^Bedrägeri/ }));
    expect(await screen.findByText('Otydligt. Polisens lista säger inte vad det är för brott.')).toBeInTheDocument();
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
    fireEvent.click(await screen.findByRole('tab', { name: 'Kommuner' }));
    const ranked = () => within(screen.getByRole('list', { name: 'Kommunerna i ordning' })).queryAllByRole('listitem')
      .map((li) => li.textContent?.match(/^\d+([A-ZÅÄÖ][a-zåäö-]+?)(mest|\d)/)?.[1]);
    await vi.waitFor(() => expect(ranked()).toEqual(['Malmö', 'Lund']));
    expect(screen.getByRole('region', { name: /Karta över Sveriges kommuner/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Inbrott' }));
    expect(ranked()).toEqual(['Lund', 'Malmö']);
    fireEvent.click(screen.getByRole('button', { name: 'Alla brott' }));
    expect(screen.getAllByText('mycket bedrägeri')).toHaveLength(1);
    fireEvent.click(screen.getAllByRole('button').find((b) => /^\d+Lund/.test(b.textContent ?? ''))!);
    expect(pick).toHaveBeenCalledWith('Lund');
  });

  it('shows the whole country when no kommun is chosen', async () => {
    access.pro = true;
    show(<ReportedCrimesDeep kommun={null} onSelectKommun={vi.fn()} />);
    // 5 204 reports in Lund, Malmö and Bjurholm
    expect(await screen.findByText('5 204')).toBeInTheDocument();
    expect(screen.getByText('Hela Sverige · november 2026')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Upptäckter' }));
    expect(screen.getByText('Upptäckter · Hela Sverige · november 2026')).toBeInTheDocument();
    expect(screen.getByText('Välj en kommun överst för att se om den är lugnare eller oroligare än snittet.')).toBeInTheDocument();
    expect(screen.getByText(/Uträknat ur Polisens siffror, inte gissat/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Trender' }));
    await vi.waitFor(() => expect(rpc).toHaveBeenCalledWith('reported_crime_series', { _kommun: null, _from: '2021-12-01', _to: '2026-11-30' }));
  });

  it('shows only the chosen kommun, with what stands out there, its trends and a comparison', async () => {
    access.pro = true;
    show(<ReportedCrimesDeep kommun="Lund" onSelectKommun={vi.fn()} />);
    expect(await screen.findByText('Lund · november 2026')).toBeInTheDocument();
    // Not the country beside it
    expect(screen.queryByText('Hela Sverige · november 2026')).toBeNull();
    expect(screen.queryByText('5 204')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Upptäckter' }));
    // In one card: what the month says about living in Lund, then crime by crime, then what changed
    expect(screen.getByText('Upptäckter · Lund · november 2026')).toBeInTheDocument();
    expect(screen.getByText(/^Lund har fler anmälda vardagsbrott per invånare än Sverige i stort/)).toBeInTheDocument();
    expect(screen.getByText('Brott för brott mot riket')).toBeInTheDocument();
    expect(screen.getByText('Förändringar')).toBeInTheDocument();
    expect(screen.getByText('Anmälningarna ökade i Lund, mer än i riket')).toBeInTheDocument();
    expect(screen.queryByText('I hela landet')).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Trender' }));
    expect(await screen.findByRole('button', { name: /^november 2026: 2.324 anmälningar$/ })).toBeInTheDocument();
    expect(rpc).toHaveBeenCalledWith('reported_crime_series', { _kommun: 'Lund', _from: '2021-12-01', _to: '2026-11-30' });
    expect(screen.queryByRole('button', { name: 'Hela Sverige' })).toBeNull();

    fireEvent.click(screen.getByRole('tab', { name: 'Jämför' }));
    const table = await screen.findByRole('table');
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Mått', 'Lund', 'Staffanstorp', 'Lomma']);
    fireEvent.click(screen.getByRole('button', { name: 'Ta bort Staffanstorp' }));
    fireEvent.change(screen.getByRole('searchbox', { name: 'Lägg till kommun' }), { target: { value: 'malm' } });
    fireEvent.click(screen.getByRole('button', { name: 'Malmö' }));
    expect(within(screen.getByRole('table')).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Mått', 'Lund', 'Lomma', 'Malmö']);
  });
});
