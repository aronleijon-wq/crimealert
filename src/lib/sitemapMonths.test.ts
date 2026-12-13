import { describe, expect, it } from 'vitest';
import { finishedMonths, monthReportUrls, REPORT_START, withMonthReports } from './sitemapMonths';
import { REPORT_START as REPORTS_FROM } from './monthlyReport';

const DEC_13 = Date.parse('2026-12-13T12:00:00+01:00');

describe('monthly reports in the sitemap', () => {
  it('starts where the reports start', () => {
    expect(REPORTS_FROM).toBe(REPORT_START);
  });

  it('lists the finished months only, in Swedish time', () => {
    expect(finishedMonths(DEC_13)).toEqual(['2026-09', '2026-10', '2026-11']);
    // 23:30 on 31 December in Sweden is still December
    expect(finishedMonths(Date.parse('2026-12-31T23:30:00+01:00'))).toEqual(['2026-09', '2026-10', '2026-11']);
    expect(finishedMonths(Date.parse('2027-01-01T00:30:00+01:00'))).toEqual(['2026-09', '2026-10', '2026-11', '2026-12']);
    expect(finishedMonths(Date.parse('2026-09-15T12:00:00+02:00'))).toEqual([]);
  });

  it('takes the bigger kommuner, biggest first', () => {
    const urls = monthReportUrls(DEC_13);
    expect(urls[0]).toBe('https://crimealert.se/kommun/stockholm/2026-11');
    expect(urls).toContain('https://crimealert.se/kommun/malmo/2026-09');
    expect(urls.some((u) => u.includes('/kommun/arjeplog/'))).toBe(false);
    expect(new Set(urls).size).toBe(urls.length);
  });

  it('adds them before the end of the sitemap', () => {
    const out = withMonthReports('<urlset>\n  <url><loc>https://crimealert.se/</loc></url>\n</urlset>\n', DEC_13);
    expect(out).toContain('<loc>https://crimealert.se/kommun/goteborg/2026-10</loc>');
    expect(out.trim().endsWith('</urlset>')).toBe(true);
    expect(withMonthReports('not a sitemap', DEC_13)).toBe('not a sitemap');
  });
});
