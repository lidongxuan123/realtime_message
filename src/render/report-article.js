import { esc } from './helpers.js';

/**
 * 定时行情分析长图渲染：开篇 / 各段 / 个人分析 / 明日预判 / 互动。
 * 与热点速递的图片文章发布流程保持一致：每段一张图，方便直接上传百家号/头条。
 */

const THEMES = {
  us: {
    accent: '#2563eb',
    accentSoft: '#dbeafe',
    accentText: '#1d4ed8',
    bg: '#f5f8ff',
    bgGradient: 'linear-gradient(180deg,#eaf1ff 0%,#f8faff 320px)',
    heroBg: 'linear-gradient(135deg,#0b1b3f 0%,#173a7a 52%,#1e40af 100%)',
    heroInk: '#ffffff',
    heroSub: '#c7d8ff',
    cardBorder: '#dbe7ff',
  },
  a: {
    accent: '#dc2626',
    accentSoft: '#fee2e2',
    accentText: '#b91c1c',
    bg: '#fff7f5',
    bgGradient: 'linear-gradient(180deg,#ffece8 0%,#fff9f7 320px)',
    heroBg: 'linear-gradient(135deg,#2a0b0b 0%,#7a1a1a 52%,#b91c1c 100%)',
    heroInk: '#ffffff',
    heroSub: '#ffd0c9',
    cardBorder: '#ffd9d2',
  },
};

/** 转义 HTML，同时把 **加粗** 和换行转成对应标签 */
export function richHtml(text) {
  const escaped = esc(String(text ?? ''));
  return escaped
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\r?\n/g, '<br>');
}

function themeOf(data) {
  return THEMES[data.market] || THEMES.a;
}

function hero(data, T) {
  const article = data.article || {};
  const rawTitle = data.title || article.titles?.[0] || data.reportLabel;
  const rawLines = String(rawTitle).split('\n');
  const titleHead = data.titleHead || (rawLines.length > 1 ? rawLines[0] : '');
  const titleBody = data.titleBody || (rawLines.length > 1 ? rawLines.slice(1).join(' ') : rawTitle);
  return `
  <div id="report-hero" style="border-radius:26px;padding:28px 22px 24px;color:${T.heroInk};background:${T.heroBg};box-shadow:0 16px 40px rgba(15,23,42,.18)">
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:16px">
      <span style="display:inline-flex;align-items:center;gap:8px;padding:7px 14px;border-radius:999px;font-size:14px;font-weight:900;letter-spacing:1px;background:rgba(255,255,255,.16);color:${T.heroInk}">📈 ${esc(data.reportLabel)}</span>
      <span style="font-size:14px;font-weight:700;color:${T.heroSub}">${esc(data.stamp || data.dateKey)} 北京时间</span>
    </div>
    ${titleHead ? `<div style="font-size:20px;font-weight:900;line-height:1.4;letter-spacing:1px;color:${T.heroSub};margin-bottom:8px">${esc(titleHead)}</div>` : ''}
    <div style="font-size:30px;font-weight:900;line-height:1.35;letter-spacing:.5px;margin-bottom:14px">${esc(titleBody)}</div>
    <div style="font-size:17px;line-height:1.75;color:${T.heroSub}">${richHtml(article.opening || '')}</div>
  </div>`;
}

function sectionCard(id, index, label, text, T) {
  return `
  <div id="${id}" style="background:#ffffff;border:1px solid ${T.cardBorder};border-radius:22px;padding:22px 20px;box-shadow:0 10px 26px rgba(15,23,42,.06)">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:14px">
      <span style="width:38px;height:38px;border-radius:12px;display:inline-flex;align-items:center;justify-content:center;font-size:15px;font-weight:900;color:#fff;background:${T.accent}">${String(index).padStart(2, '0')}</span>
      <span style="font-size:21px;font-weight:900;color:#1f2937;line-height:1.35">${esc(label)}</span>
    </div>
    <div style="font-size:18px;line-height:1.85;color:#1f2937">${richHtml(text)}</div>
  </div>`;
}

