#!/usr/bin/env node
import { Command } from 'commander';
import { readFile } from 'node:fs/promises';

import { atOrAbove, SEVERITY } from '../src/checks.js';
import { scan } from '../src/index.js';
import { writeReports } from '../src/report.js';

const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url)));

const program = new Command()
  .name('site-sentinel')
  .description(pkg.description)
  .version(pkg.version)
  .argument('<url>', 'a page to crawl from, or a sitemap.xml URL')
  .option('-n, --max-pages <n>', 'stop after this many pages', (v) => parseInt(v, 10), 50)
  .option('-c, --concurrency <n>', 'pages scanned in parallel', (v) => parseInt(v, 10), 3)
  .option('-o, --out <dir>', 'report output folder', 'sentinel-report')
  .option('--max-image-kb <kb>', 'flag images heavier than this', (v) => parseInt(v, 10), 200)
  .option('--no-external', 'skip checking links to other domains')
  .option('--fail-on <severity>', `exit 1 if any finding is at or above: ${SEVERITY.join('|')}`)
  .option('--user-agent <ua>', 'custom user agent (some WAFs block headless Chrome)')
  .option('-q, --quiet', 'only print the summary')
  .parse();

const url = program.args[0];
const opts = program.opts();

if (opts.failOn && !SEVERITY.includes(opts.failOn)) {
  console.error(`--fail-on must be one of: ${SEVERITY.join(', ')}`);
  process.exit(2);
}

const color = (code) => (s) => (process.stdout.isTTY ? `\x1b[${code}m${s}\x1b[0m` : s);
const red = color(31), yellow = color(33), green = color(32), dim = color(2);

console.log(dim(`scanning ${url} ...`));

try {
  const result = await scan(url, {
    maxPages: opts.maxPages,
    concurrency: opts.concurrency,
    maxImageKb: opts.maxImageKb,
    checkExternal: opts.external,
    userAgent: opts.userAgent,
    onPage: (page, n) => {
      if (opts.quiet) return;
      const issues = page.findings.length;
      const mark = page.status >= 400 || page.status === 0 ? red('✗') : issues ? yellow('•') : green('✓');
      console.log(`  ${mark} ${String(n).padStart(3)}  ${page.url}  ${dim(`${issues} on-page issue${issues === 1 ? '' : 's'}, ${page.loadMs} ms`)}`);
    },
  });

  const { htmlPath } = await writeReports(result, opts.out);
  const s = result.summary;
  console.log(`\n${s.pages} pages, ${result.linksChecked} links checked, score ${s.score}/100`);
  console.log(`  ${red(`${s.bySeverity.critical} critical`)}  ${yellow(`${s.bySeverity.serious} serious`)}  ${s.bySeverity.moderate} moderate  ${s.bySeverity.minor} minor`);
  console.log(`  report: ${htmlPath}`);

  if (opts.failOn) {
    const blocking = result.pages.flatMap((p) => p.findings).filter((f) => atOrAbove(f.severity, opts.failOn));
    if (blocking.length) {
      console.error(red(`\n${blocking.length} finding(s) at or above "${opts.failOn}"`));
      process.exit(1);
    }
  }
} catch (err) {
  console.error(red(`error: ${err.message}`));
  process.exit(2);
}
