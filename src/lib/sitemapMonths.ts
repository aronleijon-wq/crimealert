// The monthly reports Google should find (/kommun/malmo/2026-11): every finished month in the
// kommuner big enough to have a full report (KommunRapport hides thin months from search). The
// build adds them to sitemap.xml (vite.config.ts) and writes a finished page for each
// (src/prerender/pages.ts), so each Publish brings the newest month.
// Only relative imports: vite.config.ts reads this file without the "@" alias.
import { kommunSlug } from '../../supabase/functions/_shared/kommunSlug';
import { KOMMUN_POPULATION } from '../../supabase/functions/_shared/data/population';

/** The first month with a report: the archive is complete from here */
export const REPORT_START = '2026-09';

/** Kommuner this big have well over 20 events a month, enough for a report worth finding */
export const SITEMAP_MIN_POPULATION = 50_000;

const SITE = 'https://crimealert.se';

/** The finished months, oldest first: from REPORT_START up to the month before this one in Sweden */
export function finishedMonths(now = Date.now()): string[] {
  const current = new Date(now).toLocaleDateString('sv-SE', { timeZone: 'Europe/Stockholm' }).slice(0, 7);
  const months: string[] = [];
  let [y, m] = REPORT_START.split('-').map(Number);
  for (;;) {
    const month = `${y}-${String(m).padStart(2, '0')}`;
    if (month >= current) return months;
    months.push(month);
    if (++m > 12) { m = 1; y++; }
  }
}

/** The monthly reports to list and prerender, biggest kommun first, newest month first */
export function monthReportPages(now = Date.now()): { kommun: string; month: string; path: string }[] {
  const kommuner = Object.entries(KOMMUN_POPULATION)
    .filter(([, people]) => people >= SITEMAP_MIN_POPULATION)
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);
  const months = finishedMonths(now).reverse();
  return kommuner.flatMap((kommun) => months.map((month) => ({ kommun, month, path: `/kommun/${kommunSlug(kommun)}/${month}` })));
}

export const monthReportUrls = (now = Date.now()) => monthReportPages(now).map((p) => `${SITE}${p.path}`);

/** The sitemap with the monthly reports added before its end */
export function withMonthReports(sitemap: string, now = Date.now()): string {
  const entries = monthReportUrls(now)
    .map((loc) => `  <url>\n    <loc>${loc}</loc>\n    <changefreq>monthly</changefreq>\n    <priority>0.5</priority>\n  </url>\n`)
    .join('');
  return sitemap.includes('</urlset>') ? sitemap.replace('</urlset>', `${entries}</urlset>`) : sitemap;
}
