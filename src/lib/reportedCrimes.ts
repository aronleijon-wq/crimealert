// Polisens dygnslistor ("Dygnslistan_RIKET_20261127.xlsx"): every crime reported in Sweden, one row
// per report with the crime code, county, municipality and when it happened. The owner requests
// them from Polisen and uploads them on /admin (ReportedCrimesPanel); this reads the Excel file in
// the browser and sums the rows per municipality and crime code for import_reported_crime_counts.
import { unzipSync, strFromU8 } from 'fflate';
import { SWEDISH_KOMMUNER } from '@/data/kommuner';

export interface ReportedCrimeRow {
  crime: string;
  category: string;
  lan: string | null;
  kommun: string | null;
  occurred_from: string | null;
  occurred_to: string | null;
  has_time: boolean;
}

/** The list's date from its file name: "Dygnslistan_RIKET_20261127.xlsx" → "2026-11-27" */
export function listDateFromFileName(name: string): string | null {
  const m = name.match(/(20\d{2})(\d{2})(\d{2})/);
  if (!m) return null;
  const [, y, mo, d] = m;
  const date = new Date(`${y}-${mo}-${d}T12:00:00Z`);
  return Number.isNaN(date.getTime()) || date.getUTCDate() !== Number(d) ? null : `${y}-${mo}-${d}`;
}

/**
 * A list's likely date when its file name has none (Polisen sometimes names it after the request,
 * such as "A726-011-2026.xlsx"): the day after its latest crime. The weekend's lists can be off by a
 * day or two, so the admin confirms it.
 */
