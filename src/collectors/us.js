import { sinaDailyK, sinaHq } from '../lib/sina.js';
import { emFlow } from '../lib/eastmoney.js';
import { kdj, weekChange } from '../lib/indicators.js';

const INDICES = [
  ['纳斯达克', 'gb_ixic', '.IXIC'],
  ['道琼斯', 'gb_dji', '.DJI'],
  ['标普500', 'gb_inx', '.INX'],
];

const GIANTS = [
  ['苹果', 'gb_aapl', 'AAPL'],
  ['微软', 'gb_msft', 'MSFT'],
  ['英伟达', 'gb_nvda', 'NVDA'],
  ['亚马逊', 'gb_amzn', 'AMZN'],
  ['谷歌', 'gb_googl', 'GOOGL'],
  ['Meta', 'gb_meta', 'META'],
  ['特斯拉', 'gb_tsla', 'TSLA'],
];

export async function collectUS() {
  const result = { indices: [], giants: [], flows: { ndx: null, spx: null }, kdj: {} };

  // 1) 三大指数（新浪美股行情）
  try {
    const codes = INDICES.map(([, code]) => code);
    const hq = await sinaHq(codes);
    for (const [name, code] of INDICES) {
      const f = hq[code];
      if (!f || f.length < 5) continue;
      result.indices.push({
        name,
        price: Number(f[1]),
        pct: Number(f[2]),
        change: Number(f[4]),
        time: f[3] || '',
      });
    }
  } catch {
    /* 暂缺 */
  }

  // 2) 七大巨头：现价、当日涨跌、近一周涨跌幅（日 K 计算）
  try {
    const hq = await sinaHq(GIANTS.map(([, code]) => code));
    const weekly = await Promise.all(
      GIANTS.map(([, , symbol]) => sinaDailyK(symbol, { limit: 40 }).catch(() => []))
    );
    GIANTS.forEach(([name, code, symbol], i) => {
      const f = hq[code];
      if (!f || f.length < 5) return;
      result.giants.push({
        name,
        symbol,
        price: Number(f[1]),
        pct: Number(f[2]),
        weekPct: weekChange(weekly[i], 5),
      });
    });
  } catch {
    /* 暂缺 */
  }

  // 3) 纳指 / 标普资金流：指数本身无主力资金数据，用 QQQ / SPY 作为代理
  for (const [key, secid] of [
    ['ndx', '105.QQQ'],
    ['spx', '107.SPY'],
  ]) {
    try {
      result.flows[key] = await emFlow(secid);
    } catch {
      result.flows[key] = null;
    }
  }

  // 4) 纳指 / 标普 / 道指 KDJ（新浪日 K）
  for (const [name, , symbol] of INDICES) {
    try {
      const bars = await sinaDailyK(symbol, { limit: 140 });
      const value = kdj(bars);
      if (value) {
        result.kdj[name] = { ...value, spark: bars.slice(-30).map((b) => b.close) };
      }
    } catch {
      /* 暂缺 */
    }
  }

  return result;
}
