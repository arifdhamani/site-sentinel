import assert from 'node:assert/strict';
import { test } from 'node:test';

import { atOrAbove, imageChecks, seoChecks } from '../src/checks.js';
import { discover, normalizeUrl } from '../src/discover.js';
import { summarize } from '../src/index.js';
import { LinkChecker } from '../src/links.js';

const goodMeta = {
  title: 'Personal banking accounts', description: 'Open an account online.', canonical: '/', robots: null,
  viewport: 'width=device-width', lang: 'en', h1Count: 1,
};

test('clean page has no SEO findings', () => {
  assert.deepEqual(seoChecks(goodMeta), []);
});

test('missing lang and noindex are serious', () => {
  const f = seoChecks({ ...goodMeta, lang: null, robots: 'noindex, follow' });
  assert.deepEqual(f.map((x) => [x.rule, x.severity]), [['html-lang', 'serious'], ['noindex', 'serious']]);
});

test('image checks: alt, weight, format, oversize', () => {
  const findings = imageChecks([
    { src: 'https://x.test/a.png', alt: null, bytes: 300 * 1024, naturalWidth: 2000, renderedWidth: 400 },
    { src: 'https://x.test/b.webp', alt: '', bytes: 10 * 1024, naturalWidth: 100, renderedWidth: 100 },
  ], { maxImageKb: 200 });
  assert.deepEqual(findings.map((f) => f.rule).sort(), ['img-alt', 'img-format', 'img-oversized', 'img-weight']);
});

test('empty alt is valid (decorative image)', () => {
  assert.equal(imageChecks([{ src: 'https://x.test/d.svg', alt: '' }], { maxImageKb: 200 }).length, 0);
});

test('normalizeUrl drops hash and trailing slash, rejects mailto', () => {
  assert.equal(normalizeUrl('/about/#team', 'https://x.test/'), 'https://x.test/about');
  assert.equal(normalizeUrl('https://x.test/'), 'https://x.test/');
  assert.equal(normalizeUrl('mailto:a@b.c'), null);
});

test('sitemap index is expanded and capped', async () => {
  const docs = {
    'https://x.test/sitemap.xml': '<sitemapindex><sitemap><loc>https://x.test/a.xml</loc></sitemap><sitemap><loc>https://x.test/b.xml</loc></sitemap></sitemapindex>',
    'https://x.test/a.xml': '<urlset><url><loc>https://x.test/1</loc></url><url><loc>https://x.test/2</loc></url></urlset>',
    'https://x.test/b.xml': '<urlset><url><loc>https://x.test/3</loc></url></urlset>',
  };
  const fetchImpl = async (u) => ({ ok: true, text: async () => docs[u] });
  const { mode, urls } = await discover('https://x.test/sitemap.xml', { maxPages: 2, fetchImpl });
  assert.equal(mode, 'sitemap');
  assert.deepEqual(urls, ['https://x.test/1', 'https://x.test/2']);
});

test('link checker retries with GET when HEAD is not allowed, and caches', async () => {
  const calls = [];
  const fetchImpl = async (url, { method }) => {
    calls.push(method);
    return { status: method === 'HEAD' ? 405 : 200, arrayBuffer: async () => new ArrayBuffer(0) };
  };
  const lc = new LinkChecker({ fetchImpl });
  const [a, b] = await Promise.all([lc.check('https://x.test/'), lc.check('https://x.test/')]);
  assert.equal(a.ok, true);
  assert.equal(a, b);
  assert.deepEqual(calls, ['HEAD', 'GET']);
});

test('severity threshold', () => {
  assert.ok(atOrAbove('critical', 'serious'));
  assert.ok(!atOrAbove('minor', 'moderate'));
});

test('summary score drops with severity', () => {
  const s = summarize([{ findings: [{ severity: 'critical', category: 'links', rule: 'r' }] }, { findings: [] }]);
  assert.equal(s.bySeverity.critical, 1);
  assert.equal(s.score, 95);
});
