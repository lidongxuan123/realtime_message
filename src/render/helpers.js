export const C = {
  ink: '#171730',
  sub: '#7a7a8e',
  faint: '#a8a2bd',
  up: '#ff2d55',
  down: '#00b578',
  violet: '#7c3aed',
  pink: '#ec4899',
  blue: '#2563eb',
  cyan: '#0891b2',
  amber: '#f59e0b',
  mint: '#10b981',
  line: '#efeaf9',
  cardBg: 'linear-gradient(135deg,#faf8ff 0%,#fff5fa 100%)',
  cardBorder: '#f0e8ff',
};

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

export function isNum(value) {
  return value != null && Number.isFinite(Number(value));
}

export function num(value, digits = 2) {
  if (!isNum(value)) return '—';
  return Number(value).toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** 价格按量级自动选择小数位 */
export function price(value, digits) {
  if (!isNum(value)) return '—';
  const n = Number(value);
  let d = digits;
  if (d == null) d = n < 0.01 ? 6 : n < 1 ? 4 : 2;
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

function compactAbs(n) {
  const abs = Math.abs(n);
  if (abs >= 1e12) return `${(abs / 1e12).toFixed(2)}万亿`;
  if (abs >= 1e8) return `${(abs / 1e8).toFixed(2)}亿`;
  if (abs >= 1e4) return `${(abs / 1e4).toFixed(2)}万`;
  return abs.toFixed(0);
}

export function moneyCny(n) {
  if (!isNum(n)) return '—';
  return `${Number(n) < 0 ? '-' : ''}${compactAbs(n)}`;
}

export function moneyUsd(n) {
  if (!isNum(n)) return '—';
  return `$${Number(n) < 0 ? '-' : ''}${compactAbs(n)}`;
}

export function pctText(v, digits = 2) {
  if (!isNum(v)) return '—';
  const n = Math.abs(Number(v)) < 0.005 ? 0 : Number(v);
  return `${n > 0 ? '+' : ''}${n.toFixed(digits)}%`;
}

export function pctSpan(v) {
  if (!isNum(v)) return `<span style="color:${C.faint}">—</span>`;
  const n = Math.abs(Number(v)) < 0.005 ? 0 : Number(v);
  const color = n >= 0 ? C.up : C.down;
  return `<span style="color:${color};font-weight:800">${pctText(n)}</span>`;
}

export function signedMoney(n, formatter = moneyCny) {
  if (!isNum(n)) return `<span style="color:${C.faint}">—</span>`;
  const value = Number(n);
  const color = value >= 0 ? C.up : C.down;
  return `<span style="color:${color};font-weight:800">${value > 0 ? '+' : '-'}${formatter(Math.abs(value))}</span>`;
}

export function sectionTitle(emoji, title, accent = C.violet, index = '') {
  const badge = index
    ? `<td style="border:0;width:38px;padding:0;vertical-align:middle">` +
      `<div style="width:30px;height:30px;line-height:30px;text-align:center;border-radius:10px;` +
      `background-color:${accent};background-image:linear-gradient(135deg,${accent},${C.pink});` +
      `color:#fff;font-size:11px;font-weight:900;box-shadow:0 6px 16px rgba(124,58,237,.28)">` +
      `${esc(index)}</div></td>`
    : '';

  return (
    `<div style="margin:36px 0 12px">` +
    '<table border="0" style="border:0;border-collapse:collapse"><tr>' +
    badge +
    `<td style="border:0;padding:0 0 0 ${index ? '6px' : '11px'};font-size:19px;` +
    `font-weight:800;color:${C.ink};line-height:1.25">${emoji} ${esc(title)}</td>` +
    '</tr></table>' +
    `<div style="height:3px;width:58px;margin-top:7px;margin-left:${index ? '44px' : '11px'};` +
    `border-radius:99px;background-color:${accent};` +
    `background-image:linear-gradient(90deg,${accent},${C.pink})"></div>` +
    '</div>'
  );
}

export function card(inner, bg = C.cardBg) {
  return (
    `<div style="background:${bg};border:1px solid ${C.cardBorder};border-radius:18px;` +
    `padding:14px 16px;margin:10px 0">${inner}</div>`
  );
}

export function row(label, valueHtml, opts = {}) {
  const { last = false, size = 14 } = opts;
  const border = last ? '' : `border-bottom:1px solid ${C.line};`;
  return (
    '<table style="width:100%;border-collapse:collapse"><tr>' +
    `<td style="padding:9px 0;${border}font-size:${size}px;color:${C.sub};font-weight:600">${label}</td>` +
    `<td style="padding:9px 0;${border}font-size:${size}px;text-align:right;color:${C.ink};font-weight:700">${valueHtml}</td>` +
    '</tr></table>'
  );
}

export function bar(label, value, color, max = 100) {
  if (!isNum(value)) return '';
  const width = Math.max(0, Math.min(100, (Number(value) / max) * 100));
  return (
    '<table style="width:100%;border-collapse:collapse;margin:5px 0"><tr>' +
    `<td style="width:20px;font-size:11px;color:${C.sub};font-weight:700">${esc(label)}</td>` +
    `<td style="padding:0 8px"><div style="height:8px;background:#f1edfa;border-radius:99px;overflow:hidden">` +
    `<div style="width:${width}%;height:8px;border-radius:99px;background:${color}"></div></div></td>` +
    `<td style="width:38px;text-align:right;font-size:11px;font-weight:800;color:${C.ink}">${Math.round(Number(value))}</td>` +
    '</tr></table>'
  );
}

export function pill(text, color, bg) {
  return (
    `<span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;` +
    `font-weight:700;color:${color};background:${bg}">${esc(text)}</span>`
  );
}

/**
 * 静态迷你走势：用 Unicode 块字符表达，纯文字 + 颜色。
 * 百家号编辑器会剥离空 div 的 height/background，文字颜色能完整保留。
 */
export function sparkBars(series, bars = 30) {
  if (!Array.isArray(series) || series.length < 2) return '';
  const vals = series
    .slice(-bars)
    .map(Number)
    .filter((v) => Number.isFinite(v));
  if (vals.length < 2) return '';

  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const levels = '▁▂▃▄▅▆▇█';
  const chars = vals
    .map((v) => levels[Math.min(7, Math.max(0, Math.floor(((v - min) / span) * 7)))])
    .join('');
  const up = vals[vals.length - 1] >= vals[0];
  const color = up ? C.up : C.down;

  return (
    `<div style="margin-top:6px;font-size:12px;line-height:1.35;color:${C.faint}">` +
    `近30日 <span style="color:${color};font-weight:700;letter-spacing:0">${chars}</span></div>`
  );
}

export function statTile(label, value, sub = '', color = C.violet) {
  return (
    '<td style="width:33.33%;padding:4px;vertical-align:top">' +
    `<div style="background:#fff;border:1px solid ${C.cardBorder};border-radius:16px;padding:12px 10px;text-align:center">` +
    `<div style="font-size:11px;color:${C.sub};font-weight:600">${esc(label)}</div>` +
    `<div style="font-size:20px;font-weight:900;color:${color};margin-top:3px;line-height:1.1">${value}</div>` +
    `<div style="font-size:10px;color:${C.faint};margin-top:3px">${sub}</div>` +
    '</div></td>'
  );
}
