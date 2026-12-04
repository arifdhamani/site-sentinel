# site-sentinel

[![CI](https://github.com/arifdhamani/site-sentinel/actions/workflows/ci.yml/badge.svg)](https://github.com/arifdhamani/site-sentinel/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-%3E%3D20-339933)
![License](https://img.shields.io/badge/license-MIT-green)

Point it at a homepage or a `sitemap.xml`. It opens every page in headless Chromium and reports:

- **Broken links**: internal and external, each target checked once no matter how many pages link to it
- **Accessibility**: WCAG 2.1 AA violations via [axe-core](https://github.com/dequelabs/axe-core)
- **SEO basics**: title length, meta description, `lang`, canonical, viewport, `noindex`, `h1` count
- **Images**: missing `alt`, over-budget file size, PNG/JPG that should be WebP, images served far larger than displayed

You get a single self-contained HTML report you can attach to a ticket, plus `report.json` for anything
downstream.

![report screenshot](docs/report.png)

## Why

On a large banking website (thousands of pages, three locales) the pre-release checklist was mostly
manual: click every link in the release, eyeball alt text, run an accessibility extension page by page.
Most of that is mechanical. This tool does the mechanical part so manual testing time goes to the
things a script can't judge.

It's also meant to run in CI: `--fail-on serious` exits non-zero so a pull request that introduces a
missing label or a dead link gets blocked before it ships.

## Quick start

```bash
git clone https://github.com/arifdhamani/site-sentinel.git
cd site-sentinel
npm install
npx playwright install chromium

node bin/site-sentinel.js https://example.com/ --max-pages 30
node bin/site-sentinel.js https://example.com/sitemap.xml --fail-on serious
```

```
scanning http://localhost:4173/ ...
  ✓   1  http://localhost:4173/  0 on-page issues, 55 ms
  •   2  http://localhost:4173/about  8 on-page issues, 42 ms
  •   3  http://localhost:4173/blog/rates-update  10 on-page issues, 49 ms
  ✗   4  http://localhost:4173/careers  1 on-page issue, 31 ms

4 pages, 5 links checked, score 81/100
  3 critical  7 serious  5 moderate  6 minor
  report: sentinel-report/report.html

10 finding(s) at or above "serious"
```

Try it against the bundled demo site (it has defects on purpose): `npm run demo`.

## Options

| Flag | Default | |
|---|---|---|
| `-n, --max-pages` | 50 | stop after N pages |
| `-c, --concurrency` | 3 | pages scanned in parallel |
| `-o, --out` | `sentinel-report` | output folder |
| `--max-image-kb` | 200 | image weight budget |
| `--no-external` | | only check same-domain links |
| `--fail-on` | | `critical`, `serious`, `moderate` or `minor` |
| `--user-agent` | | some WAFs block the default headless UA |

Exit codes: `0` ok, `1` findings at or above `--fail-on`, `2` the scan itself failed.

## In a GitHub Actions pipeline

```yaml
- uses: actions/setup-node@v4
  with: { node-version: 20 }
- run: npx --yes github:arifdhamani/site-sentinel https://staging.example.com/sitemap.xml --fail-on serious
- uses: actions/upload-artifact@v4
  if: always()
  with: { name: sentinel-report, path: sentinel-report/ }
```

## As a library

```js
import { scan } from 'site-sentinel/src/index.js';

const result = await scan('https://example.com/sitemap.xml', { maxPages: 100, checkExternal: false });
console.log(result.summary.score, result.summary.bySeverity);
```

## How it works

```
discover.js   sitemap / sitemap-index expansion, URL normalisation
index.js      worker pool over a growing queue; each page: goto -> collect DOM data -> axe -> checks
links.js      HEAD-then-GET link prober with a shared cache and concurrency limit
checks.js     pure functions: page data in, findings out (easy to unit test)
report.js     HTML + JSON output
```

Findings use axe's severity scale (`critical > serious > moderate > minor`) for every category so they
sort and filter together. The health score is a simple weighted penalty per page. It's for trend
lines, not a compliance verdict.

## Tests

```bash
npm test
```

Unit tests cover the pure checks, sitemap parsing and the link checker with a stubbed `fetch`. The e2e
suite starts a local fixture site (`test/fixtures/site`) with known defects and asserts the crawler
finds exactly those.

## Limitations

- axe catches roughly a third to half of WCAG issues. Keyboard flow, screen reader announcements and
  content clarity still need a person.
- Pages behind login aren't supported yet (planned: `--storage-state` from a Playwright auth file).
- Single-page apps that render routes without `<a href>` won't be crawled beyond the first page. Use
  a sitemap.

## License

MIT
