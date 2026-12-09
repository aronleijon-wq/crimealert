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
  // "Mordbrand" is arson, not murder: \b keeps "mord" from matching it
  if (/^(grov )?misshandel|\b(mord|dråp)\b|vållande till annans död|^våldsamt motstånd|våld mot tjänsteman|psykiskt våld|fridskränkning/i.test(c)) return 'Våld';
  if (/olaga hot|^hot |^hot,|ofredande|olaga förföljelse|olaga tvång|ärekränkning/i.test(c)) return 'Hot och ofredande';
  if (/bedrägeri|identitetsanvändning/i.test(c)) return 'Bedrägeri';
  if (/stöld|snatteri|tillgrepp|häleri/i.test(c)) return 'Stöld';
  if (/skadegörelse|klotter|mordbrand/i.test(c)) return 'Skadegörelse';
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

const XML_ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescapeXml = (s: string) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : XML_ENTITIES[e.toLowerCase()]);
/** The text of a shared or inline string: every <t> in it, without the phonetic hints */
const xmlText = (xml: string) =>
  unescapeXml(Array.from(xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g), (m) => m[1] ?? '').join(''));
/** Same letters however the file encodes them (å as one character or a plus a ring), no hard spaces */
const cleanCell = (cell: string | undefined) => (cell ?? '').normalize('NFC').replace(/\u00a0/g, ' ').trim();

/**
 * One sheet's rows. Read with patterns instead of an XML parser: Polisen's monthly file is a 75 MB
 * sheet with over 100 000 rows, which a full XML document in the browser would struggle with.
 */
function sheetRows(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];
  for (const row of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const cells: string[] = [];
    for (const c of (row[1] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1];
      const body = c[2] ?? '';
      const col = attrs.match(/\br="([A-Z]+)/)?.[1];
      const index = col ? col.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : cells.length;
      const type = attrs.match(/\bt="(\w+)"/)?.[1];
      const v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? '';
      cells[index] = type === 's' ? shared[Number(v)] ?? '' : type === 'inlineStr' ? xmlText(body) : unescapeXml(v);
    }
    rows.push(Array.from(cells, cleanCell));
  }
  return rows;
}

