// Finished HTML for the pages search engines and Google's ad review read: the start page, the guides
// the kommun pages and the bigger kommuners' monthly reports. The site is drawn by React in the browser, so without this every page is sent
// out empty. The build (vite.config, prerenderPages) writes each page to dist/<path>/index.html with
// its text inside #root; React replaces it as soon as the app starts. Only text the live pages show,
// taken from the same sources, so what a crawler reads is what a visitor sees.
import { GUIDES, parseLinks, type Guide } from '@/content/guides';
import { FAQ_ITEMS, faqAnswerText } from '@/components/landing/faqItems';
import { SWEDISH_KOMMUNER } from '@/data/kommuner';
import { kommunerByLetter, kommunFaq, kommunLongName, kommunPath, neighbourKommuner } from '@/lib/kommunPages';
import { monthLabel } from '@/lib/monthlyReport';
import { monthReportPages } from '@/lib/sitemapMonths';

export interface StaticPage {
  /** "/" or "/guider/..." */
  path: string;
  title: string;
  description: string;
  /** The page's text, put inside #root */
  html: string;
}

const SITE = 'https://crimealert.se';

export const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const link = (href: string, label: string) => {
  const external = /^https?:\/\//.test(href);
  return `<a href="${escapeHtml(href)}"${external ? ' rel="noopener noreferrer"' : ''}>${escapeHtml(label)}</a>`;
};

/** Text with [label](href) links, as HTML */
const rich = (text: string) =>
  parseLinks(text).map((p) => (typeof p === 'string' ? escapeHtml(p) : link(p.href, p.label))).join('');

const nav = `<nav aria-label="Huvudmeny"><p>${link('/', 'CrimeAlert')} · ${link('/karta', 'Karta')} · ${link('/flode', 'Flöde')} · ${link('/kommun', 'Kommuner')} · ${link('/guider', 'Guider')} · ${link('/statistik', 'Brottsstatistik')} · ${link('/prisplan', 'Prisplan')}</p></nav>`;
const footer = `<footer><p>${link('/om-oss', 'Om oss')} · ${link('/for-kommuner', 'För kommuner och organisationer')} · ${link('/sekretesspolicy', 'Sekretesspolicy')} · ${link('/villkor', 'Användarvillkor')} · ${link('mailto:kontakt@crimealert.se', 'kontakt@crimealert.se')}</p><p>CrimeAlert är en fristående tjänst och inte en del av Polisen. Vid nödläge, ring 112.</p></footer>`;

/** Readable without the app's styles, in the page's own colours, until React takes over */
const STYLE =
  '[data-prerendered]{max-width:680px;margin:0 auto;padding:88px 20px 64px;font-family:Inter,system-ui,sans-serif;font-size:17px;line-height:1.6}' +
  '[data-prerendered] h1{font-size:34px;line-height:1.15;font-weight:800;margin:28px 0 12px}' +
  '[data-prerendered] h2{font-size:22px;font-weight:700;margin:32px 0 8px}' +
  '[data-prerendered] h3{font-size:18px;font-weight:600;margin:20px 0 4px}' +
  '[data-prerendered] p{margin:0 0 12px}' +
  '[data-prerendered] ul{list-style:disc;padding-left:22px;margin:0 0 12px}' +
  '[data-prerendered] a{text-decoration:underline;text-underline-offset:3px}' +
  '[data-prerendered] nav,[data-prerendered] footer{font-size:15px;opacity:.8}' +
  '[data-prerendered] footer{margin-top:48px}';

/** Readable without the app's styles, in the page's own colours, until React takes over */
const frame = (path: string, body: string) =>
  `<div data-prerendered="${escapeHtml(path)}"><style>${STYLE}</style>${nav}<main>${body}</main>${footer}</div>`;

const guideList = () =>
  `<ul>${GUIDES.map((g) => `<li>${link(`/guider/${g.slug}`, g.title)}: ${escapeHtml(g.description)}</li>`).join('')}</ul>`;

const BIG_KOMMUNER = ['Stockholm', 'Göteborg', 'Malmö', 'Uppsala', 'Västerås', 'Örebro', 'Linköping', 'Helsingborg', 'Jönköping', 'Norrköping', 'Lund', 'Umeå'];

