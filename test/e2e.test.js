// Runs the real crawler (headless Chromium + axe) against the fixture site in test/fixtures/site.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { scan } from '../src/index.js';
import { startFixtureServer } from './fixtures/serve.js';

let server;
let result;
const findings = (path) => result.pages.find((p) => new URL(p.url).pathname === path)?.findings ?? [];
const rules = (path) => findings(path).map((f) => f.rule);

before(async () => {
  server = await startFixtureServer(4173);
  result = await scan('http://localhost:4173/', { maxPages: 10, concurrency: 2 });
});
after(() => server.close());

test('crawls same-origin links but not external ones', () => {
  const paths = result.pages.map((p) => new URL(p.url).pathname).sort();
  assert.deepEqual(paths, ['/', '/about', '/blog/rates-update', '/careers']);
});

test('404 page is reported as critical', () => {
  assert.deepEqual(findings('/careers').map((f) => [f.rule, f.severity]), [['page-status', 'critical']]);
});

test('home page: only the dead links', () => {
  assert.deepEqual(rules('/').sort(), ['broken-link', 'broken-link']);
});

test('about page: missing alt, heavy and oversized image, no description', () => {
  const r = rules('/about');
  for (const rule of ['img-alt', 'img-weight', 'img-format', 'img-oversized', 'meta-description', 'image-alt']) {
    assert.ok(r.includes(rule), `expected ${rule} in ${r}`);
  }
});

test('blog page: lang, noindex, duplicate h1, contrast, unlabeled input', () => {
  const r = rules('/blog/rates-update');
  for (const rule of ['html-lang', 'noindex', 'h1', 'title-length', 'viewport', 'color-contrast', 'label']) {
    assert.ok(r.includes(rule), `expected ${rule} in ${r}`);
  }
});

test('sitemap mode scans exactly the listed URLs', async () => {
  const r = await scan('http://localhost:4173/sitemap.xml', { checkExternal: false });
  assert.equal(r.mode, 'sitemap');
  assert.equal(r.pages.length, 3);
});
