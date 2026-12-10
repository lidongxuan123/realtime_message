import { fetchJson } from './http.js';

const EM_HEADERS = { Referer: 'https://quote.eastmoney.com/' };

/** 日 K 线，secid 例：1.000001（上证）/0.399001（深成）/100.NDX（纳指） */
export async function emKline(secid, lmt = 140) {
  const url =
    'https://push2his.eastmoney.com/api/qt/stock/kline/get' +
    `?secid=${secid}&klt=101&fqt=1&lmt=${lmt}&end=20500101` +
    '&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58';
  const j = await fetchJson(url, { headers: EM_HEADERS });
  const lines = j?.data?.klines;
  if (!Array.isArray(lines)) return [];
  return lines.map((line) => {
    const p = line.split(',');
    return { date: p[0], open: +p[1], close: +p[2], high: +p[3], low: +p[4] };
  });
}

/** 当日资金流（主力/小单/中单/大单/超大单，单位：元） */
export async function emFlow(secid) {
  const url =
    'https://push2.eastmoney.com/api/qt/stock/fflow/kline/get' +
    `?secid=${secid}&lmt=1&klt=101&fields1=f1,f2,f3,f7` +
    '&fields2=f51,f52,f53,f54,f55,f56';
  const j = await fetchJson(url, { headers: EM_HEADERS });
  const line = j?.data?.klines?.[0];
  if (!line) throw new Error(`资金流数据为空：${secid}`);
  const [date, main, small, medium, large, xlarge] = line.split(',');
  return {
    date,
    main: +main,
    small: +small,
    medium: +medium,
    large: +large,
    xlarge: +xlarge,
  };
}

function normalizeDiff(diff) {
  if (!diff) return [];
  if (Array.isArray(diff)) return diff;
  return Object.values(diff);
}

async function emSectorPage(po, size = 6) {
  const url =
    'https://push2.eastmoney.com/api/qt/clist/get' +
    `?fs=m:90+t:2&fields=f12,f14,f3,f62&pn=1&pz=${size}&po=${po}&np=1&fltt=2&invt=2&fid=f62`;
  const j = await fetchJson(url, { headers: EM_HEADERS });
  return normalizeDiff(j?.data?.diff).map((it) => ({
    name: it.f14,
    pct: Number(it.f3),
    main: Number(it.f62),
  }));
}

/** 行业板块主力资金流入/流出前 N */
export async function emSectors(size = 6) {
  const [inflow, outflow] = await Promise.all([emSectorPage(1, size), emSectorPage(0, size)]);
  if (!inflow.length && !outflow.length) throw new Error('板块资金流数据为空');
  return { inflow, outflow, source: 'eastmoney' };
}

/** 涨停/跌停池。kind: 'ZT' | 'DT' */
export async function emLimitPool(kind, date) {
  const sort = kind === 'DT' ? 'fund:asc' : 'fbt:asc';
  const url =
    `https://push2ex.eastmoney.com/getTopic${kind}Pool` +
    `?ut=7eea3edcaed734bea9cbfc24409ed989&dpt=wz.ztzt&Pageindex=0&pagesize=100` +
    `&sort=${sort}&date=${date}`;
  const j = await fetchJson(url);
  const pool = j?.data?.pool;
  if (!Array.isArray(pool)) return { total: 0, items: [], date };
  const items = pool.map((it) => ({
    name: it.n,
    code: it.c,
    pct: Number(it.zdp),
    price: Number(it.p) / 1000,
    lbc: it.lbc ?? null,
    industry: it.hybk || '',
    amount: Number(it.amount) || 0,
  }));
  return { total: Number(j.data.tc ?? items.length), items, date };
}
