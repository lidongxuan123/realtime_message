import { sinaCnKline, sinaHq, sinaSectors } from '../lib/sina.js';
import { emFlow, emKline, emLimitPool, emSectors } from '../lib/eastmoney.js';
import { kdj } from '../lib/indicators.js';
import { tradingDateCandidates } from '../lib/time.js';

const INDEX_CODES = [
  ['s_sh000001', '上证指数'],
  ['s_sz399001', '深证成指'],
  ['s_sz399006', '创业板指'],
  ['s_sh000688', '科创50'],
];

const KDJ_INDEX = [
  ['上证指数', '1.000001', 'sh000001'],
  ['深证成指', '0.399001', 'sz399001'],
  ['创业板指', '0.399006', 'sz399006'],
  ['科创50', '1.000688', 'sh000688'],
];

export async function collectAShare() {
  const result = { indices: [], limit: null, flow: null, kdj: {}, sectors: null };

  // 1) 指数行情（新浪）
  try {
    const hq = await sinaHq(INDEX_CODES.map(([code]) => code));
    for (const [code, fallbackName] of INDEX_CODES) {
      const f = hq[code];
      if (!f || f.length < 6) continue;
      result.indices.push({
        name: f[0] || fallbackName,
        price: Number(f[1]),
        change: Number(f[2]),
        pct: Number(f[3]),
        amount: Number(f[5]) * 1e4, // 新浪单位为万元
      });
    }
  } catch {
    /* 保留空数组，渲染层会显示暂缺 */
  }

  // 2) 大盘 KDJ（东方财富日 K，失败时用新浪日 K 兜底）
  for (const [name, secid, sinaSymbol] of KDJ_INDEX) {
    let bars = [];
    try {
      bars = await emKline(secid, 140);
    } catch {
      /* 走新浪兜底 */
    }
    if (bars.length < 10) {
      try {
        bars = await sinaCnKline(sinaSymbol, { limit: 140 });
      } catch {
        /* 忽略单项失败 */
      }
    }
    const value = kdj(bars);
    if (value) {
      result.kdj[name] = { ...value, spark: bars.slice(-30).map((b) => b.close) };
    }
  }

  // 3) 涨停 / 跌停（东方财富涨停池，按交易日回溯）
  for (const date of tradingDateCandidates(5)) {
    try {
      const zt = await emLimitPool('ZT', date);
      if (zt.total > 0) {
        const dt = await emLimitPool('DT', date).catch(() => null);
        result.limit = {
          date,
          ztCount: zt.total,
          dtCount: dt?.total ?? 0,
          zt: zt.items.slice(0, 6),
          dt: (dt?.items ?? []).slice(0, 4),
        };
        break;
      }
    } catch {
      /* 试下一个交易日 */
    }
  }

  // 4) 资金分析：主力（机构）vs 散户（小单+中单），上证+深证合计
  try {
    const [sh, sz] = await Promise.all([emFlow('1.000001'), emFlow('0.399001')]);
    const sum = (k) => sh[k] + sz[k];
    const main = sum('main');
    const small = sum('small');
    const medium = sum('medium');
    result.flow = {
      date: sh.date,
      main,
      retail: small + medium,
      xlarge: sum('xlarge'),
      large: sum('large'),
      small,
      medium,
    };
  } catch {
    /* 资金流接口偶发不可用 */
  }

  // 5) 板块资金流（东方财富优先，新浪板块表现兜底）
  try {
    result.sectors = await emSectors(6);
  } catch {
    try {
      const rows = await sinaSectors();
      const sorted = [...rows].sort((a, b) => b.pct - a.pct);
      const toRow = (r) => ({ name: r.name, pct: r.pct, main: null, amount: r.amount });
      result.sectors = {
        inflow: sorted.filter((r) => r.pct > 0).slice(0, 6).map(toRow),
        outflow: sorted.filter((r) => r.pct < 0).slice(-6).reverse().map(toRow),
        source: 'sina',
      };
    } catch {
      /* 板块数据暂缺 */
    }
  }

  return result;
}
