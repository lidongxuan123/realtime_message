/** 经典 KDJ（9,3,3） */
export function kdj(bars, { n = 9, kSmooth = 3, dSmooth = 3 } = {}) {
  if (!Array.isArray(bars) || bars.length < n) return null;

  let K = 50;
  let D = 50;
  let prevK = K;
  let prevD = D;
  let J = 50;

  for (let i = 0; i < bars.length; i++) {
    const start = Math.max(0, i - n + 1);
    const win = bars.slice(start, i + 1);
    const hh = Math.max(...win.map((b) => b.high));
    const ll = Math.min(...win.map((b) => b.low));
    const close = bars[i].close;
    const rsv = hh === ll ? 50 : ((close - ll) / (hh - ll)) * 100;

    prevK = K;
    prevD = D;
    K = (K * (kSmooth - 1) + rsv) / kSmooth;
    D = (D * (dSmooth - 1) + K) / dSmooth;
    J = 3 * K - 2 * D;
  }

  const state = K >= 80 ? '超买区' : K <= 20 ? '超卖区' : '中性区';
  let trend = '多头排列';
  if (K > prevK && D <= prevD) trend = '金叉迹象';
  else if (K < prevK && D >= prevD) trend = '死叉迹象';
  else if (K < D) trend = '空头排列';

  return {
    k: round(K),
    d: round(D),
    j: round(J),
    state,
    trend,
    date: bars.at(-1).date,
    close: round(bars.at(-1).close),
  };
}

/** 近 N 个交易日涨跌幅（默认 5 个交易日 ≈ 一周） */
export function weekChange(bars, days = 5) {
  if (!Array.isArray(bars) || bars.length <= days) return null;
  const last = bars.at(-1).close;
  const before = bars.at(-1 - days).close;
  if (!before) return null;
  return round(((last - before) / before) * 100);
}

function round(n, digits = 2) {
  const p = 10 ** digits;
  return Math.round(n * p) / p;
}
