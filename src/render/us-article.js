import {
  C,
  esc,
  num,
  moneyUsd,
  pctSpan,
  signedMoney,
  sectionTitle,
  card,
  row,
  bar,
  pill,
  sparkBars,
} from './helpers.js';

export function renderUsTitle(data) {
  return `${data.displayDate} 美股行情｜纳指 标普 七巨头 宏观要闻`;
}

export function renderUsArticle(data) {
  const body = [
    sec('us-hero', usHero(data) + usIndices(data.us)),
    sec('us-giants', usGiants(data.us)),
    sec('us-kdj', usKdj(data.us?.kdj)),
    sec('us-macro', usMacro(data)),
  ].join('');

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

function sec(id, inner) {
  return `<div id="${id}">${inner}</div>`;
}

function usHero(data) {
  const chips = ['纳指', '标普500', '道琼斯', '七巨头', '宏观']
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
    'radial-gradient(circle at 92% 6%,rgba(6,182,212,.42),transparent 38%),' +
    'radial-gradient(circle at 2% 105%,rgba(124,58,237,.4),transparent 42%),' +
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
    'box-shadow:0 0 8px #22d3ee;vertical-align:middle"></span> US MARKET BRIEF</td>' +
    '</tr></table>' +
    '<div style="font-size:11px;letter-spacing:5px;color:#a5b4fc;margin-top:18px;font-weight:700">OVERNIGHT MARKET</div>' +
    `<div style="font-size:25px;font-weight:900;margin-top:4px;line-height:1.25">${esc(data.displayDate)} · 美股行情</div>` +
    '<div style="font-size:12px;color:#c7d2fe;margin-top:8px">纳指 · 标普500 · 道琼斯 · 七巨头 · 宏观</div>' +
    `<div style="margin-top:14px">${chips}</div>` +
    `<div style="font-size:10px;color:#818cf8;margin-top:10px;letter-spacing:.5px">数据快照 ${time} · 美股晨报</div>` +
    '</div>'
  );
}

function usIndices(us) {
  const out = [sectionTitle('📈', '三大指数', C.blue, '01')];
  const list = us?.indices || [];
  if (!list.length) return out.join('') + card('指数数据暂缺');

  for (const item of list) {
    out.push(indexCard(item, us?.kdj?.[item.name]?.spark));
  }
  return out.join('');
}

function indexCard(item, spark) {
  const bars = sparkBars(spark);
  return (
    `<div style="border:1px solid ${C.cardBorder};background:#fff;border-radius:16px;padding:12px 15px;` +
    'margin:9px 0;box-shadow:0 10px 26px rgba(124,58,237,.08),0 0 0 1px rgba(124,58,237,.04)">' +
    '<table style="width:100%;border-collapse:collapse"><tr>' +
    `<td style="font-size:13px;color:${C.sub};font-weight:700">${esc(item.name)}</td>` +
    `<td style="text-align:right;font-size:15px">${pctSpan(item.pct)}</td>` +
    '</tr><tr>' +
    `<td colspan="2" style="padding-top:2px;font-size:24px;font-weight:900;color:${C.ink};letter-spacing:-.5px">` +
    `${num(item.price)}</td>` +
    '</tr></table>' +
    bars +
    '</div>'
  );
}

function usGiants(us) {
  const out = [sectionTitle('🏛️', '七大巨头 & 资金', C.violet, '02')];
  if (!us?.giants?.length) return out.join('') + card('巨头数据暂缺');

  const rows = us.giants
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

  out.push(
    `<div style="border:1px solid ${C.cardBorder};border-radius:16px;overflow:hidden;margin:10px 0;background:#fff">` +
      '<table style="width:100%;border-collapse:collapse">' +
      `<thead><tr style="background:#faf7ff;color:${C.sub};font-size:11px">` +
      '<th style="padding:9px 10px;text-align:left;font-weight:600">七大巨头</th>' +
      '<th style="padding:9px 6px;text-align:right;font-weight:600">股价</th>' +
      '<th style="padding:9px 4px;text-align:right;font-weight:600">今日</th>' +
      '<th style="padding:9px 10px;text-align:right;font-weight:600">近一周</th>' +
      `</tr></thead><tbody>${rows}</tbody></table></div>`
  );

  const flows = us.flows || {};
  if (flows.ndx || flows.spx) {
    out.push(
      card(
        `<div style="font-size:13px;font-weight:900;color:${C.ink};margin-bottom:2px">💵 纳指 / 标普资金（ETF 代理）</div>` +
          (flows.ndx ? row('纳斯达克100ETF（QQQ）', signedMoney(flows.ndx.main, moneyUsd)) : '') +
          (flows.spx ? row('标普500ETF（SPY）', signedMoney(flows.spx.main, moneyUsd), { last: true }) : '') +
          `<div style="font-size:10.5px;color:${C.faint};margin-top:6px">以 QQQ / SPY 主力净流入作为指数资金流向代理，单位：美元</div>`
      )
    );
  } else {
    out.push(card(`<div style="font-size:13px;font-weight:900;color:${C.ink};margin-bottom:4px">💵 指数资金</div>资金流数据暂缺`));
  }

  return out.join('');
}

