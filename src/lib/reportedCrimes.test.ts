import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { countDygnslista, countMonthList, crimeCategory, isListDate, isMonthList, monthRange, monthTimed, readXlsxSheets, timedNote, kommunName, suggestListDate, lanName, listDateFromFileName, parseCrimeTime, parseDygnslista, parseDygnslistaSheets, readXlsxRows } from './reportedCrimes';

const HEADER = ['Brottskod klartext', 'Län', 'Kommun', 'Brottsdatum tid fr.o.m.', 'Brottsdatum tid t.o.m.'];

/** A minimal .xlsx: shared strings for text, like Polisen's files */
function xlsx(rows: string[][]): Uint8Array {
  const strings: string[] = [];
  const idx = (s: string) => (strings.includes(s) ? strings.indexOf(s) : strings.push(s) - 1);
  const sheetRows = rows
    .map((r, i) => `<row r="${i + 1}">${r.map((cell, j) => `<c r="${String.fromCharCode(65 + j)}${i + 1}" t="s"><v>${idx(cell)}</v></c>`).join('')}</row>`)
    .join('');
  const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  // Copied into this test's own Uint8Array: jsdom's TextEncoder returns another realm's, which fflate takes for a folder
  const u8 = (text: string) => new Uint8Array(strToU8(text));
  return zipSync({
    'xl/sharedStrings.xml': u8(`<?xml version="1.0"?><sst ${ns}>${strings.map((s) => `<si><t>${s}</t></si>`).join('')}</sst>`),
    'xl/worksheets/sheet1.xml': u8(`<?xml version="1.0"?><worksheet ${ns}><sheetData>${sheetRows}</sheetData></worksheet>`),
  });
}