/** Every sheet's cells as rows of text, from an .xlsx file's bytes, in the workbook's order */
export function readXlsxSheets(bytes: Uint8Array): string[][][] {
  const files = unzipSync(bytes, { filter: (f) => f.name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(f.name) });
  const sheetNames = Object.keys(files)
    .filter((n) => n.startsWith('xl/worksheets/'))
    .sort((a, b) => Number(a.match(/\d+/)?.[0]) - Number(b.match(/\d+/)?.[0]));
  if (!sheetNames.length) throw new Error('Filen har inget kalkylblad. Är det en Excel-fil (.xlsx)?');
  const shared = files['xl/sharedStrings.xml']
    ? Array.from(strFromU8(files['xl/sharedStrings.xml']).matchAll(/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g), (m) => xmlText(m[1] ?? ''))
    : [];
  return sheetNames.map((name) => sheetRows(strFromU8(files[name]), shared));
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

// Polisens månadsfil ("Ärendehantering_261208.xlsx"): every crime registered during a month, one
// row per registration day, crime code and DeSO area (SCB's small areas, 700 to 2 700 people each)
// with the number of crimes. It is complete, so it replaces the dygnslistor for its days.

export interface MonthCrimeCount {
  /** The day the report was registered, YYYY-MM-DD: stored as the list date */
  d: string;
  crime: string;
  category: string;
  lan: string;
  kommun: string;
  /** SCB's DeSO code, such as "0180C4040", or '' where Polisen wrote "Okänd" */
  deso: string;
  reports: number;
  /** Of reports, those with a known crime date, and those registered more than a week after it */
  dated: number;
  late: number;
}

/** Reported more than this many days after the crime date counts as reported late */
export const LATE_DAYS = 7;

function findMonthColumns(header: string[]) {
  const h = header.map(fold2);
  const exact = (name: string) => h.indexOf(name);
  const code = exact('brottskod kod/text');
  return {
    day: h.findIndex((x) => x.startsWith('inskrivningsdatum')),
    count: h.findIndex((x) => x.startsWith('antal')),
    crime: code >= 0 ? code : h.findIndex((x) => x.startsWith('brottskod')),
    kommun: exact('kommun'),
    lan: exact('lan'),
    deso: exact('deso'),
    occurred: h.findIndex((x) => x.startsWith('brottsdatum fr')),
  };
}

const monthHeaderAt = (rows: string[][]) =>
  rows.slice(0, 15).findIndex((r) => {
    const c = findMonthColumns(r);
    return c.day >= 0 && c.count >= 0 && c.crime >= 0 && c.kommun >= 0;
  });

/** Whether a sheet is Polisen's monthly file: it has a registration date and a number of crimes on each row */
export const isMonthList = (rows: string[][]): boolean => monthHeaderAt(rows) >= 0;

/** The monthly file summed per day, municipality, area and crime code, ready for import_reported_month */
export function countMonthList(rows: string[][]): MonthCrimeCount[] {
  const at = monthHeaderAt(rows);
  if (at < 0) throw new Error('Filen ser inte ut som Polisens månadsfil.');
  const col = findMonthColumns(rows[at]);
  const cell = (r: string[], i: number) => (i >= 0 ? r[i] ?? '' : '');
  const counts = new Map<string, MonthCrimeCount>();
  for (const r of rows.slice(at + 1)) {
    const crime = cell(r, col.crime);
    const d = excelDate(cell(r, col.day)).match(/\d{4}-\d{2}-\d{2}/)?.[0];
    const reports = Math.round(Number(cell(r, col.count)));
    if (!crime || !isListDate(d) || !(reports > 0)) continue;
    const lan = /^okänd$/i.test(cell(r, col.lan)) ? '' : lanName(cell(r, col.lan)) ?? '';
    const kommun = kommunName(cell(r, col.kommun)) ?? '';
    const deso = /^\d{4}[A-C]\d{4}$/.test(cell(r, col.deso)) ? cell(r, col.deso) : '';
    // How long after the crime date ("-" when Polisen has none) the report was registered
    const occurred = excelDate(cell(r, col.occurred)).match(/\d{4}-\d{2}-\d{2}/)?.[0];
    const days = isListDate(occurred) ? (Date.parse(`${d}T12:00:00Z`) - Date.parse(`${occurred}T12:00:00Z`)) / 86_400_000 : null;
    const dated = days === null ? 0 : reports;
    const late = days !== null && days > LATE_DAYS ? reports : 0;
    const key = `${d}\u0000${kommun}\u0000${lan}\u0000${deso}\u0000${crime}`;
    const found = counts.get(key);
    if (found) {
      found.reports += reports;
      found.dated += dated;
      found.late += late;
    } else counts.set(key, { d, crime, category: crimeCategory(crime), lan, kommun, deso, reports, dated, late });
  }
  return [...counts.values()];
}

/** Of a monthly file's crimes, how many have a time of day for when they happened ("Brottsdatum från" with hour and minute) */
export function monthTimed(rows: string[][]): { reports: number; timed: number } {
  const at = monthHeaderAt(rows);
  if (at < 0) return { reports: 0, timed: 0 };
  const col = findMonthColumns(rows[at]);
  let reports = 0;
  let timed = 0;
  for (const r of rows.slice(at + 1)) {
    const n = Math.round(Number(r[col.count] ?? ''));
    if (!r[col.crime] || !(n > 0)) continue;
    reports += n;
    if (col.occurred >= 0 && parseCrimeTime(excelDate(r[col.occurred] ?? '')).hasTime) timed += n;
  }
  return { reports, timed };
}

/** "84 % med klockslag (7 100 av 8 412)" for the upload's summary */
export function timedNote(reports: number, timed: number): string {
  const share = reports ? Math.round((timed / reports) * 100) : 0;
  return `${share} % med klockslag (${timed.toLocaleString('sv-SE')} av ${reports.toLocaleString('sv-SE')})`;
}

/** The whole months a monthly file covers, from the first day of its first month to the last day of its last */
export function monthRange(counts: MonthCrimeCount[]): { from: string; to: string } | null {
  if (!counts.length) return null;
  let first = counts[0].d;
  let last = counts[0].d;
  for (const c of counts) {
    if (c.d < first) first = c.d;
    if (c.d > last) last = c.d;
  }
  const end = new Date(`${last.slice(0, 7)}-01T12:00:00Z`);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return { from: `${first.slice(0, 7)}-01`, to: end.toISOString().slice(0, 10) };
}
