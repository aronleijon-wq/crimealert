// Polisens dygnslistor ("Dygnslistan_RIKET_20261127.xlsx"): every crime reported in Sweden, one row
// per report with the crime code, county, municipality and when it happened. The owner requests
// them from Polisen and uploads them on /admin (ReportedCrimesPanel); this reads the Excel file in
// the browser and shapes the rows for import_reported_crimes.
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
  const c = crime.trim();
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

/** One sheet's cells as rows of text, from an .xlsx file's bytes */
export function readXlsxRows(bytes: Uint8Array): string[][] {
  const files = unzipSync(bytes, { filter: (f) => f.name === 'xl/sharedStrings.xml' || /^xl\/worksheets\/sheet\d+\.xml$/.test(f.name) });
  const sheetName = Object.keys(files).filter((n) => n.startsWith('xl/worksheets/')).sort()[0];
  if (!sheetName) throw new Error('Filen har inget kalkylblad.');
  const parser = new DOMParser();
  const shared = files['xl/sharedStrings.xml']
    ? Array.from(parser.parseFromString(strFromU8(files['xl/sharedStrings.xml']), 'application/xml').getElementsByTagName('si')).map((si) =>
        Array.from(si.getElementsByTagName('t')).map((t) => t.textContent ?? '').join(''),
      )
    : [];
  const sheet = parser.parseFromString(strFromU8(files[sheetName]), 'application/xml');
  return Array.from(sheet.getElementsByTagName('row')).map((row) => {
    const cells: string[] = [];
    for (const c of Array.from(row.getElementsByTagName('c'))) {
      const col = (c.getAttribute('r') ?? '').replace(/\d+/g, '');
      const index = col ? col.split('').reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : cells.length;
      const type = c.getAttribute('t');
      const v = c.getElementsByTagName('v')[0]?.textContent ?? '';
      cells[index] =
        type === 's' ? shared[Number(v)] ?? '' : type === 'inlineStr' ? Array.from(c.getElementsByTagName('t')).map((t) => t.textContent ?? '').join('') : v;
    }
    return Array.from(cells, (cell) => (cell ?? '').trim());
  });
}

const HEADERS = ['brottskod', 'län', 'kommun', 'brottsdatum', 'brottsdatum'];

/** The rows of a dygnslista, ready for import_reported_crimes. Throws in Swedish when the file looks wrong. */
export function parseDygnslista(rows: string[][]): ReportedCrimeRow[] {
  const header = (rows[0] ?? []).map((h) => h.toLowerCase());
  if (!HEADERS.every((h, i) => header[i]?.startsWith(h))) {
    throw new Error('Filen ser inte ut som en dygnslista. Första raden ska vara Brottskod klartext, Län, Kommun, Brottsdatum fr.o.m. och t.o.m.');
  }
  return rows.slice(1).filter((r) => r[0]).map(([crime, lan, kommun, from, to]) => {
    const start = parseCrimeTime(from);
    return {
      crime,
      category: crimeCategory(crime),
      lan: lanName(lan),
      kommun: kommunName(kommun),
      occurred_from: start.at,
      occurred_to: parseCrimeTime(to).at,
      has_time: start.hasTime,
    };
  });
}