describe('reportedCrimes', () => {
  it('reads the list date from the file name', () => {
    expect(listDateFromFileName('Dygnslistan_RIKET_20261127.xlsx')).toBe('2026-11-27');
    expect(listDateFromFileName('d0548fe6-Dygnslistan_RIKET_20261124.xlsx')).toBe('2026-11-24');
    expect(listDateFromFileName('Dygnslistan_RIKET_20261131.xlsx')).toBeNull();
    expect(listDateFromFileName('lista.xlsx')).toBeNull();
  });

  it('suggests a date for a list whose file name has none: the day after its latest crime', () => {
    const row = (from: string | null) => ({ crime: 'Stöld', category: 'Stöld', lan: null, kommun: null, occurred_from: from, occurred_to: null, has_time: false });
    expect(suggestListDate([row('2026-11-25T10:00:00'), row('2026-11-30T23:10:00'), row(null)])).toBe('2026-12-01');
    expect(suggestListDate([row(null)])).toBeNull();
    expect(isListDate('2026-11-27')).toBe(true);
    expect(isListDate('2026-11-31')).toBe(false);
    expect(isListDate('27/11')).toBe(false);
    expect(isListDate(undefined)).toBe(false);
  });

  it('groups crime codes', () => {
    expect(crimeCategory('Förlustanmälan')).toBe('Ej brott');
    // With Polisen's code number first, as most lists have it
    expect(crimeCategory('9381 Misshandel, ej grov, mot kvinna 18 år eller äldre')).toBe('Våld');
    expect(crimeCategory('9810 Rån mot privatperson, ej äldre/funktionsnedsatt, 18 år eller äldre, utan skjutvapen, utomhus')).toBe('Rån');
    expect(crimeCategory('3112 Smitning parkeringsskada')).toBe('Trafikbrott');
    expect(crimeCategory('1705 Hot mot tjänsteman, förgripelse mot tjänsteman')).toBe('Hot och ofredande');
    expect(crimeCategory('Inbrottsstöld, fullbordat, i villa/radhus')).toBe('Inbrott');
    expect(crimeCategory('Stöld genom inbrott från källare, vind')).toBe('Inbrott');
    expect(crimeCategory('Stöld, utan inbrott, annan stöld')).toBe('Stöld');
    expect(crimeCategory('Rattfylleri, inkl. grovt, under påverkan av enbart narkotika')).toBe('Trafikbrott');
    expect(crimeCategory('Narkotikastrafflagen, innehav')).toBe('Narkotika');
    expect(crimeCategory('Kortbedrägeri, utan fysiskt kort, ej internationell anknytning')).toBe('Bedrägeri');
    expect(crimeCategory('Misshandel, ej grov, mot man 18 år eller äldre, obekant med offret, utomhus')).toBe('Våld');
    expect(crimeCategory('Olaga hot, ej internetrelaterat, mot man 18 år eller äldre, obekanta')).toBe('Hot och ofredande');
    expect(crimeCategory('Skadegörelse, övrigt klotter')).toBe('Skadegörelse');
    expect(crimeCategory('Tjänstefel inkl. grovt')).toBe('Övrigt');
    // Murder is violence even when a firearm is named, and arson is damage, not murder
    expect(crimeCategory('0337 Försök, förberedelse och stämpling till mord eller dråp, med användning av skjutvapen, mot man 18 år eller äldre, obekanta')).toBe('Våld');
    expect(crimeCategory('0311 Fullbordat mord, dråp eller misshandel med dödlig utgång utan användning av skjutvapen mot man/pojke')).toBe('Våld');
    expect(crimeCategory('1301 Mordbrand inkl. grov')).toBe('Skadegörelse');
    expect(crimeCategory('Uppmaning till självmord, mot flicka under 18 år')).toBe('Övrigt');
    expect(crimeCategory('1703 Våld mot tjänsteman, mot ordningsvakt')).toBe('Våld');
    expect(crimeCategory('9554 Psykiskt våld mot kvinna 18 år eller äldre, är eller har varit närstående genom parrelation')).toBe('Våld');
    expect(crimeCategory('0412 Grov kvinnofridskränkning')).toBe('Våld');
    expect(crimeCategory('9423 Olaga tvång, mot man 18 år eller äldre, obekanta')).toBe('Hot och ofredande');
    expect(crimeCategory('1704 Våld mot tjänsteman, mot övriga tjänstemän')).toBe('Våld');
  });

  it('reads Polisen\'s monthly file: per registration day, with the number of crimes and the DeSO area', () => {
    const header = ['LPO/Sektion nivå 4 brottsplats', 'Län', 'Kommun', 'Kommunkod', 'Deso', 'Brottsområde', 'Brottskod kod/text', 'Brottskod', 'Brottskod text', 'Inskrivningsdatum', 'Brottsdatum från', 'Brottsdatum till', 'Antal brott'];
    const row = (lan: string, kommun: string, deso: string, crime: string, day: string, n: string, occurred = '-') => ['LPO', lan, kommun, '', deso, 'B1', crime, crime.slice(0, 4), crime.slice(5), day, occurred, '-', n];
    const sheet = readXlsxRows(xlsx([
      header,
      // Registered on 4 November: one crime the same day, two from 20 October
      row('Skåne', 'Malmö', '1280C1010', '9801 Inbrottsstöld, fullbordat, i villa/radhus', '46330', '1', '46330'),
      row('Skåne', 'Malmö', '1280C1010', '9801 Inbrottsstöld, fullbordat, i villa/radhus', '46330', '2', '46315'),
      row('Skåne', 'Malmö', '1280C1020', '9801 Inbrottsstöld, fullbordat, i villa/radhus', '46330', '1'),
      row('Okänd', 'Okänd', 'Okänd', '0853 Stöld, utan inbrott, från butik', '46355', '4'),
      row('Skåne', 'Lund', '1281C1010', 'Klotter &amp; annat', '46341', '0'),
    ]));
    expect(isMonthList(sheet)).toBe(true);
    // A dygnslista is not a monthly file
    expect(isMonthList([HEADER])).toBe(false);
    const counts = countMonthList(sheet);
    expect(counts).toEqual([
      { d: '2026-11-04', crime: '9801 Inbrottsstöld, fullbordat, i villa/radhus', category: 'Inbrott', lan: 'Skåne', kommun: 'Malmö', deso: '1280C1010', reports: 3, dated: 3, late: 2 },
      { d: '2026-11-04', crime: '9801 Inbrottsstöld, fullbordat, i villa/radhus', category: 'Inbrott', lan: 'Skåne', kommun: 'Malmö', deso: '1280C1020', reports: 1, dated: 0, late: 0 },
      { d: '2026-11-29', crime: '0853 Stöld, utan inbrott, från butik', category: 'Stöld', lan: '', kommun: '', deso: '', reports: 4, dated: 0, late: 0 },
    ]);
    expect(monthRange(counts)).toEqual({ from: '2026-11-01', to: '2026-11-30' });
    expect(monthRange([])).toBeNull();
    // 3 of the 8 crimes have a date without a time, the rest none at all
    expect(monthTimed(sheet)).toEqual({ reports: 8, timed: 0 });
  });

  it('counts the crimes with a time of day', () => {
    const header = ['Län', 'Kommun', 'Deso', 'Brottskod kod/text', 'Inskrivningsdatum', 'Brottsdatum från', 'Antal brott'];
    const sheet = [
      header,
      ['Skåne', 'Malmö', '-', '9801 Inbrottsstöld', '46330', '46330.5', '3'],
      ['Skåne', 'Malmö', '-', '9801 Inbrottsstöld', '46330', '2026-11-03 21:15', '1'],
      ['Skåne', 'Malmö', '-', '9801 Inbrottsstöld', '46330', '46329', '4'],
      ['Skåne', 'Malmö', '-', '9801 Inbrottsstöld', '46330', '-', '2'],
    ];
    expect(monthTimed(sheet)).toEqual({ reports: 10, timed: 4 });
    expect(timedNote(10, 4)).toBe('40 % med klockslag (4 av 10)');
    expect(timedNote(0, 0)).toBe('0 % med klockslag (0 av 0)');
  });

  it('reads inline strings and escaped characters in a sheet', () => {
    const ns = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    const sheet = `<?xml version="1.0"?><worksheet ${ns}><sheetData><row r="1"><c r="B1" t="inlineStr"><is><t>R&amp;D &#229;</t></is></c><c r="C1"><v>46330</v></c></row><row r="2"/></sheetData></worksheet>`;
    const file = zipSync({ 'xl/worksheets/sheet1.xml': new Uint8Array(strToU8(sheet)) });
    expect(readXlsxSheets(file)).toEqual([[['', 'R&D å', '46330'], []]]);
  });

  it('matches municipality and county names to the site', () => {
    expect(kommunName('STOCKHOLM')).toBe('Stockholm');
    expect(kommunName('UPPLANDS-VÄSBY')).toBe('Upplands Väsby');
    expect(kommunName('UPPLANDS-BRO')).toBe('Upplands-Bro');
    expect(kommunName('GOTLANDS KOMMUN')).toBe('Gotland');
    expect(kommunName('MALUNG')).toBe('Malung-Sälen');
    expect(kommunName('ÖVRIGA')).toBeNull();
    expect(lanName('VÄSTRA GÖTALAND')).toBe('Västra Götaland');
  });

  it('reads crime times with and without a clock time', () => {
    expect(parseCrimeTime('2026-11-26 16:49 (torsdag)')).toEqual({ at: '2026-11-26T16:49:00', hasTime: true });
    expect(parseCrimeTime('2026-11-26 (torsdag)')).toEqual({ at: '2026-11-26T00:00:00', hasTime: false });
    expect(parseCrimeTime('')).toEqual({ at: null, hasTime: false });
  });

  it('reads an Excel dygnslista', () => {
    const rows = readXlsxRows(xlsx([
      HEADER,
      ['Inbrottsstöld, fullbordat, i lägenhet', 'SKÅNE', 'MALMÖ', '2026-11-26 03:10 (torsdag)', '2026-11-26 04:00 (torsdag)'],
      ['Förlustanmälan', 'STOCKHOLM', 'ÖVRIGA', '2026-11-25 (onsdag)', ''],
    ]));
    expect(parseDygnslista(rows)).toEqual([
      { crime: 'Inbrottsstöld, fullbordat, i lägenhet', category: 'Inbrott', lan: 'Skåne', kommun: 'Malmö', occurred_from: '2026-11-26T03:10:00', occurred_to: '2026-11-26T04:00:00', has_time: true },
      { crime: 'Förlustanmälan', category: 'Ej brott', lan: 'Stockholm', kommun: null, occurred_from: '2026-11-25T00:00:00', occurred_to: null, has_time: false },
    ]);
  });

  it('refuses a file that is not a dygnslista, and says what it found', () => {
    expect(() => parseDygnslista([['Namn', 'E-post']])).toThrow('Första raden i filen: Namn, E-post.');
  });

  it('finds the columns by name, below a title, in another order, with Excel dates and decomposed letters', () => {
    const rows = [
      ['Anmälda brott, utlämnande A726-011-2026'],
      [],
      ['Kommun', 'Brottskod klartext', 'La\u0308n', 'Brottsdatum tid t.o.m.', 'Brottsdatum tid fr.o.m.'],
      ['LUND', 'Stöld genom inbrott från källare, vind', 'SKÅNE', '46352', '46351.5'],
    ];
    expect(parseDygnslista(rows.map((r) => r.map((c) => c.normalize('NFC'))))).toEqual([
      { crime: 'Stöld genom inbrott från källare, vind', category: 'Inbrott', lan: 'Skåne', kommun: 'Lund', occurred_from: '2026-11-25T12:00:00', occurred_to: '2026-11-26T00:00:00', has_time: true },
    ]);
  });

  it('takes the first sheet that holds the list', () => {
    const list = [HEADER, ['Förlustanmälan', 'SKÅNE', 'LUND', '2026-11-25 (onsdag)', '']];
    expect(parseDygnslistaSheets([[['Info'], ['Utdrag ur polisens register']], list])).toHaveLength(1);
    expect(() => parseDygnslistaSheets([[['Info']]])).toThrow(/inte ut som en dygnslista/);
  });

  it('sums a list per municipality, county and crime code', () => {
    const row = (kommun: string | null, crime: string) => ({ crime, category: crimeCategory(crime), lan: 'Skåne', kommun, occurred_from: null, occurred_to: null, has_time: false });
    expect(countDygnslista([row('Lund', 'Förlustanmälan'), row('Lund', 'Förlustanmälan'), row(null, 'Förlustanmälan'), row('Lund', 'Narkotikastrafflagen, bruk')])).toEqual([
      { crime: 'Förlustanmälan', category: 'Ej brott', lan: 'Skåne', kommun: 'Lund', reports: 2 },
      { crime: 'Förlustanmälan', category: 'Ej brott', lan: 'Skåne', kommun: '', reports: 1 },
      { crime: 'Narkotikastrafflagen, bruk', category: 'Narkotika', lan: 'Skåne', kommun: 'Lund', reports: 1 },
    ]);
  });
});