export function suggestListDate(rows: ReportedCrimeRow[]): string | null {
  const latest = rows.reduce<string | null>((max, r) => {
    const day = r.occurred_from?.slice(0, 10) ?? null;
    return day && (!max || day > max) ? day : max;
  }, null);
  if (!latest) return null;
  const next = new Date(`${latest}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

/** Whether a typed date is a real "YYYY-MM-DD" day */
export const isListDate = (value: string | null | undefined): value is string =>
  !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) && listDateFromFileName(value.replace(/-/g, '')) === value;

/** "Lost property", missing people, accidents and deaths without a crime: reports that are not crimes */
const NOT_CRIME = /^(förlustanmälan|förlust av|försvunnen person|trafikolycka utan misstanke|viltolycka|övriga dödsfall utan misstanke|dödsfall utan misstanke)/i;

/** Groups Polisen's 450-odd crime codes into the groups the site shows */
export function crimeCategory(crime: string): string {
  // Most lists put Polisen's code number first: "9381 Misshandel, ej grov, …"
  const c = crime.trim().replace(/^\d{3,5}\s+/, '');
  if (NOT_CRIME.test(c)) return 'Ej brott';
  if (/inbrott/i.test(c) && !/utan inbrott/i.test(c)) return 'Inbrott';
  if (/^(grovt )?rån\b|^rån,/i.test(c)) return 'Rån';
  if (/^(smitning|rattfylleri|olovlig körning|vårdslöshet i trafik|beteendebrott i trafik|hastighetsöverträdelse|övriga vägtrafiksbrott)|i samband med trafikolycka/i.test(c)) return 'Trafikbrott';
  if (/våldtäkt|sexuell|sexuellt|koppleri|köp av sexuell|blottning/i.test(c)) return 'Sexualbrott';
  if (/^(grov )?misshandel|^mord|^dråp|^försök till mord|vållande till annans död|^våldsamt motstånd/i.test(c)) return 'Våld';
  if (/olaga hot|^hot |^hot,|ofredande|olaga förföljelse|ärekränkning/i.test(c)) return 'Hot och ofredande';
  if (/bedrägeri|identitetsanvändning/i.test(c)) return 'Bedrägeri';
  if (/stöld|snatteri|tillgrepp|häleri/i.test(c)) return 'Stöld';
  if (/skadegörelse|klotter/i.test(c)) return 'Skadegörelse';
  if (/narkotika/i.test(c)) return 'Narkotika';
  if (/vapen|knivar/i.test(c)) return 'Vapen';
  return 'Övrigt';
}

const fold = (s: string) => s.toLocaleUpperCase('sv-SE').replace(/[-\s]+/g, ' ').replace(/ KOMMUN$/, '').trim();
const KOMMUN_BY_KEY = new Map(SWEDISH_KOMMUNER.map((name) => [fold(name), name]));
/** Names Polisen writes differently from the site */
const KOMMUN_ALIASES: Record<string, string> = { MALUNG: 'Malung-Sälen' };

/** "UPPLANDS-VÄSBY" → "Upplands Väsby", "GOTLANDS KOMMUN" → "Gotland"; "ÖVRIGA" and unknown names → null */
export function kommunName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const key = fold(raw);
  return KOMMUN_BY_KEY.get(key) ?? KOMMUN_BY_KEY.get(key.replace(/S$/, '')) ?? KOMMUN_ALIASES[key] ?? null;
}

/** "VÄSTRA GÖTALAND" → "Västra Götaland" */
export function lanName(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  return raw.trim().toLocaleLowerCase('sv-SE').replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toLocaleUpperCase('sv-SE'));
}

/** "2026-11-26 16:49 (torsdag)" → { at: "2026-11-26T16:49:00", hasTime: true }; "2026-11-26 (torsdag)" → date only */
export function parseCrimeTime(raw: string | null | undefined): { at: string | null; hasTime: boolean } {
  const m = raw?.match(/(\d{4}-\d{2}-\d{2})(?:\s+(\d{1,2}):(\d{2}))?/);
  if (!m) return { at: null, hasTime: false };
  if (!m[2]) return { at: `${m[1]}T00:00:00`, hasTime: false };
  return { at: `${m[1]}T${m[2].padStart(2, '0')}:${m[3]}:00`, hasTime: true };
}

/** Every sheet's cells as rows of text, from an .xlsx file's bytes, in the workbook's order */
export function readXlsxSheets(bytes: Uint8Array): string[][][] {
  const files = unzipSync(bytes, { filter: (f) => f.name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(f.name) });
  const sheetNames = Object.keys(files)
    .filter((n) => n.startsWith('xl/worksheets/'))
    .sort((a, b) => Number(a.match(/\d+/)?.[0]) - Number(b.match(/\d+/)?.[0]));
  if (!sheetNames.length) throw new Error('Filen har inget kalkylblad. Är det en Excel-fil (.xlsx)?');
  const parser = new DOMParser();
  const text = (el: Element) => Array.from(el.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('');
  const shared = files['xl/sharedStrings.xml']
    ? Array.from(parser.parseFromString(strFromU8(files['xl/sharedStrings.xml']), 'application/xml').getElementsByTagName('si')).map(text)
    : [];
  return sheetNames.map((name) => {
    const sheet = parser.parseFromString(strFromU8(files[name]), 'application/xml');
    return Array.from(sheet.getElementsByTagName('row')).map((row) => {
      const cells: string[] = [];
      for (const c of Array.from(row.getElementsByTagName('c'))) {
        const col = (c.getAttribute('r') ?? '').replace(/\d+/g, '');
        const index = col ? col.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : cells.length;
        const type = c.getAttribute('t');
        const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
        cells[index] = type === 's' ? shared[Number(v)] ?? '' : type === 'inlineStr' ? text(c) : v;
      }
      // Same letters however the file encodes them (å as one character or a plus a ring), no hard spaces
      return Array.from(cells, (cell) => (cell ?? '').normalize('NFC').replace(/\u00a0/g, ' ').trim());
    });
  });
}

/** The first sheet's rows */
export const readXlsxRows = (bytes: Uint8Array): string[][] => readXlsxSheets(bytes)[0];

/** An Excel date number (46350.5 is 2026-11-24 12:00) as "2026-11-23 12:00", other text as it is */
function excelDate(value: string): string {
  if (!/^\d{5}(\.\d+)?$/.test(value)) return value;
  const ms = Math.round((Number(value) - 25569) * 86_400_000);
  const d = new Date(ms).toISOString();
  return Number(value) % 1 ? `${d.slice(0, 10)} ${d.slice(11, 16)}` : d.slice(0, 10);
}

const fold2 = (h: string) => h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
/** Which column holds what, found by the header's words wherever the columns are */
function findColumns(header: string[]) {
  const at = (test: (h: string) => boolean) => header.map(fold2).findIndex(test);
  return {
    crime: at((h) => h.startsWith('brottskod') || h === 'brott' || h.startsWith('brottstyp')),
    lan: at((h) => h === 'lan' || h.startsWith('lan ')),
    kommun: at((h) => h.startsWith('kommun')),
    from: at((h) => h.includes('fr.o.m') || h.includes('from') || h.includes('fran')),
    to: at((h) => h.includes('t.o.m') || h.includes('tom') || h.includes('till')),
  };
}

/** The rows of a dygnslista sheet, ready for import_reported_crimes. Throws in Swedish when the sheet looks wrong. */
export function parseDygnslista(rows: string[][]): ReportedCrimeRow[] {
  // The header is usually the first row, but a title above it is fine
  const headerAt = rows.slice(0, 15).findIndex((r) => {
    const c = findColumns(r);
    return c.crime >= 0 && c.kommun >= 0;
  });
  if (headerAt < 0) {
    const seen = rows.find((r) => r.some(Boolean))?.filter(Boolean).slice(0, 6).join(', ') || 'inget';
    throw new Error(`Filen ser inte ut som en dygnslista. Den behöver kolumnerna Brottskod och Kommun. Första raden i filen: ${seen}.`);
  }
  const col = findColumns(rows[headerAt]);
  const cell = (r: string[], i: number) => (i >= 0 ? r[i] ?? '' : '');
  return rows.slice(headerAt + 1).filter((r) => cell(r, col.crime)).map((r) => {
    const crime = cell(r, col.crime);
    const start = parseCrimeTime(excelDate(cell(r, col.from)));
    return {
      crime,
      category: crimeCategory(crime),
      lan: lanName(cell(r, col.lan)),
      kommun: kommunName(cell(r, col.kommun)),
      occurred_from: start.at,
      occurred_to: parseCrimeTime(excelDate(cell(r, col.to))).at,
      has_time: start.hasTime,
    };
  });
}

/** The dygnslista in a workbook: the first sheet that has one */
export function parseDygnslistaSheets(sheets: string[][][]): ReportedCrimeRow[] {
  let firstError: unknown = null;
  for (const sheet of sheets) {
    try {
      return parseDygnslista(sheet);
    } catch (e) {
      firstError ??= e;
    }
  }
  throw firstError ?? new Error('Filen har inget kalkylblad.');
}

export interface ReportedCrimeCount {
  crime: string;
  category: string;
  lan: string;
  kommun: string;
  reports: number;
}

/** A list's reports summed per municipality, county and crime code, as reported_crime_counts stores them ('' for "ÖVRIGA") */
export function countDygnslista(rows: ReportedCrimeRow[]): ReportedCrimeCount[] {
  const counts = new Map<string, ReportedCrimeCount>();
  for (const r of rows) {
    const key = `${r.kommun ?? ''}\u0000${r.lan ?? ''}\u0000${r.crime}`;
    const found = counts.get(key);
    if (found) found.reports += 1;
    else counts.set(key, { crime: r.crime, category: r.category, lan: r.lan ?? '', kommun: r.kommun ?? '', reports: 1 });
  }
  return [...counts.values()];
}

/** The groups in the order the site lists them when counts tie, and their colours */
export const CATEGORY_COLORS: Record<string, string> = {
  Inbrott: '#ff9f0a',
  Stöld: '#ffd60a',
  Bedrägeri: '#64d2ff',
  Skadegörelse: '#bf5af2',
  Våld: '#ff453a',
  'Hot och ofredande': '#ff6482',
  Rån: '#ff375f',
  Sexualbrott: '#ac8e68',
  Narkotika: '#30d158',
  Trafikbrott: '#0a84ff',
  Vapen: '#8e8e93',
  Övrigt: '#636366',
};