function usKdj(map) {
  const out = [sectionTitle('📉', '指数 KDJ', C.pink, '03')];
  const list = Object.entries(map || {});
  if (!list.length) return out.join('') + card('KDJ 数据暂缺');

  const accent = { 超买区: C.up, 超卖区: C.down, 中性区: C.violet };
  const body = list
    .map(
      ([name, v], idx) =>
        `<div style="padding:9px 0;${idx < list.length - 1 ? `border-bottom:1px dashed ${C.line};` : ''}">` +
        `<div style="font-size:13px;font-weight:800;color:${C.ink};margin-bottom:3px">${esc(name)} ` +
        `${pill(v.state, '#fff', accent[v.state] || C.violet)} ` +
        `<span style="font-size:11px;color:${C.sub};font-weight:500">${esc(v.trend)}</span></div>` +
        bar('K', v.k, C.violet) +
        bar('D', v.d, C.blue) +
        bar('J', Math.max(0, Math.min(100, v.j)), C.pink) +
        `<div style="font-size:10.5px;color:${C.faint}">K ${v.k.toFixed(1)} · D ${v.d.toFixed(1)} · J ${v.j.toFixed(1)}</div>` +
        '</div>'
    )
    .join('');

  out.push(card(`<div style="font-size:13px;font-weight:900;color:${C.ink};margin-bottom:2px">KDJ</div>${body}`));
  return out.join('');
}

function usMacro(data) {
  const out = [sectionTitle('🌍', '美国宏观 & 地缘局势', C.amber, '04')];
  const overseas = data.macro?.overseas || [];

  const WAR_RE =
    /俄乌|俄罗斯|乌克兰|泽连斯基|普京|中东(?!部)|伊朗|以色列|北约|战争|冲突|袭击|导弹|停火|加沙|黎巴嫩|胡塞/;
  const WEATHER_RE = /雨雪|天气|气温|气象|湿冷|降温|回暖|台风|暴雨/;
  const US_RE =
    /美联储|美国|特朗普|关税|通胀|CPI|PPI|GDP|降息|加息|非农|美债|美股|纳斯达克|标普|道琼斯|鲍威尔|财政部/;

  const isWar = (title) => WAR_RE.test(title) && !WEATHER_RE.test(title);
  const war = overseas.filter((n) => isWar(n.title)).slice(0, 5);
  const usMacro = overseas
    .filter((n) => !isWar(n.title) && US_RE.test(n.title))
    .slice(0, 5);

  out.push(newsCard('🏛️ 美国宏观', usMacro, C.blue));
  out.push(newsCard('🌐 地缘局势 / 战争', war, C.pink));
  out.push(footer(data));
  return out.join('');
}

function newsCard(title, list, accent) {
  if (!list?.length) {
    return card(
      `<div style="font-size:13px;font-weight:900;color:${accent};margin-bottom:4px">${title}</div>` +
        `<div style="font-size:13px;color:${C.sub}">暂无重点资讯</div>`
    );
  }

  const items = list
    .map(
      (n, i) =>
        `<div style="padding:9px 0;${i < list.length - 1 ? `border-bottom:1px dashed ${C.line};` : ''}">` +
        `<div style="font-size:13.5px;font-weight:600;color:#2a2a3d;line-height:1.55">${esc(n.title)}</div>` +
        `<div style="font-size:10.5px;color:${C.faint};margin-top:3px">${esc(n.source)}${
          n.time ? ` · ${esc(n.time)}` : ''
        }</div>` +
        '</div>'
    )
    .join('');

  return card(`<div style="font-size:13px;font-weight:900;color:${accent};margin-bottom:2px">${title}</div>${items}`);
}

function footer(data) {
  const time = esc(String(data.generatedAt || '').replace('T', ' ').slice(0, 16));
  return (
    `<div style="margin-top:28px;padding-top:14px;border-top:1px dashed #e5e1f2;` +
    `font-size:10.5px;color:#9a96ab;line-height:1.8">` +
    `数据来源：新浪财经、东方财富、CoinLore 等公开数据，生成于 ${time}。` +
    '<br>本内容仅供参考，不构成任何投资建议。投资有风险，入市需谨慎。' +
    '</div>'
  );
}
