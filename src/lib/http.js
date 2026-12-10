import { config } from '../config.js';

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36';

const DEFAULT_HEADERS = {
  'User-Agent': UA,
  Accept: '*/*',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function fetchBuffer(url, opts = {}) {
  const {
    headers = {},
    timeout = config.requestTimeout,
    retries = config.retries,
  } = opts;

  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    try {
      const res = await fetch(url, {
        headers: { ...DEFAULT_HEADERS, ...headers },
        signal: ctrl.signal,
        redirect: 'follow',
      });
      if (!res.ok) throw new Error(`HTTP ${res.status} · ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      lastErr = err;
      if (attempt < retries) await sleep(400 * (attempt + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

export async function fetchText(url, opts = {}) {
  const encoding = opts.encoding || 'utf-8';
  const buf = await fetchBuffer(url, opts);

  if (encoding === 'gbk') {
    try {
      return new TextDecoder('gbk').decode(buf);
    } catch {
      // 部分精简版 Node（如 Alpine small-icu）不支持 gbk，退回 iconv-lite
      const iconv = (await import('iconv-lite')).default;
      return iconv.decode(buf, 'gbk');
    }
  }

  return new TextDecoder(encoding).decode(buf);
}

export async function fetchJson(url, opts = {}) {
  const txt = await fetchText(url, { ...opts, encoding: 'utf-8' });
  try {
    return JSON.parse(txt);
  } catch {
    throw new Error(`返回不是合法 JSON：${url} · ${txt.slice(0, 120)}`);
  }
}
