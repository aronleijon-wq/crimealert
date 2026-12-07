import { describe, expect, it } from 'vitest';
import { strToU8, zipSync } from 'fflate';
import { countDygnslista, crimeCategory, isListDate, kommunName, suggestListDate, lanName, listDateFromFileName, parseCrimeTime, parseDygnslista, parseDygnslistaSheets, readXlsxRows } from './reportedCrimes';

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
