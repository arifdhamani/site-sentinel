import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const LABEL = { seo: 'SEO', a11y: 'Accessibility', images: 'Images', links: 'Links' };

export async function writeReports(result, outDir) {
  await mkdir(outDir, { recursive: true });
  const jsonPath = path.join(outDir, 'report.json');
  const htmlPath = path.join(outDir, 'report.html');
  await writeFile(jsonPath, JSON.stringify(result, null, 2));
  await writeFile(htmlPath, renderHtml(result));
  return { jsonPath, htmlPath };
}

export function renderHtml(r) {
  const s = r.summary;
  const scoreClass = s.score >= 85 ? 'good' : s.score >= 60 ? 'ok' : 'bad';

  const pageRows = r.pages
    .map((p) => {
      const counts = ['critical', 'serious', 'moderate', 'minor']
        .map((sev) => {
          const n = p.findings.filter((f) => f.severity === sev).length;
          return `<td class="num ${n ? sev : ''}">${n || ''}</td>`;
        })
        .join('');
      const issues = p.findings
        .map((f) => `<tr class="finding" data-sev="${f.severity}" data-cat="${f.category}">
          <td><span class="pill ${f.severity}">${f.severity}</span></td>
          <td>${LABEL[f.category] ?? f.category}</td>
          <td><code>${esc(f.rule)}</code></td>
          <td>${esc(f.message)}${f.helpUrl ? ` <a href="${esc(f.helpUrl)}" target="_blank" rel="noopener">how to fix</a>` : ''}
            ${f.target ? `<div class="target">${esc(f.target)}</div>` : ''}</td></tr>`)
        .join('');
      return `<details>
        <summary><table class="row"><tr>
          <td class="url">${esc(p.url)}</td><td class="num">${p.status || '—'}</td><td class="num">${p.loadMs ? p.loadMs + ' ms' : ''}</td>${counts}
        </tr></table></summary>
        ${issues ? `<table class="issues">${issues}</table>` : '<p class="clean">No issues found on this page.</p>'}
      </details>`;
    })
    .join('');

  const cats = Object.entries(s.byCategory)
    .map(([c, n]) => `<div class="stat"><b>${n}</b><span>${LABEL[c] ?? c}</span></div>`)
    .join('');
  const rules = s.topRules.map(([rule, n]) => `<li><code>${esc(rule)}</code> <span>${n}</span></li>`).join('');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>site-sentinel report: ${esc(r.input)}</title>
<style>
:root{--fg:#101828;--muted:#667085;--line:#eaecf0;--bg:#f9fafb;--critical:#b42318;--serious:#dc6803;--moderate:#ca8504;--minor:#475467}
*{box-sizing:border-box}body{margin:0;font:14px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--fg);background:var(--bg)}
header{background:#fff;border-bottom:1px solid var(--line);padding:24px 32px}h1{font-size:20px;margin:0}
.meta{color:var(--muted);margin-top:4px}main{padding:24px 32px;max-width:1200px}
.cards{display:flex;gap:16px;flex-wrap:wrap;margin-bottom:24px}.card{background:#fff;border:1px solid var(--line);border-radius:10px;padding:16px 20px}
.score{font-size:40px;font-weight:700}.score.good{color:#067647}.score.ok{color:var(--moderate)}.score.bad{color:var(--critical)}
.stat{display:inline-block;margin-right:24px}.stat b{font-size:22px;display:block}.stat span{color:var(--muted)}
.sev b{color:var(--sev)}ul.rules{margin:0;padding:0;list-style:none}ul.rules li{display:flex;justify-content:space-between;gap:24px}
.filters{margin:8px 0 12px}.filters button{border:1px solid var(--line);background:#fff;border-radius:16px;padding:4px 12px;margin-right:6px;cursor:pointer}
.filters button.on{background:var(--fg);color:#fff}
details{background:#fff;border:1px solid var(--line);border-radius:8px;margin-bottom:6px}summary{cursor:pointer;list-style:none;padding:8px 12px}
table{width:100%;border-collapse:collapse}.row td{padding:0 6px}.url{word-break:break-all}.num{width:80px;text-align:right;white-space:nowrap}
td.critical{color:var(--critical);font-weight:600}td.serious{color:var(--serious);font-weight:600}td.moderate{color:var(--moderate)}td.minor{color:var(--minor)}
.issues td{border-top:1px solid var(--line);padding:8px 12px;vertical-align:top}.target{color:var(--muted);font-size:12px;word-break:break-all}
.pill{border-radius:10px;padding:1px 8px;font-size:12px;color:#fff}.pill.critical{background:var(--critical)}.pill.serious{background:var(--serious)}.pill.moderate{background:var(--moderate)}.pill.minor{background:var(--minor)}
.clean{color:#067647;padding:0 12px}.head{display:flex;color:var(--muted);font-size:12px;padding:0 18px}
</style></head><body>
<header><h1>site-sentinel report</h1>
<div class="meta">${esc(r.input)} · ${s.pages} pages · ${r.linksChecked} unique links checked · ${new Date(r.scannedAt).toLocaleString()} · ${(r.durationMs / 1000).toFixed(1)}s</div></header>
<main>
<div class="cards">
  <div class="card"><div class="score ${scoreClass}">${s.score}</div><div class="meta">health score</div></div>
  <div class="card">
    <div class="stat sev" style="--sev:var(--critical)"><b>${s.bySeverity.critical}</b><span>critical</span></div>
    <div class="stat sev" style="--sev:var(--serious)"><b>${s.bySeverity.serious}</b><span>serious</span></div>
    <div class="stat sev" style="--sev:var(--moderate)"><b>${s.bySeverity.moderate}</b><span>moderate</span></div>
    <div class="stat sev" style="--sev:var(--minor)"><b>${s.bySeverity.minor}</b><span>minor</span></div>
  </div>
  <div class="card">${cats || '<span class="meta">No issues</span>'}</div>
  <div class="card"><div class="meta">Most common</div><ul class="rules">${rules}</ul></div>
</div>
<div class="filters" id="filters">
  <button data-f="all" class="on">All</button><button data-f="critical">Critical</button><button data-f="serious">Serious</button>
  <button data-f="a11y">Accessibility</button><button data-f="seo">SEO</button><button data-f="images">Images</button><button data-f="links">Links</button>
</div>
<div class="head"><span style="flex:1">Page</span><span class="num">Status</span><span class="num">Load</span><span class="num">Crit</span><span class="num">Serious</span><span class="num">Mod</span><span class="num">Minor</span></div>
${pageRows}
</main>
<script>
document.getElementById('filters').addEventListener('click', (e) => {
  const f = e.target.dataset.f; if (!f) return;
  document.querySelectorAll('#filters button').forEach((b) => b.classList.toggle('on', b === e.target));
  document.querySelectorAll('tr.finding').forEach((tr) => {
    tr.hidden = !(f === 'all' || tr.dataset.sev === f || tr.dataset.cat === f);
  });
  if (f !== 'all') document.querySelectorAll('details').forEach((d) => { d.open = !!d.querySelector('tr.finding:not([hidden])'); });
});
</script>
</body></html>`;
}
