import AxeBuilder from '@axe-core/playwright';
import { chromium } from 'playwright';

import { axeFindings, imageChecks, linkFinding, seoChecks, SEVERITY } from './checks.js';
import { discover, normalizeUrl } from './discover.js';
import { LinkChecker } from './links.js';

const DEFAULTS = {
  maxPages: 50,
  concurrency: 3,
  maxImageKb: 200,
  checkExternal: true,
  axeTags: ['wcag2a', 'wcag2aa', 'wcag21aa'],
  timeoutMs: 30000,
  onPage: () => {},
};

export async function scan(input, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  const started = Date.now();
  const { mode, urls } = await discover(input, { maxPages: opts.maxPages });
  const origin = new URL(urls[0] ?? input).origin;

  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const context = await browser.newContext({ userAgent: opts.userAgent });
  const linkChecker = new LinkChecker({ userAgent: opts.userAgent });

  const queue = [...urls];
  const seen = new Set(urls.map((u) => normalizeUrl(u)));
  const pages = [];

  // simple worker pool over a growing queue (crawl mode keeps appending)
  async function worker() {
    while (queue.length && pages.length < opts.maxPages) {
      const url = queue.shift();
      const result = await scanPage(context, url, opts);
      pages.push(result);
      opts.onPage(result, pages.length);

      if (mode === 'crawl') {
        for (const href of result.links) {
          const norm = normalizeUrl(href);
          if (norm && new URL(norm).origin === origin && !seen.has(norm) && !looksLikeFile(norm)) {
            seen.add(norm);
            queue.push(norm);
          }
        }
      }
    }
  }
  await Promise.all(Array.from({ length: opts.concurrency }, worker));
  await browser.close();

  // link checking runs after crawling so every target is probed exactly once
  await Promise.all(pages.map(async (page) => {
    const targets = [...new Set(page.links.map((l) => normalizeUrl(l)).filter(Boolean))];
    const checks = await Promise.all(targets
      .filter((t) => opts.checkExternal || new URL(t).origin === origin)
      .map((t) => linkChecker.check(t)));
    for (const link of checks) {
      if (!link.ok) {
        page.findings.push(linkFinding({ ...link, internal: new URL(link.url).origin === origin }));
      }
    }
    page.findings.sort((a, b) => SEVERITY.indexOf(a.severity) - SEVERITY.indexOf(b.severity));
  }));

  return {
    input,
    mode,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
    linksChecked: linkChecker.cache.size,
    pages,
    summary: summarize(pages),
  };
}

async function scanPage(context, url, opts) {
  const page = await context.newPage();
  const imageBytes = new Map();

  page.on('response', async (res) => {
    if (res.request().resourceType() !== 'image') return;
    const len = Number(res.headers()['content-length']);
    if (len) imageBytes.set(res.url(), len);
    else {
      // chunked responses have no content-length; fall back to the body
      try { imageBytes.set(res.url(), (await res.body()).length); } catch { /* aborted */ }
    }
  });

  const result = { url, status: 0, loadMs: 0, findings: [], links: [], meta: {} };
  const t0 = Date.now();
  try {
    const res = await page.goto(url, { waitUntil: 'load', timeout: opts.timeoutMs });
    result.status = res?.status() ?? 0;
    result.loadMs = Date.now() - t0;
    if (result.status >= 400) {
      result.findings.push({ category: 'links', severity: 'critical', rule: 'page-status', message: `Page returned HTTP ${result.status}` });
      return result;
    }

    const data = await page.evaluate(collectPageData);
    result.meta = data.meta;
    result.links = data.links;
    const images = data.images.map((img) => ({ ...img, bytes: imageBytes.get(img.src) }));

    result.findings.push(...seoChecks(data.meta));
    result.findings.push(...imageChecks(images, opts));

    const axe = await new AxeBuilder({ page }).withTags(opts.axeTags).analyze();
    result.findings.push(...axeFindings(axe.violations));
  } catch (err) {
    result.findings.push({ category: 'links', severity: 'critical', rule: 'page-error', message: err.message.split('\n')[0] });
  } finally {
    await page.close();
  }
  return result;
}

// Runs in the browser, so no closures over Node variables.
function collectPageData() {
  const attr = (sel, name) => document.querySelector(sel)?.getAttribute(name) ?? null;
  return {
    meta: {
      title: document.title.trim(),
      description: attr('meta[name="description"]', 'content'),
      canonical: attr('link[rel="canonical"]', 'href'),
      robots: attr('meta[name="robots"]', 'content'),
      viewport: attr('meta[name="viewport"]', 'content'),
      lang: document.documentElement.getAttribute('lang'),
      h1Count: document.querySelectorAll('h1').length,
    },
    links: [...document.querySelectorAll('a[href]')]
      .map((a) => a.href)
      .filter((h) => h.startsWith('http')),
    images: [...document.images].filter((img) => img.currentSrc || img.src).map((img) => ({
      src: img.currentSrc || img.src,
      alt: img.getAttribute('alt'),
      naturalWidth: img.naturalWidth,
      renderedWidth: Math.round(img.getBoundingClientRect().width),
    })),
  };
}

function looksLikeFile(url) {
  return /\.(pdf|zip|jpe?g|png|gif|webp|svg|mp4|docx?|xlsx?)$/i.test(new URL(url).pathname);
}

export function summarize(pages) {
  const bySeverity = Object.fromEntries(SEVERITY.map((s) => [s, 0]));
  const byCategory = {};
  const byRule = {};
  for (const p of pages) {
    for (const f of p.findings) {
      bySeverity[f.severity] = (bySeverity[f.severity] ?? 0) + 1;
      byCategory[f.category] = (byCategory[f.category] ?? 0) + 1;
      byRule[f.rule] = (byRule[f.rule] ?? 0) + 1;
    }
  }
  const total = Object.values(bySeverity).reduce((a, b) => a + b, 0);
  // rough 0-100 health score: critical issues hurt far more than minor ones
  const weights = { critical: 10, serious: 5, moderate: 2, minor: 0.5 };
  const penalty = SEVERITY.reduce((sum, s) => sum + bySeverity[s] * weights[s], 0);
  const score = Math.max(0, Math.round(100 - penalty / Math.max(1, pages.length)));
  return { pages: pages.length, total, score, bySeverity, byCategory, topRules: Object.entries(byRule).sort((a, b) => b[1] - a[1]).slice(0, 8) };
}
