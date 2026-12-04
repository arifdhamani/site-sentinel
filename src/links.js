import pLimit from 'p-limit';

/**
 * Checks link targets once each, however many pages link to them.
 * HEAD first because it's cheap; some servers answer HEAD with 405/403, so retry those with GET.
 */
export class LinkChecker {
  constructor({ concurrency = 8, timeoutMs = 10000, userAgent, fetchImpl = fetch } = {}) {
    this.limit = pLimit(concurrency);
    this.timeoutMs = timeoutMs;
    this.userAgent = userAgent;
    this.fetch = fetchImpl;
    this.cache = new Map();
  }

  check(url) {
    if (!this.cache.has(url)) {
      this.cache.set(url, this.limit(() => this.#probe(url)));
    }
    return this.cache.get(url);
  }

  async #probe(url) {
    let res = await this.#request(url, 'HEAD');
    if (res.status && [403, 405, 501].includes(res.status)) {
      res = await this.#request(url, 'GET');
    }
    return { url, ...res, ok: res.status >= 200 && res.status < 400 };
  }

  async #request(url, method) {
    try {
      const res = await this.fetch(url, {
        method,
        redirect: 'follow',
        signal: AbortSignal.timeout(this.timeoutMs),
        headers: this.userAgent ? { 'user-agent': this.userAgent } : {},
      });
      // drain so the socket can be reused
      if (method === 'GET') await res.arrayBuffer().catch(() => {});
      return { status: res.status };
    } catch (err) {
      return { status: 0, error: err.name === 'TimeoutError' ? 'timeout' : err.cause?.code || err.message };
    }
  }
}