function startPage(): StaticPage {
  const faq = FAQ_ITEMS.map((item) => `<h3>${escapeHtml(item.q)}</h3><p>${escapeHtml(faqAnswerText(item.a))}</p>`).join('');
  return {
    path: '/',
    title: 'CrimeAlert — Livekarta över polishändelser i Sverige',
    description: 'Följ aktuella polisärenden, olyckor och samhällshändelser i realtid på en interaktiv karta. Sök kommun, filtrera kategori och få notiser.',
    html: frame(
      '/',
      `<h1>Aktuell lägesbild, direkt på karta</h1>` +
        `<p>Polisärenden, olyckor och räddningsinsatser i hela Sverige, hämtade löpande och placerade på kartan där de sker.</p>` +
        `<p>${link('/karta', 'Öppna livekartan')} · ${link('/kommun', 'Sök kommun')} · ${link('/alerts', 'Få notiser')}</p>` +
        `<h2>Följ din kommun</h2><p>Varje kommun har en egen sida med det Polisen rapporterat det senaste dygnet och den senaste veckan.</p>` +
        `<ul>${BIG_KOMMUNER.map((k) => `<li>${link(kommunPath(k), `Polisen ${k}`)}</li>`).join('')}</ul>` +
        `<p>${link('/kommun', 'Alla 290 kommuner')}</p>` +
        `<h2>Guider</h2>${guideList()}` +
        `<h2 id="vanliga-fragor">Vanliga frågor</h2>${faq}`,
    ),
  };
}

function guidesPage(): StaticPage {
  return {
    path: '/guider',
    title: 'Guider – trygghet, Polisens händelser och ditt område | CrimeAlert',
    description: 'Guider om hur du ser vad som hänt i ditt område, läser Polisens händelsenotiser, skyddar hemmet mot inbrott och kollar ett område innan du flyttar.',
    html: frame(
      '/guider',
      `<h1>Guider</h1><p>Hur du följer vad som händer där du bor, hur Polisens händelsenotiser ska läsas och vad du själv kan göra för att känna dig tryggare.</p>${guideList()}`,
    ),
  };
}

const updatedLabel = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('sv-SE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Stockholm' });

function guidePage(guide: Guide): StaticPage {
  const sections = guide.sections
    .map(
      (s) =>
        `<h2>${escapeHtml(s.heading)}</h2>` +
        (s.text ?? []).map((t) => `<p>${rich(t)}</p>`).join('') +
        (s.list ? `<ul>${s.list.map((t) => `<li>${rich(t)}</li>`).join('')}</ul>` : ''),
    )
    .join('');
  const others = GUIDES.filter((g) => g.slug !== guide.slug);
  return {
    path: `/guider/${guide.slug}`,
    title: `${guide.title} | CrimeAlert`,
    description: guide.description,
    html: frame(
      `/guider/${guide.slug}`,
      `<article><p>${link('/guider', 'Guider')}</p><h1>${escapeHtml(guide.title)}</h1><p>Uppdaterad ${escapeHtml(updatedLabel(guide.updated))}</p><p>${escapeHtml(guide.intro)}</p>${sections}</article>` +
        `<h2>Fler guider</h2><ul>${others.map((g) => `<li>${link(`/guider/${g.slug}`, g.title)}</li>`).join('')}</ul>`,
    ),
  };
}

function kommunerPage(): StaticPage {
  const groups = kommunerByLetter()
    .map(([letter, names]) => `<h2>${escapeHtml(letter)}</h2><p>${names.map((n) => link(kommunPath(n), n)).join(' · ')}</p>`)
    .join('');
  return {
    path: '/kommun',
    title: 'Polisens händelser per kommun – alla 290 kommuner | CrimeAlert',
    description: 'Välj kommun och se Polisens händelser just nu: brott, bränder och olyckor i alla Sveriges 290 kommuner, uppdaterat var femte minut.',
    html: frame('/kommun', `<h1>Kommuner</h1><p>Välj en kommun och se det senaste som Polisen rapporterat där, dygnet och veckan i siffror.</p>${groups}`),
  };
}

