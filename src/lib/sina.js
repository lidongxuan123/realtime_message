import { fetchText } from './http.js';

const SINA_REFERER = 'https://finance.sina.com.cn';

/** 批量拉取新浪行情，返回 { 代码: [字段...] } */
export async function sinaHq(codes) {
  const url = `https://hq.sinajs.cn/list=${codes.join(',')}`;
  const text = await fetchText(url, {
    encoding: 'gbk',
    headers: { Referer: SINA_REFERER },
  });
  const out = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/var hq_str_([\w]+)="([^"]*)"/);
    if (m) out[m[1]] = m[2] ? m[2].split(',') : [];
  }
  return out;
}

/** 美股/美股指数日线（新浪），返回 [{date, open, close, high, low}] */
export async function sinaDailyK(symbol, { limit = 140 } = {}) {
  const url =
    'https://stock.finance.sina.com.cn/usstock/api/jsonp.php/var%20_=/' +
    `US_MinKService.getDailyK?symbol=${encodeURIComponent(symbol)}&___qn=3`;
  const txt = await fetchText(url, { headers: { Referer: SINA_REFERER } });
  const m = txt.match(/var\s+_\s*=\s*\((.*)\)\s*;?\s*$/s) || txt.match(/var\s+_\s*=\s*\((\[.*\])\)/s);
  if (!m) return [];
  let arr;
  try {
    arr = JSON.parse(m[1]);
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];
  return arr.slice(-limit).map((r) => ({
    date: r.d,
    open: Number(r.o),
    close: Number(r.c),
    high: Number(r.h),
    low: Number(r.l),
  }));
}

/** A 股指数/个股日线（新浪），返回 [{date, open, close, high, low}] */
export async function sinaCnKline(symbol, { limit = 140 } = {}) {
  const url =
    'https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData' +
    `?symbol=${encodeURIComponent(symbol)}&scale=240&ma=no&datalen=${limit}`;
  const txt = await fetchText(url, { headers: { Referer: SINA_REFERER } });
  let arr;
  try {
    arr = JSON.parse(txt);
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];
  return arr.map((r) => ({
    date: r.day,
    open: Number(r.open),
    close: Number(r.close),
    high: Number(r.high),
    low: Number(r.low),
  }));
}

/** 新浪行业板块（备用数据源），返回 [{name, pct, amount}] */
export async function sinaSectors() {
  const url = 'https://vip.stock.finance.sina.com.cn/q/view/newSinaHy.php';
  const txt = await fetchText(url, {
    encoding: 'gbk',
    headers: { Referer: SINA_REFERER },
  });
  const m = txt.match(/=\s*(\{.*\})\s*;?\s*$/s);
  if (!m) return [];
  let obj;
  try {
    obj = JSON.parse(m[1]);
  } catch {
    return [];
  }
  const rows = [];
  for (const value of Object.values(obj)) {
    const f = String(value).split(',');
    if (f.length < 8) continue;
    const pct = Number(f[5]);
    const amount = Number(f[7]);
    if (!Number.isFinite(pct)) continue;
    rows.push({ name: f[1], pct, amount: Number.isFinite(amount) ? amount : 0 });
  }
  return rows;
}
