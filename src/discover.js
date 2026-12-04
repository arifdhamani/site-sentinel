import { XMLParser } from 'fast-xml-parser';

const parser = new XMLParser({ ignoreAttributes: true });

/**
 * Resolve the starting input into a list of page URLs.
 * - a sitemap.xml (or sitemap index) is expanded
 * - a plain page URL is returned as-is and the crawler follows same-origin links from it
 */
export async function discover(input, { maxPages, fetchImpl = fetch } = {}) {
  if (/sitemap[^/]*\.xml(\?.*)?$/i.test(input)) {
    const urls = await readSitemap(input, fetchImpl, maxPages);
    return { mode: 'sitemap', urls: urls.slice(0, maxPages) };
  }
  return { mode: 'crawl', urls: [input] };
}

async function readSitemap(url, fetchImpl, limit, depth = 0) {
  if (depth > 2) return []; // nested indexes deeper than this are almost always a misconfiguration
  const res = await fetchImpl(url);
  if (!res.ok) throw new Error(`Sitemap ${url} returned HTTP ${res.status}`);
  const doc = parser.parse(await res.text());

  if (doc.sitemapindex) {
    const children = toArray(doc.sitemapindex.sitemap).map((s) => s.loc);
    const all = [];
    for (const child of children) {
      if (all.length >= limit) break;
      all.push(...(await readSitemap(child, fetchImpl, limit - all.length, depth + 1)));
    }
    return all;
  }
  if (doc.urlset) {
    return toArray(doc.urlset.url).map((u) => String(u.loc).trim());
  }
  throw new Error(`${url} doesn't look like a sitemap`);
}

const toArray = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);

/** Normalise for de-duplication: drop hash, drop trailing slash except root. */
export function normalizeUrl(href, base) {
  try {
    const u = new URL(href, base);
    if (!/^https?:$/.test(u.protocol)) return null;
    u.hash = '';
    if (u.pathname.length > 1 && u.pathname.endsWith('/')) u.pathname = u.pathname.slice(0, -1);
    return u.toString();
  } catch {
    return null;
  }
}
