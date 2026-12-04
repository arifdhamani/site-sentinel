// Each check takes the data collected for a page and returns a list of findings.
// Severity follows axe's scale so everything sorts together in the report:
// critical > serious > moderate > minor

export const SEVERITY = ['critical', 'serious', 'moderate', 'minor'];

export function seoChecks(meta) {
  const out = [];
  const add = (severity, rule, message) => out.push({ category: 'seo', severity, rule, message });

  if (!meta.title) add('serious', 'title-missing', 'Page has no <title>');
  else if (meta.title.length > 60) add('minor', 'title-length', `Title is ${meta.title.length} chars (search results cut off around 60)`);
  else if (meta.title.length < 10) add('moderate', 'title-length', `Title is only ${meta.title.length} chars`);

  if (!meta.description) add('moderate', 'meta-description', 'No meta description');
  else if (meta.description.length > 160) add('minor', 'meta-description', `Meta description is ${meta.description.length} chars (aim for under 160)`);

  if (meta.h1Count === 0) add('moderate', 'h1', 'No <h1> on the page');
  if (meta.h1Count > 1) add('minor', 'h1', `${meta.h1Count} <h1> elements; usually one is clearer`);
  if (!meta.lang) add('serious', 'html-lang', '<html> has no lang attribute');
  if (!meta.canonical) add('minor', 'canonical', 'No canonical link');
  if (!meta.viewport) add('serious', 'viewport', 'No viewport meta tag; mobile layout will be zoomed out');
  if (/noindex/i.test(meta.robots || '')) add('serious', 'noindex', 'Page is marked noindex');
  return out;
}

export function imageChecks(images, { maxImageKb }) {
  const out = [];
  for (const img of images) {
    const name = img.src.split('/').pop().split('?')[0] || img.src;
    if (img.alt === null) {
      out.push({ category: 'images', severity: 'serious', rule: 'img-alt', message: `${name} has no alt attribute`, target: img.src });
    }
    if (img.bytes && img.bytes > maxImageKb * 1024) {
      out.push({
        category: 'images', severity: 'moderate', rule: 'img-weight',
        message: `${name} is ${Math.round(img.bytes / 1024)} KB (budget ${maxImageKb} KB)`, target: img.src,
      });
    }
    if (img.bytes > 50 * 1024 && /\.(png|jpe?g)$/i.test(new URL(img.src).pathname)) {
      out.push({ category: 'images', severity: 'minor', rule: 'img-format', message: `${name} could be served as WebP/AVIF`, target: img.src });
    }
    if (img.naturalWidth && img.renderedWidth && img.naturalWidth > img.renderedWidth * 2.5) {
      out.push({
        category: 'images', severity: 'minor', rule: 'img-oversized',
        message: `${name} is ${img.naturalWidth}px wide but shown at ${img.renderedWidth}px`, target: img.src,
      });
    }
  }
  return out;
}

export function linkFinding(link) {
  const severity = link.internal ? 'serious' : 'moderate';
  const status = link.status ? `HTTP ${link.status}` : link.error;
  return { category: 'links', severity, rule: 'broken-link', message: `${link.url} (${status})`, target: link.url };
}

export function axeFindings(violations) {
  return violations.map((v) => ({
    category: 'a11y',
    severity: v.impact || 'minor',
    rule: v.id,
    message: `${v.help} (${v.nodes.length} element${v.nodes.length === 1 ? '' : 's'})`,
    helpUrl: v.helpUrl,
    target: v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(', '),
  }));
}

export function atOrAbove(severity, threshold) {
  return SEVERITY.indexOf(severity) <= SEVERITY.indexOf(threshold);
}