function kommunPage(name: string): StaticPage {
  const long = kommunLongName(name);
  const faq = kommunFaq(name, null).map(({ q, a }) => `<h3>${escapeHtml(q)}</h3><p>${escapeHtml(a)}</p>`).join('');
  const near = neighbourKommuner(name);
  return {
    path: kommunPath(name),
    title: `Polisen ${name} idag – händelser just nu | CrimeAlert`,
    description: `Polisens händelser i ${long} idag och senaste veckan: brott, bränder och olyckor, uppdaterat var femte minut. Se dem på kartan och få notiser.`,
    html: frame(
      kommunPath(name),
      `<p>${link('/kommun', 'Kommuner')}</p><h1>${escapeHtml(name)}</h1>` +
        `<p>Det senaste som Polisen rapporterat i ${escapeHtml(long)}: brott, bränder, olyckor och andra insatser, uppdaterat var femte minut.</p>` +
        `<p>${link(`/karta?kommun=${encodeURIComponent(name)}`, `Visa ${name} på kartan`)} · ${link('/alerts', `Få notiser för ${name}`)}</p>` +
        `<h2>Vanliga frågor om ${escapeHtml(name)}</h2>${faq}` +
        (near.length ? `<h2>Kommuner i närheten</h2><ul>${near.map((n) => `<li>${link(kommunPath(n), n)}</li>`).join('')}</ul>` : '') +
        `<h2>Guider</h2>${guideList()}`,
    ),
  };
}

/** A monthly report's title, description and links; its numbers are fetched when the page opens */
function monthPage({ kommun, month, path }: { kommun: string; month: string; path: string }): StaticPage {
  const label = monthLabel(month);
  const long = kommunLongName(kommun);
  const near = neighbourKommuner(kommun);
  return {
    path,
    title: `Polisen ${kommun} ${label} – månadsrapport | CrimeAlert`,
    description: `Polisens händelser i ${kommun} i ${label}: antal, vanligaste händelserna och utvecklingen dag för dag.`,
    html: frame(
      path,
      `<p>${link('/kommun', 'Kommuner')} · ${link(kommunPath(kommun), kommun)}</p><h1>${escapeHtml(`${kommun} i ${label}`)}</h1>` +
        `<p>Månadsrapport över det Polisen rapporterat i ${escapeHtml(long)} i ${escapeHtml(label)}: hur många händelser, vilka sorter som var vanligast, var de skedde och hur det såg ut dag för dag.</p>` +
        `<p>Uppgifterna är Polisens händelsenotiser, ett urval av Polisens insatser och inte all brottslighet.</p>` +
        `<p>${link(kommunPath(kommun), `Det senaste i ${kommun}`)} · ${link(`/karta?kommun=${encodeURIComponent(kommun)}`, `Visa ${kommun} på kartan`)} · ${link('/alerts', `Få notiser för ${kommun}`)}</p>` +
        (near.length ? `<h2>Kommuner i närheten</h2><ul>${near.map((n) => `<li>${link(kommunPath(n), n)}</li>`).join('')}</ul>` : '') +
        `<h2>Guider</h2>${guideList()}`,
    ),
  };
}

export function staticPages(now = Date.now()): StaticPage[] {
  return [startPage(), guidesPage(), ...GUIDES.map(guidePage), kommunerPage(), ...SWEDISH_KOMMUNER.map(kommunPage), ...monthReportPages(now).map(monthPage)];
}

/** Empties #root before the first paint when the address is not the page the text was written for */
export const CLEAR_ELSEWHERE =
  "(function(){var r=document.getElementById('root'),p=r&&r.firstElementChild,h=location.pathname.replace(/\\/+$/,'')||'/';if(p&&p.getAttribute('data-prerendered')!==decodeURIComponent(h))r.innerHTML='';})();";

/** The built index.html with this page's title, description, canonical address and text */
export function renderPage(template: string, page: StaticPage): string {
  const title = escapeHtml(page.title);
  const description = escapeHtml(page.description);
  const canonical = `${SITE}${page.path === '/' ? '/' : page.path}`;
  let out = template
    .replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${description}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${title}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${description}$2`)
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${title}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${description}$2`);
  // Not on the start page: its file is also what the host sends for every address it has no file for
  if (page.path !== '/' && !out.includes('rel="canonical"')) out = out.replace('</title>', `</title>\n    <link rel="canonical" href="${canonical}" />`);
  if (!out.includes('<div id="root"></div>')) throw new Error('index.html has no empty #root to fill');
  // index.html is also what the host sends for every other address (/karta, the app): there the
  // text is taken out again before anything is drawn
  return out.replace('<div id="root"></div>', `<div id="root">${page.html}</div>\n    <script>${CLEAR_ELSEWHERE}</script>`);
}
