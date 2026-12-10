import { sinaHq } from '../lib/sina.js';

// 新浪外汇字段：8 最新价，9 名称，10 涨跌幅%，11 涨跌额
const FX = [
  ['瑞士法郎', 'CHF', 'fx_schfcny'],
  ['新加坡元', 'SGD', 'fx_ssgdcny'],
  ['美元', 'USD', 'fx_susdcny'],
  ['欧元', 'EUR', 'fx_seurcny'],
  ['英镑', 'GBP', 'fx_sgbpcny'],
  ['加元', 'CAD', 'fx_scadcny'],
  ['澳元', 'AUD', 'fx_saudcny'],
  ['日元', 'JPY', 'fx_sjpycny'],
];

export async function collectForex() {
  const hq = await sinaHq(FX.map(([, , code]) => code));
  const rows = [];

  for (const [name, currency, code] of FX) {
    const f = hq[code];
    if (!f || f.length < 12) continue;
    const price = Number(f[8]);
    const pct = Number(f[10]);
    if (!Number.isFinite(price) || price <= 0) continue;
    rows.push({
      name,
      code: currency,
      price,
      pct: Number.isFinite(pct) ? pct : null,
      per100: price < 1 ? price * 100 : null, // 日元等小面值按 100 单位展示
    });
  }

  return rows;
}
