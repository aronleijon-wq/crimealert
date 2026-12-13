import { describe, expect, it } from 'vitest';
import { GUIDES } from '@/content/guides';
import { SWEDISH_KOMMUNER } from '@/data/kommuner';
import { monthReportPages } from '@/lib/sitemapMonths';
import { CLEAR_ELSEWHERE, escapeHtml, renderPage, staticPages } from './pages';

const TEMPLATE = `<html><head><title>Gammal</title><meta name="description" content="gammal"><meta property="og:title" content="gammal"></head><body><div id="root"></div></body></html>`;

describe('the finished pages', () => {
  const pages = staticPages();

  it('cover the start page, the guides, every kommun and the bigger kommuners\' monthly reports, once each', () => {
    expect(monthReportPages().length).toBeGreaterThan(0);
    expect(pages).toHaveLength(1 + 1 + GUIDES.length + 1 + SWEDISH_KOMMUNER.length + monthReportPages().length);
    expect(new Set(pages.map((p) => p.path)).size).toBe(pages.length);
    for (const path of ['/', '/guider', '/kommun', '/kommun/goteborg', `/guider/${GUIDES[0].slug}`, '/kommun/malmo/2026-09']) {
      expect(pages.some((p) => p.path === path), path).toBe(true);
    }
  });

  it('each have a heading, real text and no scripts of their own', () => {
    for (const page of pages) {
      expect(page.html, page.path).toMatch(/<h1>[^<]+<\/h1>/);
      expect(page.html, page.path).not.toMatch(/<script/i);
      expect(page.html.replace(/<[^>]+>/g, ' ').split(/\s+/).length, page.path).toBeGreaterThan(150);
      expect(page.title.length, page.path).toBeGreaterThan(10);
    }
  });

  it('carry the guide text with its links', () => {
    const guide = pages.find((p) => p.path === '/guider/se-vad-som-hant-i-ditt-omrade')!;
    expect(guide.html).toContain('<a href="/kommun/goteborg">Göteborg</a>');
    expect(guide.html).toContain('Polisens notiser är ett urval av insatserna');
  });

  it('escape text, so nothing in it can become markup', () => {
    expect(escapeHtml('<a href="x">&')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;');
  });
});

describe('renderPage', () => {
  const page = { path: '/guider/x', title: 'Rubrik | CrimeAlert', description: 'Om "x"', html: '<div data-prerendered="/guider/x"><h1>x</h1></div>' };

  it('gives the page its own title, description and address, with the text in #root', () => {
    const html = renderPage(TEMPLATE, page);
    expect(html).toContain('<title>Rubrik | CrimeAlert</title>');
    expect(html).toContain('<meta name="description" content="Om &quot;x&quot;">');
    expect(html).toContain('<meta property="og:title" content="Rubrik | CrimeAlert">');
    expect(html).toContain('<link rel="canonical" href="https://crimealert.se/guider/x" />');
    expect(html).toContain('<div id="root"><div data-prerendered="/guider/x"><h1>x</h1></div></div>');
  });

  it('gives the start page no address, since its file is sent for every other address too', () => {
    expect(renderPage(TEMPLATE, { ...page, path: '/' })).not.toContain('rel="canonical"');
  });

  it('refuses a template without an empty #root', () => {
    expect(() => renderPage('<html></html>', page)).toThrow();
  });
});

describe('the text is taken out on other addresses', () => {
  const run = (written: string) => {
    document.body.innerHTML = `<div id="root"><div data-prerendered="${written}"><h1>x</h1></div></div>`;
    new Function(CLEAR_ELSEWHERE)();
    return document.getElementById('root')!.innerHTML;
  };

  it('keeps it on the page it was written for', () => {
    expect(run(window.location.pathname.replace(/\/+$/, '') || '/')).toContain('<h1>x</h1>');
  });

  it('empties #root anywhere else, like /karta in the app', () => {
    expect(run('/guider/en-annan')).toBe('');
  });
});
