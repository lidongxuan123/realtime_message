import { sinaHq } from '../lib/sina.js';

// 外盘：字段 0 最新价，7 昨收，13 名称
const HF = [
  ['黄金（纽约）', 'hf_GC', '美元/盎司'],
  ['白银（纽约）', 'hf_SI', '美元/盎司'],
  ['铜（伦铜）', 'hf_CAD', '美元/吨'],
  ['原油（布伦特）', 'hf_OIL', '美元/桶'],
];

// 内盘：字段 0 名称，5 昨收，8 最新价，10 昨结算
const NF = [
  ['铝（沪铝）', 'nf_AL0', '元/吨'],
  ['碳酸锂（广期所）', 'nf_LC0', '元/吨'],
];

export async function collectFutures() {
  const codes = [...HF, ...NF].map(([, code]) => code);
  const hq = await sinaHq(codes);
  const rows = [];

  for (const [label, code, unit] of HF) {
    const f = hq[code];
    if (!f || f.length < 8) continue;
    const price = Number(f[0]);
    const prev = Number(f[7]);
    if (!Number.isFinite(price) || !Number.isFinite(prev) || prev === 0) continue;
    rows.push({ name: label, price, unit, pct: ((price - prev) / prev) * 100 });
  }

  for (const [label, code, unit] of NF) {
    const f = hq[code];
    if (!f || f.length < 11) continue;
    const price = Number(f[8]);
    const prevSettle = Number(f[10]);
    const prevClose = Number(f[5]);
    const base = Number.isFinite(prevSettle) && prevSettle > 0 ? prevSettle : prevClose;
    if (!Number.isFinite(price) || !Number.isFinite(base) || base === 0) continue;
    rows.push({ name: label, price, unit, pct: ((price - base) / base) * 100 });
  }

  // 固定展示顺序：金、银、铜、铝、油、锂
  const order = ['黄金（纽约）', '白银（纽约）', '铜（伦铜）', '铝（沪铝）', '原油（布伦特）', '碳酸锂（广期所）'];
  rows.sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name));
  return rows;
}
