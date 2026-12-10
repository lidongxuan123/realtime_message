import { isNum, num, price, moneyCny, moneyUsd, pctText } from './helpers.js';
import { renderTitle } from './article.js';

export function renderText(data) {
  const lines = [];
  lines.push(renderTitle(data));
  lines.push('');

  const a = data.ashare;
  lines.push('【A股行情】');
  if (a?.indices?.length) {
    for (const i of a.indices) lines.push(`${i.name} ${num(i.price)} ${pctText(i.pct)}`);
  } else lines.push('指数行情暂缺');
  if (a?.limit) {
    lines.push(`涨停 ${a.limit.ztCount} 家，跌停 ${a.limit.dtCount} 家`);
    if (a.limit.zt.length) lines.push(`强势股：${a.limit.zt.map((x) => x.name).join('、')}`);
  }
  if (a?.flow) {
    lines.push(`机构/主力净流入：${signed(a.flow.main, moneyCny)}`);
    lines.push(`散户（小单+中单）：${signed(a.flow.retail, moneyCny)}`);
  }
  for (const [name, v] of Object.entries(a?.kdj || {})) {
    lines.push(`${name} KDJ：K ${v.k.toFixed(1)} / D ${v.d.toFixed(1)} / J ${v.j.toFixed(1)}（${v.state}，${v.trend}）`);
  }
  if (a?.sectors) {
    const tag = a.sectors.source === 'eastmoney' ? '主力净流入' : '涨幅';
    lines.push(`板块${tag}前列：${(a.sectors.inflow || []).slice(0, 5).map((x) => x.name).join('、')}`);
  }
  lines.push('');

  const us = data.us;
  lines.push('【美股行情】');
  if (us?.indices?.length) {
    for (const i of us.indices) lines.push(`${i.name} ${num(i.price)} ${pctText(i.pct)}`);
  } else lines.push('指数行情暂缺');
  if (us?.giants?.length) {
    lines.push('七大巨头：');
    for (const g of us.giants) {
      lines.push(`  ${g.name}（${g.symbol}） $${num(g.price)} 今日 ${pctText(g.pct)} 近一周 ${pctText(g.weekPct)}`);
    }
  }
  if (us?.flows?.ndx) lines.push(`纳指100ETF（QQQ）主力净流入：${signed(us.flows.ndx.main, moneyUsd)}`);
  if (us?.flows?.spx) lines.push(`标普500ETF（SPY）主力净流入：${signed(us.flows.spx.main, moneyUsd)}`);
  for (const [name, v] of Object.entries(us?.kdj || {})) {
    lines.push(`${name} KDJ：K ${v.k.toFixed(1)} / D ${v.d.toFixed(1)} / J ${v.j.toFixed(1)}（${v.state}）`);
  }
  lines.push('');

  const c = data.crypto;
  lines.push('【币圈行情】');
  if (c?.global) {
    lines.push(`总市值 ${moneyUsd(c.global.totalMcap)}，24h 成交额 ${moneyUsd(c.global.totalVolume)}`);
  }
  if (c?.top10?.length) {
    lines.push('市值前 10：');
    for (const x of c.top10) {
      lines.push(`  ${x.rank}. ${x.name}（${x.symbol}） $${price(x.price)} 24h ${pctText(x.pct24)} 成交额 ${moneyUsd(x.volume24)}`);
    }
  }
  if (c?.fear) lines.push(`恐慌贪婪指数：${c.fear.value}（${c.fear.label}）`);
  lines.push('');

  lines.push('【期货行情】');
  if (data.futures?.length) {
    for (const f of data.futures) {
      lines.push(`${f.name} ${num(f.price)} ${f.unit} ${pctText(f.pct)}`);
    }
  } else lines.push('期货数据暂缺');
  lines.push('');

  lines.push('【外汇行情 · 人民币兑换】');
  if (data.forex?.length) {
    for (const f of data.forex) {
      lines.push(`${f.name} 1单位 ≈ ¥${price(f.price, 4)} ${pctText(f.pct)}`);
    }
  } else lines.push('外汇数据暂缺');
  lines.push('');

  lines.push('【宏观信息】');
  if (data.macro?.overseas?.length) {
    lines.push('海外：');
    for (const n of data.macro.overseas) lines.push(`  · ${n.title}`);
  }
  if (data.macro?.domestic?.length) {
    lines.push('国内：');
    for (const n of data.macro.domestic) lines.push(`  · ${n.title}`);
  }
  if (!data.macro?.overseas?.length && !data.macro?.domestic?.length) lines.push('宏观资讯暂缺');
  lines.push('');
  lines.push('数据仅供参考，不构成投资建议。投资有风险，入市需谨慎。');

  return lines.join('\n');
}

function signed(n, formatter) {
  if (!isNum(n)) return '—';
  return `${Number(n) > 0 ? '+' : '-'}${formatter(Math.abs(Number(n)))}`;
}
