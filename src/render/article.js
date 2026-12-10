import {
  C,
  esc,
  isNum,
  num,
  price,
  moneyCny,
  moneyUsd,
  pctSpan,
  signedMoney,
  sectionTitle,
  sparkBars,
  card,
  row,
  pill,
} from './helpers.js';

export function renderTitle(data) {
  return `${data.displayDate} 全球市场早报｜A股 美股 币圈 期货 外汇 一文看懂`;
}

export function renderRichArticle(data) {
  let body = [
    sec('hero', techHeader(data)),
    sec('glance', glance(data)),
    sec('ashare', aShareSection(data.ashare)),
    sec('us', usSection(data.us)),
    sec('crypto', cryptoSection(data.crypto)),
    sec('futures', futuresSection(data.futures)),
    sec('forex', forexSection(data.forex)),
    sec('macro', macroSection(data.macro)),
    sec('footer', footer(data)),
  ].join('');

  // 百家号编辑器会给表格加默认边框，统一压掉
  body = body
    .replace(/<table /g, '<table border="0" ')
    .replace(/border-collapse:collapse/g, 'border:0;border-collapse:collapse')
    .replace(/border-collapse:separate/g, 'border:0;border-collapse:separate')
    .replace(/<td style="/g, '<td style="border:0;')
    .replace(/<td>/g, '<td style="border:0">')
    .replace(/<th style="/g, '<th style="border:0;')
    .replace(/<th>/g, '<th style="border:0">');

  return (
    '<div class="article" style="font-family:-apple-system,BlinkMacSystemFont,\'PingFang SC\',\'Microsoft YaHei\',sans-serif;' +
    `color:${C.ink};line-height:1.65;font-size:15px;max-width:680px;margin:0 auto;padding:12px;` +
    'border-radius:28px;background-color:#f4f6ff;' +
    'background-image:linear-gradient(180deg,#eef1ff 0%,#f7f8ff 280px);' +
    'border:1px solid rgba(124,58,237,.08);box-shadow:0 18px 50px rgba(23,23,48,.10)">' +
    body +
    '</div>'
  );
}

/** 板块包裹：保留锚点，便于预览页和外部页面定位 */
function sec(id, inner) {
  return `<div class="sec" id="sec-${id}">${inner}</div>`;
}

/* -------------------------------- 通用 -------------------------------- */

function missing(text = '数据暂缺，请稍后重试') {
  return `<div style="font-size:13px;color:${C.sub};padding:6px 0">${esc(text)}</div>`;
}

/** 静态科技风头图：纯背景渐变 + 网格，不用绝对定位，兼容百家号编辑器 */
function techHeader(data) {
  const navLabels = ['A股', '美股', '币圈', '期货', '外汇', '宏观'];
  const chips = navLabels
    .map((label, i) => {
      const active = i === 0;
      return (
        `<span style="display:inline-block;margin:0 6px 6px 0;padding:5px 10px;border-radius:999px;` +
        `font-size:11px;font-weight:800;letter-spacing:.5px;` +
        (active
          ? 'color:#fff;background-color:#06b6d4;background-image:linear-gradient(135deg,#7c3aed,#06b6d4);box-shadow:0 0 14px rgba(6,182,212,.4)'
          : 'color:#c7d2fe;background:rgba(30,41,59,.65);border:1px solid rgba(148,163,184,.28)') +
        `">${label}</span>`
      );
    })
    .join('');

  const time = esc(String(data.generatedAt || '').replace('T', ' ').slice(0, 16));

  return (
    '<div style="border-radius:24px;padding:20px 18px 16px;color:#fff;' +
    'background-color:#080b1c;' +
    'background-image:' +
    'radial-gradient(circle at 92% 6%,rgba(236,72,153,.45),transparent 38%),' +
    'radial-gradient(circle at 2% 105%,rgba(6,182,212,.34),transparent 42%),' +
    'linear-gradient(rgba(124,58,237,.16) 1px,transparent 1px),' +
    'linear-gradient(90deg,rgba(124,58,237,.16) 1px,transparent 1px),' +
    'linear-gradient(135deg,#080b1c 0%,#161a3f 48%,#2b103f 100%);' +
    'background-size:auto,auto,28px 28px,28px 28px,auto">' +
    '<table border="0" style="width:100%;border:0;border-collapse:collapse"><tr>' +
    '<td style="border:0;width:24px;padding:0;vertical-align:middle">' +
    '<span style="display:inline-block;width:24px;height:24px;line-height:24px;text-align:center;' +
    'border-radius:8px;background-color:#7c3aed;background-image:linear-gradient(135deg,#7c3aed,#ec4899);' +
    'box-shadow:0 0 14px rgba(124,58,237,.7);vertical-align:middle">⚡</span></td>' +
    '<td style="border:0;padding-left:8px;vertical-align:middle;font-size:13px;font-weight:900;letter-spacing:.5px">' +
    '前沿分析</td>' +
    '<td style="border:0;text-align:right;vertical-align:middle;font-size:10px;font-weight:800;' +
    'letter-spacing:1.5px;color:#67e8f9">' +
    '<span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:#22d3ee;' +
    'box-shadow:0 0 8px #22d3ee;vertical-align:middle"></span> SNAPSHOT</td>' +
    '</tr></table>' +
    '<div style="font-size:11px;letter-spacing:5px;color:#a5b4fc;margin-top:18px;font-weight:700">DAILY MARKET BRIEF</div>' +
    `<div style="font-size:25px;font-weight:900;margin-top:4px;line-height:1.25">${esc(data.displayDate)} · 全球市场早报</div>` +
    '<div style="font-size:12px;color:#c7d2fe;margin-top:8px">A股 · 美股 · 币圈 · 期货 · 外汇 · 宏观</div>' +
    `<div style="margin-top:14px">${chips}</div>` +
    `<div style="font-size:10px;color:#818cf8;margin-top:10px;letter-spacing:.5px">数据快照 ${time} · 市场速览</div>` +
    '</div>'
  );
}

function glance(data) {
  const items = [];
  const sh = data.ashare?.indices?.find((i) => i.name.includes('上证'));
  const limit = data.ashare?.limit;
  if (sh) {
    items.push(
      `<b style="color:${C.violet}">A股</b>　上证 ${num(sh.price)} ${pctSpan(sh.pct)}` +
        (limit ? `　涨停 <b>${limit.ztCount}</b> / 跌停 <b>${limit.dtCount}</b>` : '')
    );
  }

  const nas = data.us?.indices?.find((i) => i.name === '纳斯达克');
  const spx = data.us?.indices?.find((i) => i.name === '标普500');
  if (nas || spx) {
    items.push(
      `<b style="color:${C.blue}">美股</b>　` +
        [nas ? `纳指 ${pctSpan(nas.pct)}` : '', spx ? `标普 ${pctSpan(spx.pct)}` : '']
          .filter(Boolean)
          .join('　')
    );
  }

  const g = data.crypto?.global;
  const fear = data.crypto?.fear;
  if (g) {
    items.push(
      `<b style="color:${C.amber}">币圈</b>　总市值 ${moneyUsd(g.totalMcap)}` +
        (fear ? `　恐慌指数 <b style="color:${fearColor(fear.value)}">${fear.value}</b>` : '')
    );
  }

  const gold = data.futures?.find((f) => f.name.includes('黄金'));
  const oil = data.futures?.find((f) => f.name.includes('原油'));
  if (gold || oil) {
    items.push(
      `<b style="color:${C.mint}">商品</b>　黄金 ${gold ? pctSpan(gold.pct) : '—'}　原油 ${oil ? pctSpan(oil.pct) : '—'}`
    );
  }

  if (!items.length) return '';

  return card(
    `<div style="font-size:13px;font-weight:900;color:${C.violet};margin-bottom:4px">⚡ 今日速览</div>` +
      items
        .map((t) => `<div style="padding:5px 0;font-size:13.5px;color:#3b3b52;line-height:1.6">${t}</div>`)
        .join('')
  );
}

function fearColor(v) {
  if (v <= 24) return '#e11d48';
  if (v <= 44) return '#f59e0b';
  if (v <= 55) return '#8b86a3';
  if (v <= 74) return '#10b981';
  return '#059669';
}

/* -------------------------------- A股 -------------------------------- */

function aShareSection(a) {
  let html = sectionTitle('📈', 'A股行情', C.violet, '01');
  if (!a) return html + card(missing('A股数据暂缺'));

  html += (a.indices?.length
    ? a.indices
        .map((i) => indexCard({ ...i, spark: a.kdj?.[i.name]?.spark }))
        .join('')
    : card(missing('指数行情暂缺')));

  html += limitBlock(a.limit);
  html += flowBlock(a.flow);
  html += kdjCard('📉 大盘 KDJ', a.kdj);
  html += sectorBlock(a.sectors);
  return html;
}

function indexCard(item) {
  const extra = isNum(item.amount) ? `成交 ${moneyCny(item.amount)}` : '';
  const bars = sparkBars(item.spark);

  return (
    `<div style="border:1px solid ${C.cardBorder};background:#fff;border-radius:16px;padding:12px 15px;` +
    'margin:9px 0;box-shadow:0 10px 26px rgba(124,58,237,.08),0 0 0 1px rgba(124,58,237,.04)">' +
    '<table style="width:100%;border-collapse:collapse"><tr>' +
    `<td style="font-size:13px;color:${C.sub};font-weight:700">${esc(item.name)}</td>` +
    `<td style="text-align:right;font-size:10.5px;color:${C.faint}">${extra}</td>` +
    '</tr><tr>' +
    `<td style="padding-top:2px;font-size:24px;font-weight:900;color:${C.ink};letter-spacing:-.5px">${num(item.price)}</td>` +
    `<td style="text-align:right;padding-top:2px;font-size:15px">${pctSpan(item.pct)}</td>` +
    `</tr></table>${bars}</div>`
  );
}

function limitBlock(limit) {
  if (!limit) {
    return card(`<div style="font-size:13px;font-weight:800;color:${C.ink};margin-bottom:4px">🚦 涨跌停</div>${missing('非交易日或数据暂缺')}`);
  }

  const top = limit.zt
    .slice(0, 6)
    .map(
      (it) =>
        `<span style="display:inline-block;margin:3px 5px 3px 0;padding:4px 9px;border-radius:10px;` +
        `background:#fff1f4;color:${C.up};font-size:12px;font-weight:700">${esc(it.name)}` +
        `${it.lbc > 1 ? ` ${it.lbc}连板` : ''}</span>`
    )
    .join('');

  return card(
    `<div style="font-size:13px;font-weight:900;color:${C.ink};margin-bottom:6px">🚦 涨停 / 跌停</div>` +
      '<table style="width:100%;border-collapse:collapse;margin-bottom:6px"><tr>' +
      `<td style="width:50%;text-align:center;padding:6px 0;border-right:1px solid ${C.line}">` +
      `<div style="font-size:11px;color:${C.sub};font-weight:600">涨停家数</div>` +
      `<div style="font-size:32px;font-weight:900;color:${C.up};line-height:1.2">${limit.ztCount}</div></td>` +
      '<td style="text-align:center;padding:6px 0">' +
      `<div style="font-size:11px;color:${C.sub};font-weight:600">跌停家数</div>` +
      `<div style="font-size:32px;font-weight:900;color:${C.down};line-height:1.2">${limit.dtCount}</div></td>` +
      '</tr></table>' +
      (top
        ? `<div style="font-size:10.5px;color:${C.faint};margin-bottom:2px">强势股</div><div>${top}</div>`
        : '')
  );
}

function flowBlock(flow) {
  if (!flow) {
    return card(
      `<div style="font-size:13px;font-weight:900;color:${C.ink};margin-bottom:4px">💰 资金分析</div>${missing('资金流数据暂缺')}`
    );
  }
  return card(
    `<div style="font-size:13px;font-weight:900;color:${C.ink};margin-bottom:2px">💰 今日资金（沪+深）</div>` +
      row('机构 / 主力净流入', signedMoney(flow.main)) +
      row('散户（小单+中单）', signedMoney(flow.retail)) +
      row('超大单', signedMoney(flow.xlarge)) +
      row('大单', signedMoney(flow.large), { last: true }) +
      `<div style="font-size:10.5px;color:${C.faint};margin-top:6px">主力 = 超大单 + 大单；散户 = 小单 + 中单</div>`
  );
}

function kdjCard(title, kdjMap) {
  const list = Object.entries(kdjMap || {});
  if (!list.length) {
    return card(`<div style="font-size:13px;font-weight:900;color:${C.ink};margin-bottom:4px">${title}</div>${missing('KDJ 数据暂缺')}`);
  }

  const accent = { 超买区: C.up, 超卖区: C.down, 中性区: C.violet };
  const body = list
    .map(([name, v], idx) => {
      const rows = [
        ['K', v.k, C.violet],
        ['D', v.d, C.blue],
        ['J', Math.max(0, Math.min(100, v.j)), C.pink],
      ]
        .map(
          ([label, value, color]) =>
            '<tr>' +
            `<td style="border:0;width:16px;font-size:11px;color:${C.sub}">${label}</td>` +
            `<td style="border:0;font-size:12px;font-weight:800;color:${color};letter-spacing:1px">` +
            `${textBar(value)}</td>` +
            `<td style="border:0;width:32px;text-align:right;font-size:11px;font-weight:800;color:${C.ink}">` +
            `${Math.round(Number(value))}</td>` +
            '</tr>'
        )
        .join('');

      return (
        `<div style="padding:9px 0;${idx < list.length - 1 ? `border-bottom:1px dashed ${C.line};` : ''}">` +
        '<table style="width:100%;border:0;border-collapse:collapse"><tr>' +
        `<td style="border:0;font-size:13px;font-weight:800;color:${C.ink}">${esc(name)}</td>` +
        `<td style="border:0;text-align:right">${pill(v.state, '#fff', accent[v.state] || C.violet)} ` +
        `<span style="font-size:11px;color:${C.sub}">${esc(v.trend)}</span></td>` +
        '</tr></table>' +
        `<table style="width:100%;border:0;border-collapse:collapse;margin-top:4px">${rows}</table>` +
        `<div style="font-size:10.5px;color:${C.faint};margin-top:2px">` +
        `K ${v.k.toFixed(1)} · D ${v.d.toFixed(1)} · J ${v.j.toFixed(1)}</div>` +
        '</div>'
      );
    })
    .join('');

  return card(`<div style="font-size:13px;font-weight:900;color:${C.ink};margin-bottom:2px">${title}</div>${body}`);
}

/** 文字进度条：百家号编辑器会保留文字与颜色，不会像空 div 一样被剥离 */
function textBar(value) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  const filled = Math.round(v / 10);
  return '█'.repeat(filled) + '░'.repeat(10 - filled);
}

function sectorBlock(sectors) {
  if (!sectors) {
    return card(
      `<div style="font-size:13px;font-weight:900;color:${C.ink};margin-bottom:4px">🔥 板块资金</div>${missing('板块数据暂缺')}`
    );
  }

  const isFlow = sectors.source === 'eastmoney' && isNum(sectors.inflow?.[0]?.main);
  const line = (it) =>
    row(esc(it.name), isFlow ? signedMoney(it.main) : pctSpan(it.pct), { size: 13 });

  const inflowTitle = isFlow ? '🔥 主力净流入 TOP' : '🔥 板块表现 TOP';
  const outflowTitle = isFlow ? '🧊 主力净流出 TOP' : '🧊 板块表现靠后';

  return card(
    `<div style="font-size:13px;font-weight:900;color:${C.ink};margin:2px 0">${inflowTitle}</div>` +
      (sectors.inflow || []).slice(0, 5).map(line).join('') +
      `<div style="font-size:13px;font-weight:900;color:${C.ink};margin:12px 0 2px">${outflowTitle}</div>` +
      (sectors.outflow || []).slice(0, 5).map(line).join('') +
      (!isFlow
        ? `<div style="font-size:10.5px;color:${C.faint};margin-top:6px">当前展示板块涨跌表现（资金流接口暂缺）</div>`
        : '')
  );
}

/* -------------------------------- 美股 -------------------------------- */

function usSection(us) {
  let html = sectionTitle('🗽', '美股行情', C.blue, '02');
  if (!us) return html + card(missing('美股数据暂缺'));

  html += us.indices?.length
    ? us.indices
        .map((i) => indexCard({ ...i, amount: null, spark: us.kdj?.[i.name]?.spark }))
        .join('')
    : card(missing('指数行情暂缺'));

  html += giantsTable(us.giants);
  html += usFlowBlock(us.flows);
  html += kdjCard('📉 纳指 / 标普 KDJ', us.kdj);
  return html;
}

function giantsTable(giants) {
  if (!giants?.length) return card(missing('七大巨头数据暂缺'));

  const rows = giants
    .map(
      (g, idx) =>
        '<tr>' +
        `<td style="padding:9px 10px;${idx ? 'border-top:1px solid #f5f1fc;' : ''}font-size:13px;font-weight:700;color:${C.ink}">` +
        `${esc(g.name)} <span style="font-size:10px;color:${C.faint};font-weight:500">${esc(g.symbol)}</span></td>` +
        `<td style="padding:9px 6px;${idx ? 'border-top:1px solid #f5f1fc;' : ''}text-align:right;font-size:12px;font-weight:700;color:${C.ink}">$${num(g.price)}</td>` +
        `<td style="padding:9px 4px;${idx ? 'border-top:1px solid #f5f1fc;' : ''}text-align:right;font-size:12px">${pctSpan(g.pct)}</td>` +
        `<td style="padding:9px 10px;${idx ? 'border-top:1px solid #f5f1fc;' : ''}text-align:right;font-size:12px">${pctSpan(g.weekPct)}</td>` +
        '</tr>'
    )
    .join('');

  return (
    `<div style="border:1px solid ${C.cardBorder};border-radius:16px;overflow:hidden;margin:10px 0;background:#fff">` +
    '<table style="width:100%;border-collapse:collapse">' +
    `<thead><tr style="background:#faf7ff;color:${C.sub};font-size:11px">` +
    '<th style="padding:9px 10px;text-align:left;font-weight:600">七大巨头</th>' +
    '<th style="padding:9px 6px;text-align:right;font-weight:600">股价</th>' +
    '<th style="padding:9px 4px;text-align:right;font-weight:600">今日</th>' +
    '<th style="padding:9px 10px;text-align:right;font-weight:600">近一周</th>' +
    `</tr></thead><tbody>${rows}</tbody></table></div>`
  );
}

function usFlowBlock(flows) {
  if (!flows) return '';
  const { ndx, spx } = flows;
  if (!ndx && !spx) {
    return card(
      `<div style="font-size:13px;font-weight:900;color:${C.ink};margin-bottom:4px">💵 纳指 / 标普资金</div>${missing('主力资金数据暂缺')}`
    );
  }
  return card(
    `<div style="font-size:13px;font-weight:900;color:${C.ink};margin-bottom:2px">💵 纳指 / 标普资金（ETF 代理）</div>` +
      (ndx ? row('纳斯达克100ETF（QQQ）', signedMoney(ndx.main, moneyUsd)) : '') +
      (spx ? row('标普500ETF（SPY）', signedMoney(spx.main, moneyUsd), { last: true }) : '') +
      `<div style="font-size:10.5px;color:${C.faint};margin-top:6px">指数无主力资金口径，以 QQQ / SPY 主力净流入作为代理，单位：美元</div>`
  );
}

/* -------------------------------- 币圈 -------------------------------- */

function cryptoSection(crypto) {
  let html = sectionTitle('💰', '币圈行情', C.amber, '03');
  if (!crypto) return html + card(missing('币圈数据暂缺'));

  const g = crypto.global;
  if (g) {
    html +=
      `<table style="width:100%;border-collapse:separate;border-spacing:0;margin:8px 0"><tr>` +
      `<td style="width:33.33%;padding:0 4px 0 0">${tile('总市值', moneyUsd(g.totalMcap), `24h ${pctSpan(g.mcapChange)}`)}</td>` +
      `<td style="width:33.33%;padding:0 4px">${tile('24h 成交额', moneyUsd(g.totalVolume), '全市场')}</td>` +
      `<td style="width:33.33%;padding:0 0 0 4px">${tile('BTC 占比', `${num(g.btcDominance, 1)}%`, `ETH ${num(g.ethDominance, 1)}%`)}</td>` +
      '</tr></table>';
  }

  html += cryptoTable(crypto.top10);
  html +=
    `<div style="font-size:10.5px;color:${C.faint};margin:-2px 0 4px">` +
    '前十按市值排序；资金活跃度以 24h 成交额衡量。</div>';
  html += fearCard(crypto.fear);
  return html;
}

function tile(label, value, sub) {
  return (
    `<div style="background:linear-gradient(135deg,#fffaf3,#fff4e8);border:1px solid #ffe8cc;border-radius:16px;` +
    `padding:11px 8px;text-align:center;height:100%">` +
    `<div style="font-size:10.5px;color:${C.sub};font-weight:700">${esc(label)}</div>` +
    `<div style="font-size:16px;font-weight:900;color:#b45309;margin-top:2px;line-height:1.2;white-space:nowrap;letter-spacing:-.2px">${value}</div>` +
    `<div style="font-size:10px;color:${C.faint};margin-top:2px">${sub}</div></div>`
  );
}

function cryptoTable(top10) {
  if (!top10?.length) return card(missing('币种数据暂缺'));

  const rows = top10
    .map(
      (c, i) =>
        '<tr>' +
        `<td style="padding:8px 6px;${i ? 'border-top:1px solid #f5f1fc;' : ''}font-size:11px;color:${C.faint};width:16px">${c.rank || i + 1}</td>` +
        `<td style="padding:8px 6px;${i ? 'border-top:1px solid #f5f1fc;' : ''}">` +
        `<div style="font-size:13px;font-weight:800;color:${C.ink}">${esc(c.symbol)}</div>` +
        `<div style="font-size:10px;color:${C.faint}">${esc(c.name)}</div></td>` +
        `<td style="padding:8px 6px;${i ? 'border-top:1px solid #f5f1fc;' : ''}text-align:right;font-size:12px;font-weight:700;color:${C.ink}">$${price(c.price)}</td>` +
        `<td style="padding:8px 4px;${i ? 'border-top:1px solid #f5f1fc;' : ''}text-align:right;font-size:12px">${pctSpan(c.pct24)}</td>` +
        `<td style="padding:8px 6px;${i ? 'border-top:1px solid #f5f1fc;' : ''}text-align:right;font-size:11px;color:${C.sub}">${moneyUsd(c.volume24)}</td>` +
        '</tr>'
    )
    .join('');

  return (
    `<div style="border:1px solid #ffe8cc;border-radius:16px;overflow:hidden;margin:10px 0;background:#fff">` +
    '<table style="width:100%;border-collapse:collapse">' +
    `<thead><tr style="background:#fffaf3;color:${C.sub};font-size:10.5px">` +
    '<th style="padding:9px 6px;text-align:left;font-weight:600"></th>' +
    '<th style="padding:9px 6px;text-align:left;font-weight:600">币种</th>' +
    '<th style="padding:9px 6px;text-align:right;font-weight:600">价格</th>' +
    '<th style="padding:9px 4px;text-align:right;font-weight:600">24h</th>' +
    '<th style="padding:9px 6px;text-align:right;font-weight:600">24h成交额</th>' +
    `</tr></thead><tbody>${rows}</tbody></table></div>`
  );
}

function fearCard(fear) {
  if (!fear) return '';
  const color = fearColor(fear.value);
  return (
    '<div style="background:linear-gradient(135deg,#fff7ed,#fef2f2);border:1px solid #ffe4d6;' +
    'border-radius:18px;padding:16px;margin:10px 0;text-align:center">' +
    '<div style="font-size:10.5px;letter-spacing:2px;color:' + C.sub + ';font-weight:700">FEAR &amp; GREED</div>' +
    `<div style="font-size:46px;font-weight:900;color:${color};line-height:1.15;margin:2px 0">${fear.value}</div>` +
    `<div style="font-size:13px;font-weight:800;color:${color}">${esc(fear.label)}</div>` +
    `<div style="font-size:10.5px;color:${C.faint};margin-top:4px">0 极度恐慌 · 50 中性 · 100 极度贪婪</div>` +
    '</div>'
  );
}

/* -------------------------------- 期货 -------------------------------- */

function futuresSection(rows) {
  let html = sectionTitle('🛢️', '期货行情', C.mint, '04');
  if (!rows?.length) return html + card(missing('期货数据暂缺'));

  const body = rows
    .map(
      (r, i) =>
        '<tr>' +
        `<td style="padding:10px 9px;${i ? 'border-top:1px solid #f2fbf7;' : ''}font-size:13px;font-weight:700;color:${C.ink}">${esc(r.name)}</td>` +
        `<td style="padding:10px 6px;${i ? 'border-top:1px solid #f2fbf7;' : ''}text-align:right;font-size:10.5px;color:${C.faint}">${esc(r.unit)}</td>` +
        `<td style="padding:10px 6px;${i ? 'border-top:1px solid #f2fbf7;' : ''}text-align:right;font-size:13px;font-weight:800;color:${C.ink}">${num(r.price)}</td>` +
        `<td style="padding:10px 9px;${i ? 'border-top:1px solid #f2fbf7;' : ''}text-align:right;font-size:12.5px">${pctSpan(r.pct)}</td>` +
        '</tr>'
    )
    .join('');

  return (
    html +
    `<div style="border:1px solid #d9f7ea;border-radius:16px;overflow:hidden;margin:10px 0;background:#fff">` +
    '<table style="width:100%;border-collapse:collapse">' +
    `<thead><tr style="background:#f2fbf7;color:${C.sub};font-size:11px">` +
    '<th style="padding:9px;text-align:left;font-weight:600">品种</th>' +
    '<th style="padding:9px 6px;text-align:right;font-weight:600">单位</th>' +
    '<th style="padding:9px 6px;text-align:right;font-weight:600">最新价</th>' +
    '<th style="padding:9px;text-align:right;font-weight:600">较前一日</th>' +
    `</tr></thead><tbody>${body}</tbody></table></div>` +
    `<div style="font-size:10.5px;color:${C.faint};margin-top:-2px">外盘为最新价对昨收；内盘（沪铝、碳酸锂）对昨结算。</div>`
  );
}

/* -------------------------------- 外汇 -------------------------------- */

function forexSection(rows) {
  let html = sectionTitle('💱', '外汇行情 · 人民币兑换', C.cyan, '05');
  if (!rows?.length) return html + card(missing('外汇数据暂缺'));

  const body = rows
    .map((r, i) => {
      const unitNote = r.per100 ? `100${r.name}≈¥${num(r.per100)}` : '';
      return (
        '<tr>' +
        `<td style="padding:9px 9px;${i ? 'border-top:1px solid #effcfb;' : ''}font-size:13px;font-weight:700;color:${C.ink}">` +
        `<span style="display:inline-block;margin-right:5px;padding:1px 6px;border-radius:6px;` +
        `background:#e6fffb;color:${C.cyan};font-size:10px;font-weight:800;letter-spacing:.3px">${esc(r.code)}</span>` +
        `${esc(r.name)}</td>` +
        `<td style="padding:9px 6px;${i ? 'border-top:1px solid #effcfb;' : ''}text-align:right;font-size:13px;font-weight:800;color:${C.ink}">` +
        `¥${price(r.price, 4)} ${unitNote ? `<span style="font-size:9.5px;color:${C.faint};font-weight:500">(${unitNote})</span>` : ''}</td>` +
        `<td style="padding:9px 9px;${i ? 'border-top:1px solid #effcfb;' : ''}text-align:right;font-size:12px">${pctSpan(r.pct)}</td>` +
        '</tr>'
      );
    })
    .join('');

  return (
    html +
    `<div style="border:1px solid #d7f3f1;border-radius:16px;overflow:hidden;margin:10px 0;background:#fff">` +
    '<table style="width:100%;border-collapse:collapse">' +
    `<thead><tr style="background:#effcfb;color:${C.sub};font-size:11px">` +
    '<th style="padding:9px;text-align:left;font-weight:600">币种</th>' +
    '<th style="padding:9px 6px;text-align:right;font-weight:600">1 单位兑人民币</th>' +
    '<th style="padding:9px;text-align:right;font-weight:600">日内</th>' +
    `</tr></thead><tbody>${body}</tbody></table></div>` +
    `<div style="font-size:10.5px;color:${C.faint};margin-top:-2px">数据为在岸即期汇率，涨跌为外币对人民币。</div>`
  );
}

/* -------------------------------- 宏观 -------------------------------- */

function macroSection(macro) {
  let html = sectionTitle('🌍', '宏观信息', C.pink, '06');
  if (!macro) return html + card(missing('宏观资讯暂缺'));

  html += newsList('🌐 海外要闻', macro.overseas, C.blue);
  html += newsList('🏮 国内要闻', macro.domestic, C.up);
  return html;
}

function newsList(title, list, accent) {
  if (!list?.length) {
    return card(`<div style="font-size:13px;font-weight:900;color:${accent};margin-bottom:4px">${title}</div>${missing('暂无资讯')}`);
  }
  const items = list
    .map(
      (n, i) =>
        `<div style="padding:9px 0;${i < list.length - 1 ? `border-bottom:1px dashed ${C.line};` : ''}">` +
        `<div style="font-size:13.5px;font-weight:600;color:#2a2a3d;line-height:1.55">${esc(n.title)}</div>` +
        `<div style="font-size:10.5px;color:${C.faint};margin-top:3px">${esc(n.source)}${n.time ? ` · ${esc(n.time)}` : ''}</div>` +
        '</div>'
    )
    .join('');
  return card(`<div style="font-size:13px;font-weight:900;color:${accent};margin-bottom:2px">${title}</div>${items}`);
}

/* -------------------------------- 页脚 -------------------------------- */

function footer(data) {
  return (
    `<div style="margin-top:30px;padding-top:14px;border-top:1px dashed #e5e1f2;` +
    `font-size:10.5px;color:#9a96ab;line-height:1.8">` +
    `数据来源：东方财富、新浪财经、CoinLore、Alternative.me 等公开数据，生成于 ${esc(
      String(data.generatedAt || '').replace('T', ' ').slice(0, 16)
    )}。` +
    '<br>本内容仅供参考，不构成任何投资建议。投资有风险，入市需谨慎。' +
    '</div>'
  );
}

/* -------------------------------- 百家号阅读端安全版 -------------------------------- */

const READER = {
  violet: '#7c3aed',
  blue: '#2563eb',
  amber: '#d97706',
  mint: '#059669',
  cyan: '#0891b2',
  pink: '#db2777',
  up: '#e11d48',
  down: '#059669',
  sub: '#8a8a9e',
};

/**
 * 百家号阅读端会删除 table、背景、flex 等布局样式。
 * 这里只用 h2/h3/p/ul/li/strong/span，保证发布后内容完整可读。
 */
export function renderBaijiahaoArticle(data) {
  return (
    '<div style="font-size:16px;line-height:1.8;color:#333">' +
    [
      `<p style="color:${READER.sub};font-size:14px">📅 ${esc(data.displayDate)} · 前沿分析 · 每日财经早报</p>`,
      `<p style="font-size:16px;line-height:1.8">${glanceSentence(data)}</p>`,
      '<hr>',
      aShareReader(data.ashare),
      usReader(data.us),
      cryptoReader(data.crypto),
      futuresReader(data.futures),
      forexReader(data.forex),
      macroReader(data.macro),
      readerFooter(data),
    ].join('') +
    '</div>'
  );
}

function readerH2(text, color) {
  return `<h2 style="color:${color};font-size:20px;line-height:1.4;margin:30px 0 12px">${text}</h2>`;
}

function readerH3(text) {
  return `<h3 style="font-size:17px;line-height:1.5;margin:18px 0 6px">${text}</h3>`;
}

function glanceSentence(data) {
  const parts = [];
  const sh = data.ashare?.indices?.find((i) => i.name.includes('上证'));
  if (sh) parts.push(`A股上证 ${num(sh.price)}（${pctTextClean(sh.pct)}）`);

  const nas = data.us?.indices?.find((i) => i.name === '纳斯达克');
  const spx = data.us?.indices?.find((i) => i.name === '标普500');
  if (nas) {
    parts.push(`纳指 ${pctTextClean(nas.pct)}${spx ? `、标普 ${pctTextClean(spx.pct)}` : ''}`);
  }

  const g = data.crypto?.global;
  if (g) parts.push(`加密总市值 ${moneyUsd(g.totalMcap)}`);

  const gold = data.futures?.find((f) => f.name.includes('黄金'));
  if (gold) parts.push(`黄金 ${pctTextClean(gold.pct)}`);
  const oil = data.futures?.find((f) => f.name.includes('原油'));
  if (oil) parts.push(`原油 ${pctTextClean(oil.pct)}`);

  return `今日速览：${parts.join('；')}。`;
}

function aShareReader(a) {
  const out = [readerH2('📈 01 · A股行情', READER.violet)];
  if (!a) {
    out.push('<p>数据暂缺</p>');
    return out.join('');
  }

  if (a.indices?.length) {
    out.push('<p><strong>指数行情</strong></p>');
    for (const i of a.indices) {
      out.push(
        `<p style="margin:4px 0"><strong>${esc(i.name)}</strong> ${num(i.price)} ${pctSpanClean(i.pct)}</p>`
      );
    }
  }

  if (a.limit) {
    out.push(
      `<p><strong>涨停 ${a.limit.ztCount} 家</strong> · <strong>跌停 ${a.limit.dtCount} 家</strong></p>`
    );
    if (a.limit.zt?.length) {
      out.push(
        `<p>强势股：${a.limit.zt
          .map((x) => esc(x.name) + (x.lbc > 1 ? `（${x.lbc}连板）` : ''))
          .join('、')}</p>`
      );
    }
  }

  if (a.flow) {
    out.push(`<p><strong>机构 / 主力净流入：</strong>${signedClean(a.flow.main, moneyCny)}</p>`);
    out.push(`<p><strong>散户（小单+中单）：</strong>${signedClean(a.flow.retail, moneyCny)}</p>`);
    out.push(
      `<p><strong>超大单：</strong>${signedClean(a.flow.xlarge, moneyCny)}　` +
        `<strong>大单：</strong>${signedClean(a.flow.large, moneyCny)}</p>`
    );
    out.push('<p style="color:#999;font-size:13px">主力=超大单+大单；散户=小单+中单</p>');
  } else {
    out.push('<p><strong>资金分析：</strong>数据暂缺（接口临时不可用）</p>');
  }

  out.push(kdjReader(a.kdj));

  if (a.sectors) {
    out.push(sectorsReader(a.sectors));
  }

  return out.join('');
}

function usReader(us) {
  const out = [readerH2('🗽 02 · 美股行情', READER.blue)];
  if (!us) {
    out.push('<p>数据暂缺</p>');
    return out.join('');
  }

  if (us.indices?.length) {
    for (const i of us.indices) {
      out.push(
        `<p style="margin:4px 0"><strong>${esc(i.name)}</strong> ${num(i.price)} ${pctSpanClean(i.pct)}</p>`
      );
    }
  }

  if (us.giants?.length) {
    out.push('<p><strong>七大巨头</strong></p><ul>');
    for (const g of us.giants) {
      out.push(
        `<li><strong>${esc(g.name)}（${esc(g.symbol)}）</strong> $${num(g.price)} · ` +
          `今日 ${pctSpanClean(g.pct)} · 近一周 ${pctSpanClean(g.weekPct)}</li>`
      );
    }
    out.push('</ul>');
  }

  if (us.flows?.ndx || us.flows?.spx) {
    out.push('<p><strong>纳指 / 标普资金（ETF 代理）</strong></p>');
    if (us.flows.ndx) {
      out.push(
        `<p>纳斯达克100ETF（QQQ）主力净流入：${signedClean(us.flows.ndx.main, moneyUsd)}</p>`
      );
    }
    if (us.flows.spx) {
      out.push(`<p>标普500ETF（SPY）主力净流入：${signedClean(us.flows.spx.main, moneyUsd)}</p>`);
    }
  }

  out.push(kdjReader(us.kdj));
  return out.join('');
}

function cryptoReader(crypto) {
  const out = [readerH2('💰 03 · 币圈行情', READER.amber)];
  if (!crypto) {
    out.push('<p>数据暂缺</p>');
    return out.join('');
  }

  if (crypto.global) {
    out.push(
      `<p><strong>总市值</strong> ${moneyUsd(crypto.global.totalMcap)}　` +
        `<strong>24h成交额</strong> ${moneyUsd(crypto.global.totalVolume)}　` +
        `<strong>BTC占比</strong> ${num(crypto.global.btcDominance, 1)}%</p>`
    );
  }

  if (crypto.top10?.length) {
    out.push('<p><strong>市值前10</strong></p><ul>');
    for (const x of crypto.top10) {
      out.push(
        `<li><strong>${x.rank}. ${esc(x.symbol)} ${esc(x.name)}</strong> $${price(x.price)} · ` +
          `24h ${pctSpanClean(x.pct24)} · 成交额 ${moneyUsd(x.volume24)}</li>`
      );
    }
    out.push('</ul>');
  }

  if (crypto.fear) {
    out.push(
      `<p><strong>恐慌贪婪指数：${crypto.fear.value}（${esc(crypto.fear.label)}）</strong></p>`
    );
  }

  return out.join('');
}

function futuresReader(rows) {
  const out = [readerH2('🛢️ 04 · 期货行情', READER.mint)];
  if (!rows?.length) {
    out.push('<p>数据暂缺</p>');
    return out.join('');
  }
  out.push('<ul>');
  for (const f of rows) {
    out.push(
      `<li><strong>${esc(f.name)}</strong> ${num(f.price)} ${esc(f.unit)} · ` +
        `较前一日 ${pctSpanClean(f.pct)}</li>`
    );
  }
  out.push('</ul>');
  return out.join('');
}

function forexReader(rows) {
  const out = [readerH2('💱 05 · 外汇行情 · 人民币兑换', READER.cyan)];
  if (!rows?.length) {
    out.push('<p>数据暂缺</p>');
    return out.join('');
  }
  out.push('<ul>');
  for (const f of rows) {
    const note = f.per100 ? `（100${esc(f.name)}≈¥${num(f.per100)}）` : '';
    out.push(
      `<li><strong>${esc(f.code)} ${esc(f.name)}</strong> ¥${price(f.price, 4)} ` +
        `${pctSpanClean(f.pct)}${note}</li>`
    );
  }
  out.push('</ul>');
  return out.join('');
}

function macroReader(macro) {
  const out = [readerH2('🌍 06 · 宏观信息', READER.pink)];
  if (!macro) {
    out.push('<p>数据暂缺</p>');
    return out.join('');
  }

  if (macro.overseas?.length) {
    out.push('<h3>海外要闻</h3><ul>');
    for (const n of macro.overseas) {
      out.push(
        `<li>${esc(n.title)}<span style="color:#999">（${esc(n.source)}${
          n.time ? ` · ${esc(n.time)}` : ''
        }）</span></li>`
      );
    }
    out.push('</ul>');
  }

  if (macro.domestic?.length) {
    out.push('<h3>国内要闻</h3><ul>');
    for (const n of macro.domestic) {
      out.push(
        `<li>${esc(n.title)}<span style="color:#999">（${esc(n.source)}${
          n.time ? ` · ${esc(n.time)}` : ''
        }）</span></li>`
      );
    }
    out.push('</ul>');
  }

  return out.join('');
}

function kdjReader(map) {
  const out = [];
  for (const [name, v] of Object.entries(map || {})) {
    out.push(readerH3(`${esc(name)} · ${esc(v.state)} · ${esc(v.trend)}`));
    out.push(
      `<p style="margin:4px 0;color:${READER.violet};font-weight:700">K ${textBar(v.k)} ${Math.round(v.k)}</p>`
    );
    out.push(
      `<p style="margin:4px 0;color:${READER.blue};font-weight:700">D ${textBar(v.d)} ${Math.round(v.d)}</p>`
    );
    out.push(
      `<p style="margin:4px 0;color:${READER.pink};font-weight:700">J ${textBar(
        clampPct(v.j)
      )} ${Math.round(v.j)}</p>`
    );
    out.push(
      `<p style="margin:2px 0;color:${READER.sub};font-size:13px">` +
        `K ${v.k.toFixed(1)} · D ${v.d.toFixed(1)} · J ${v.j.toFixed(1)}</p>`
    );
  }
  return out.join('');
}

function sectorsReader(sectors) {
  const isFlow = sectors.source === 'eastmoney' && isNum(sectors.inflow?.[0]?.main);
  const fmt = (x) =>
    esc(x.name) + (isFlow ? ` ${moneyCny(x.main)}` : ` ${pctTextClean(x.pct)}`);

  return (
    `<p><strong>板块${isFlow ? '主力净流入' : '涨幅'}前列：</strong>` +
    `${(sectors.inflow || []).slice(0, 5).map(fmt).join('、')}</p>` +
    `<p><strong>板块${isFlow ? '主力净流出' : '跌幅'}靠后：</strong>` +
    `${(sectors.outflow || []).slice(0, 5).map(fmt).join('、')}</p>`
  );
}

function readerFooter(data) {
  const time = esc(String(data.generatedAt || '').replace('T', ' ').slice(0, 16));
  return (
    '<hr>' +
    `<p style="color:${READER.sub};font-size:12px;line-height:1.7">` +
    `数据来源：东方财富、新浪财经、CoinLore、Alternative.me 等公开数据，生成于 ${time}。</p>` +
    `<p style="color:${READER.sub};font-size:12px">本内容仅供参考，不构成任何投资建议。投资有风险，入市需谨慎。</p>`
  );
}

function pctSpanClean(v) {
  if (!isNum(v)) return '—';
  const n = Math.abs(Number(v)) < 0.005 ? 0 : Number(v);
  const color = n >= 0 ? READER.up : READER.down;
  return `<span style="color:${color};font-weight:700">${n > 0 ? '+' : ''}${n.toFixed(2)}%</span>`;
}

function pctTextClean(v) {
  if (!isNum(v)) return '—';
  const n = Math.abs(Number(v)) < 0.005 ? 0 : Number(v);
  return `${n > 0 ? '+' : ''}${n.toFixed(2)}%`;
}

function signedClean(n, formatter) {
  if (!isNum(n)) return '—';
  const v = Number(n);
  const color = v >= 0 ? READER.up : READER.down;
  return `<span style="color:${color};font-weight:700">${v > 0 ? '+' : '-'}${formatter(
    Math.abs(v)
  )}</span>`;
}

function clampPct(v) {
  return Math.max(0, Math.min(100, Number(v) || 0));
}