function highlightCard(id, emoji, label, text, T) {
  return `
  <div id="${id}" style="background:${T.accentSoft};border:1px solid ${T.cardBorder};border-radius:22px;padding:22px 20px">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px">
      <span style="font-size:22px">${emoji}</span>
      <span style="font-size:21px;font-weight:900;color:${T.accentText};line-height:1.35">${esc(label)}</span>
    </div>
    <div style="font-size:18px;line-height:1.85;color:#1f2937">${richHtml(text)}</div>
  </div>`;
}

function footer(data, T) {
  const article = data.article || {};
  return `
  <div id="report-footer" style="background:#ffffff;border:1px solid ${T.cardBorder};border-radius:22px;padding:22px 20px">
    <div style="font-size:18px;font-weight:800;line-height:1.75;color:${T.accentText}">💬 ${richHtml(article.interaction || '')}</div>
    <div style="margin-top:16px;padding-top:14px;border-top:1px dashed ${T.cardBorder};font-size:14px;line-height:1.7;color:#8a8f9c">
      <div style="font-weight:800;color:${T.accent}">#股票投资# #实时国际消息#</div>
      <div>当前只是个人分析，不构成投资建议</div>
    </div>
  </div>`;
}

export function renderReportArticle(data) {
  const T = themeOf(data);
  const article = data.article || {};
  const cards = [hero(data, T)];
  (article.sections || []).forEach((section, index) => {
    cards.push(sectionCard(`report-sec-${index + 1}`, index + 1, section.label, section.text, T));
  });
  cards.push(
    highlightCard('report-personal', '🧠', '个人分析', article.personalAnalysis || '', T)
  );
  cards.push(
    highlightCard(
      'report-tomorrow',
      '🔮',
      '明日预判',
      article.tomorrowPrediction || '',
      T
    )
  );
  cards.push(footer(data, T));

  return `
  <div class="article" style="font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;color:#1f2937;line-height:1.65;font-size:18px;max-width:680px;margin:0 auto;padding:12px;border-radius:28px;background-color:${T.bg};background-image:${T.bgGradient};border:1px solid ${T.cardBorder};box-shadow:0 18px 50px rgba(23,23,48,.10)">
    <div style="display:flex;flex-direction:column;gap:14px">${cards.join('')}</div>
  </div>`;
}

export function reportImageSections(data) {
  const article = data.article || {};
  const list = [['00-hero', '#report-hero']];
  (article.sections || []).forEach((_, index) => {
    list.push([
      `${String(index + 1).padStart(2, '0')}-sec-${index + 1}`,
      `#report-sec-${index + 1}`,
    ]);
  });
  const base = (article.sections || []).length;
  list.push([`${String(base + 1).padStart(2, '0')}-personal`, '#report-personal']);
  list.push([`${String(base + 2).padStart(2, '0')}-tomorrow`, '#report-tomorrow']);
  list.push([`${String(base + 3).padStart(2, '0')}-footer`, '#report-footer']);
  return list;
}

/** 百家号/头条正文引导 HTML（文字版摘要，图片会作为主体插入） */
export function renderReportIntroHtml(data) {
  const article = data.article || {};
  const parts = [
    `<p>🕒 ${esc(data.stamp || data.dateKey)} · ${esc(data.reportLabel)}</p>`,
    `<p>${esc(data.title || article.titles?.[0] || '')}</p>`,
  ];
  if (article.opening) parts.push(`<p>${richHtml(article.opening)}</p>`);
  for (const section of article.sections || []) {
    parts.push(`<h3>${esc(section.label)}</h3>`);
    parts.push(`<p>${richHtml(section.text)}</p>`);
  }
  parts.push(`<h3>个人分析</h3><p>${richHtml(article.personalAnalysis || '')}</p>`);
  parts.push(`<h3>明日预判</h3><p>${richHtml(article.tomorrowPrediction || '')}</p>`);
  if (article.interaction) parts.push(`<p>${richHtml(article.interaction)}</p>`);
  parts.push(
    '<p style="color:#7c3aed;font-weight:700">#股票投资# #实时国际消息#</p>'
  );
  return parts.join('');
}
