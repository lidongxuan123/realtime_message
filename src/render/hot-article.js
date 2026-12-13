import { C as BASE_C, esc, sectionTitle, card, row, pctSpan } from './helpers.js';
import { ARTICLE_TEMPLATES, findArticleTemplate } from './hot-templates.js';
import {
  buildEventBackground,
  buildEventBrief,
  buildEventCauses,
  buildLongWhat,
  similarText,
} from '../analysis/event-brief.js';

let C = BASE_C;
let TPL = ARTICLE_TEMPLATES[0];

const FONT_SANS =
  "-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif";
const FONT_SERIF = "'Songti SC','SimSun','Noto Serif SC',serif";

/**
 * 单条热点文章：只围绕一个最热事件。
 * 01 事情是什么：所有事件都生成。
 * 02 会产生哪些影响（美股 / A股）、03 后续还应该关注哪些方面：
 * 只有宏观/全局类事件（美联储、CPI/PPI/GDP、战争、关税、原油黄金等）才展开，
 * 公司回购、中标、财报等个体事件不再生成这两部分。
 */

// 宏观/全局事件：需要展开「影响 + 后续关注」
const MACRO_EVENT_RE =
  /美联储|联储|FOMC|鲍威尔|加息|降息|利率决议|通胀|CPI|PPI|GDP|非农|就业|失业|PMI|经济数据|经济增速|衰退|滞胀|关税|贸易战|贸易协定|自由贸易|制裁|战争|冲突|袭击|空袭|导弹|停火|俄乌|俄罗斯|乌克兰|中东|伊朗|以色列|红海|霍尔木兹|北约|OPEC|欧佩克|原油|石油|金价|黄金|铜价|铝价|锂价|大宗商品|美元指数|汇率|美债|国债收益率|收益率曲线|央行|货币政策|财政政策|降准|LPR|宏观|全球经济|全球市场|风险偏好/i;
const MACRO_TOPIC_RE = /经济|战争/;
// 公司个体动作：即使标题里带「黄金」「铜」等品种词，也不展开宏观影响
const COMPANY_ACTION_RE =
  /回购|增持|减持|中标|签约|业绩预告|股东大会|股权激励|分红|派息|解禁|大宗交易/;

export function needsImpactAnalysis(data = {}) {
  const event = data.event || {};
  const text = `${event.titleZh || event.title || ''} ${event.summaryZh || event.summary || ''}`;
  const topics = (event.topics || []).map((topic) => topic.label || '').join(' ');

  if (COMPANY_ACTION_RE.test(text) && !/美联储|CPI|PPI|GDP|战争|冲突|关税|通胀|非农/.test(text)) {
    return false;
  }
  return MACRO_EVENT_RE.test(text) || MACRO_TOPIC_RE.test(topics);
}

const KEY_TERM_RE =
  /油价|原油|石油|黄金|金价|白银|美股|纳指|标普|道指|A股|沪指|美联储|降息|加息|关税|战争|停火|冲突|导弹|CPI|PPI|GDP|通胀|就业|财报|英伟达|特斯拉|Meta|博通|苹果|微软|亚马逊|谷歌|芯片|期货|大宗商品|OPEC|欧佩克|黄仁勋|比特币|加密货币|数字货币|区块链|量子|WTI|布伦特|Brent|\boil\b|\bcrude\b|\bwars?\b|ceasefire|\bfed\b|fomc|\becb\b|nasdaq|s&p|\bdow\b|\bgold\b|nvidia|jensen huang|\btariff|bitcoin|crypto|blockchain|quantum/i;
const MOVE_TERM_RE =
  /涨|跌|飙升|暴跌|大涨|大跌|新高|新低|突破|超预期|不及预期|停火|降级|升级|减产|增产|surge|plunge|soar|fall|rise|jump|drop|slump|record high|record low/i;

function hasCjk(text) {
  return /[一-鿿]/.test(String(text || ''));
}

function eventTitle(data) {
  const event = data.event || {};
  return String(event.titleZh || event.title || '全球市场热点速递').trim();
}

function trimTrailing(text) {
  return String(text || '')
    .replace(/^[【\[]|[】\]]$/g, '')
    .replace(/[，。；：、,.;:!?！？\s]+$/g, '')
    .trim();
}

/** 标题太长时，挑信息量最大、带涨跌动词的分句，避免硬截断成半句话 */
export function shortEventTitle(data, max = 32) {
  const raw = trimTrailing(eventTitle(data).replace(/\s+/g, ' '));
  const sentenceParts = raw
    .split(/[。！？!?]/)
    .map((part) => trimTrailing(part))
    .filter(Boolean);
  if ([...raw].length <= max && sentenceParts.length <= 1) return raw;

  // 没有标点的长标题，在 WTI / 布伦特等品种前断开，便于选出信息量最大的分句
  const normalized = raw.replace(/\s*(WTI|布伦特|Brent crude|Brent)\s*/gi, '，$1 ');
  const clauses = normalized
    .split(/[，,；;：:。！？!?]/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 4);

  let best = '';
  let bestScore = -1;
  for (const clause of clauses) {
    const score =
      (KEY_TERM_RE.test(clause) ? 3 : 0) +
      (MOVE_TERM_RE.test(clause) ? 2 : 0) +
      (clause.length <= max ? 1 : 0);
    if (score > bestScore) {
      best = clause;
      bestScore = score;
    }
  }

  let text = best || raw;
  if (text.length > max) {
    const cut = text.slice(0, max);
    const lastPunct = Math.max(...['，', '。', '；', '、', ' '].map((p) => cut.lastIndexOf(p)));
    text = lastPunct >= 10 ? cut.slice(0, lastPunct) : cut;
  }
  return trimTrailing(text);
}

export function renderHotTitle(data, format = 'full') {
  const time = data.event?.time || data.stamp || '';
  const macro = needsImpactAnalysis(data);
  const suffix =
    format === 'format-1'
      ? macro
        ? '：事情与整体影响'
        : '：发生了什么'
      : format === 'format-2'
        ? '：发生了什么'
        : format === 'format-3'
          ? '：发生了什么、为什么'
          : macro
            ? '：对美股与A股影响'
            : '：发生了什么';
  return `${time}｜${shortEventTitle(data)}${suffix}`;
}

function sec(id, inner) {
  return `<div id="${id}">${inner}</div>`;
}

function dirColor(tone) {
  if (tone === 'up') return C.up;
  if (tone === 'down') return C.down;
  return C.violet;
}

function dirBadge(label, tone) {
  return (
    `<span style="display:inline-block;padding:6px 15px;border-radius:999px;font-size:15px;` +
    `font-weight:800;color:#fff;background:${dirColor(tone)}">${esc(label)}</span>`
  );
}

export function renderHotArticle(data, template = ARTICLE_TEMPLATES[0], format = 'full') {
  TPL = typeof template === 'string' ? findArticleTemplate(template) || ARTICLE_TEMPLATES[0] : template;
  C = { ...BASE_C, ...TPL.palette };
  const fontFamily = C.font === 'serif' ? FONT_SERIF : FONT_SANS;

  let sections;
  if (data.aiArticle?.ok) {
    // 有大模型正文时，长图与 ai-article.md 保持一致：开篇 / 各段 / 结尾各一张卡片
    sections = [sec('hot-hero', hero(data)), aiOpeningCard(data.aiArticle)];
    (data.aiArticle.sections || []).forEach((section, index) => {
      sections.push(aiSectionCard(section, index + 2));
    });
    sections.push(aiEndingCard(data.aiArticle));
  } else if (format === 'format-1') {
    sections = [
      sec('hot-hero', hero(data)),
      sec('hot-what', whatSection(data, true, format)),
    ];
    // 整体影响同样只对宏观/全局事件展开
    if (needsImpactAnalysis(data)) sections.push(sec('hot-impact-overall', overallImpactSection(data)));
    sections.push(sec('hot-footer', footerSection(data)));
  } else if (format === 'format-2') {
    sections = [
      sec('hot-hero', hero(data)),
      sec('hot-what', whatSection(data, false, format)),
      sec('hot-footer', footerSection(data)),
    ];
  } else if (format === 'format-3') {
    sections = [
      sec('hot-hero', hero(data)),
      sec('hot-what', whatSection(data, false, format)),
      sec('hot-reasons', reasonsSection(data)),
      sec('hot-footer', footerSection(data)),
    ];
  } else {
    sections = [
      sec('hot-hero', hero(data)),
      sec('hot-what', whatSection(data, false, format)),
    ];
    // 只有宏观/全局事件才展开影响和后续关注
    if (needsImpactAnalysis(data)) {
      sections.push(sec('hot-impact', impactSection(data)), sec('hot-watch', watchSection(data)));
    }
  }
  const body = sections.join('');

  return (
    `<div class="article" style="font-family:${fontFamily};` +
    `color:${C.ink};line-height:1.65;font-size:20px;max-width:680px;margin:0 auto;padding:12px;` +
    `border-radius:28px;background-color:${C.bg};` +
    `background-image:${C.bgGradient};` +
    `border:1px solid ${C.cardBorder};box-shadow:0 18px 50px rgba(23,23,48,.10)">` +
    body +
    '</div>'
  );
}

// ---------- 大模型正文卡片（开篇 / 各段 / 结论） ----------

function aiCardTitle(emoji, title, index) {
  return sectionTitle(emoji, title, C.violet, String(index).padStart(2, '0'), {
    scale: 1.45,
    palette: C,
    variant: C.sectionVariant || 'badge',
  });
}

function aiOpeningCard(ai) {
  const inner = `<div style="font-size:20px;font-weight:800;color:${C.ink};line-height:1.78">${esc(
    ai.opening || ''
  )}</div>`;
  return sec(
    'hot-ai-opening',
    aiCardTitle('💡', '开篇', 1) + card(inner, C.cardBg, C.cardBorder, C.radius)
  );
}

function aiSectionCard(section, index) {
  const inner = `<div style="font-size:19px;color:${C.ink};line-height:1.82">${esc(
    section.text || ''
  )}</div>`;
  return sec(
    `hot-ai-${index - 1}`,
    aiCardTitle('🧭', section.label || '正文', index) + card(inner, C.cardBg, C.cardBorder, C.radius)
  );
}

function aiEndingCard(ai) {
  const inner =
    `<div style="font-size:19px;color:${C.ink};line-height:1.82">${esc(ai.ending || '')}</div>` +
    (ai.interaction
      ? `<div style="margin-top:14px;padding-top:12px;border-top:1px dashed ${C.line};font-size:17px;font-weight:800;color:${C.violet};line-height:1.72">${esc(
          ai.interaction
        )}</div>`
      : '');
  const index = (ai.sections || []).length + 2;
  return sec(
    'hot-ai-ending',
    aiCardTitle('🎯', '结论', index) + card(inner, C.cardBg, C.cardBorder, C.radius)
  );
}

/**
 * 长图分段：有大模型正文时按「开篇 / 各段 / 结论」逐张输出；
 * 否则退回规则内容（宏观事件才展开影响和后续关注）。
 */
export function hotImageSections(data, format = 'full') {
  if (data?.aiArticle?.ok) {
    const ai = data.aiArticle;
    const list = [
      ['00-hero', '#hot-hero'],
      ['01-opening', '#hot-ai-opening'],
    ];
    (ai.sections || []).forEach((_, index) => {
      list.push([
        `${String(index + 2).padStart(2, '0')}-ai-${index + 1}`,
        `#hot-ai-${index + 1}`,
      ]);
    });
    list.push([
      `${String((ai.sections || []).length + 2).padStart(2, '0')}-ending`,
      '#hot-ai-ending',
    ]);
    return list;
  }

  const macro = needsImpactAnalysis(data);
  const id = format || 'full';
  if (id === 'format-1') {
    const list = [
      ['00-hero', '#hot-hero'],
      ['01-what', '#hot-what'],
    ];
    if (macro) list.push(['02-impact-overall', '#hot-impact-overall']);
    list.push(['03-footer', '#hot-footer']);
    return list;
  }
  if (id === 'format-2') {
    return [
      ['00-hero', '#hot-hero'],
      ['01-what', '#hot-what'],
      ['02-footer', '#hot-footer'],
    ];
  }
  if (id === 'format-3') {
    return [
      ['00-hero', '#hot-hero'],
      ['01-what', '#hot-what'],
      ['02-reasons', '#hot-reasons'],
      ['03-footer', '#hot-footer'],
    ];
  }
  const list = [
    ['00-hero', '#hot-hero'],
    ['01-what', '#hot-what'],
  ];
  if (macro) list.push(['02-impact', '#hot-impact'], ['03-watch', '#hot-watch']);
  return list;
}

// ---------- 头图 ----------

function hero(data) {
  const event = data.event || {};
  const impact = data.impact || {};
  const layout = C.heroLayout || 'dark';
  const light = layout === 'light' || layout === 'magazine';
  const heroBgIsColor = String(C.heroBg || '').trim().startsWith('#');
  const titleSize = layout === 'bold' || layout === 'magazine' ? 38 : 36;
  const toneColor = (tone) =>
    tone === 'up' ? C.up : tone === 'down' ? C.down : layout === 'bold' ? C.heroInk : C.violet;

  const topics = (event.topics || []).slice(0, 3);
  const chips = topics
    .map(
      (t) =>
        `<span style="display:inline-block;margin:0 6px 6px 0;padding:7px 14px;border-radius:999px;` +
        `font-size:14px;font-weight:800;letter-spacing:.5px;color:${C.heroInk};` +
        `background:${C.heroChipBg};border:1px solid ${C.heroChipBorder}">` +
        `${esc(t.emoji)} ${esc(t.label)}</span>`
    )
    .join('');

  const original =
    event.titleZh && event.title && event.titleZh !== event.title && !hasCjk(event.title)
      ? `<div style="font-size:14px;color:${C.heroSub};margin-top:8px;line-height:1.5">${esc(
          event.title
        )}</div>`
      : '';

  const decorations =
    (layout === 'split' ? `border-left:10px solid ${C.violet};` : '') +
    (layout === 'magazine'
      ? `border-top:6px double ${C.heroAccent};border-bottom:2px solid ${C.heroAccent};`
      : '') +
    (layout === 'light'
      ? `border:1px solid ${C.heroChipBorder};box-shadow:0 18px 40px rgba(23,23,48,.08);`
      : '');

  return (
    `<div style="border-radius:24px;padding:24px 20px 20px;color:${C.heroInk};` +
    `background-color:${heroBgIsColor ? C.heroBg : light ? '#ffffff' : '#080b1c'};` +
    `background-image:${heroBgIsColor ? 'none' : C.heroBg};` +
    `background-size:auto,auto,28px 28px,28px 28px,auto;${decorations}">` +
    '<table border="0" style="width:100%;border:0;border-collapse:collapse"><tr>' +
    '<td style="border:0;width:28px;padding:0;vertical-align:middle">' +
    '<span style="display:inline-block;width:28px;height:28px;line-height:28px;text-align:center;font-size:18px;' +
    `border-radius:8px;background-color:${C.violet};background-image:linear-gradient(135deg,${C.violet},${C.pink});` +
    `box-shadow:0 0 14px ${C.violet}aa;vertical-align:middle">⚡</span></td>` +
    `<td style="border:0;padding-left:8px;vertical-align:middle;font-size:18px;font-weight:900;letter-spacing:.5px;color:${C.heroInk}">` +
    '前沿分析</td>' +
    '<td style="border:0;text-align:right;vertical-align:middle;font-size:13px;font-weight:800;' +
    `letter-spacing:1.5px;color:${C.heroAccent}">` +
    `<span style="display:inline-block;width:6px;height:6px;border-radius:50%;background:${C.heroAccent};` +
    `box-shadow:0 0 8px ${C.heroAccent};vertical-align:middle"></span> HOT EVENT BRIEF</td>` +
    '</tr></table>' +
    `<div style="font-size:14px;letter-spacing:5px;color:${C.heroAccent};margin-top:18px;font-weight:700">BREAKING · 热点速递</div>` +
    `<div style="font-size:${titleSize}px;font-weight:900;margin-top:8px;line-height:1.34;letter-spacing:.5px;text-wrap:balance;color:${C.heroInk}">${esc(
      eventTitle(data)
    )}</div>` +
    original +
    `<div style="margin-top:14px">${chips}</div>` +
    `<div style="font-size:14px;color:${C.heroSub};margin-top:4px">北京时间 ${esc(event.time || '')}</div>` +
    `<div style="margin-top:16px;padding-top:14px;border-top:1px solid ${C.heroDivider};font-size:15px;color:${C.heroSub};line-height:1.7">` +
    `<span style="color:${toneColor(impact.us?.tone)};font-weight:900">美股 ${esc(
      impact.us?.direction || '待观察'
    )}</span>` +
    `<span style="color:${C.heroDivider};margin:0 8px">|</span>` +
    `<span style="color:${toneColor(impact.cn?.tone)};font-weight:900">A股 ${esc(
      impact.cn?.direction || '待观察'
    )}</span>` +
    `<span style="color:${C.heroSub};margin-left:10px;font-size:14px">当前只是个人分析，不构成投资建议</span>` +
    '</div>' +
    '</div>'
  );
}

// ---------- 01 事情是什么 ----------

function contextFor(data, whatText, format) {
  const event = data.event || {};
  const impact = data.impact || {};
  const stored = data.agentReview?.context || {};
  const background = stored.background?.length
    ? stored.background
    : buildEventBackground(event, impact, whatText);
  // format-3 已有独立的「发生的原因」板块，这里只补背景，避免重复
  const causes =
    format === 'format-3'
      ? []
      : stored.causes?.length
        ? stored.causes
        : buildEventCauses(event, impact, whatText);
  return {
    background,
    causes: causes.filter(
      (cause) => !background.some((sentence) => similarText(sentence, cause.text))
    ),
  };
}

function contextBlock(background, causes) {
  const backgroundRows = (background || [])
    .map(
      (sentence) =>
        `<div style="padding:3px 0;font-size:16px;color:${C.ink};line-height:1.7">` +
        `<b style="color:${C.violet}">背景：</b>${esc(sentence)}</div>`
    )
    .join('');
  const causeRows = (causes || [])
    .map(
      (reason, idx) =>
        `<div style="padding:3px 0;font-size:16px;color:${C.ink};line-height:1.7">` +
        `<b style="color:${C.amber}">原因 ${idx + 1}：</b>${esc(reason.text)}` +
        (reason.inferred
          ? `<span style="display:inline-block;margin-left:6px;padding:1px 7px;border-radius:999px;` +
            `background:${C.line};color:${C.violet};font-size:11px;font-weight:800;vertical-align:middle">推断</span>`
          : '') +
        '</div>'
    )
    .join('');
  if (!backgroundRows && !causeRows) return '';
  const heading = causeRows ? '背景与原因' : '事件背景';
  return (
    `<div style="margin-top:12px;padding-top:10px;border-top:1px dashed ${C.line}">` +
    `<div style="font-size:14px;font-weight:900;color:${C.violet};margin-bottom:4px">${heading}</div>` +
    backgroundRows +
    causeRows +
    '</div>'
  );
}

function whatSection(data, long = false, format = 'full') {
  const event = data.event || {};
  const impact = data.impact || {};
  const out = [
    sectionTitle('📌', '事情是什么', C.violet, '01', {
      scale: 1.45,
      palette: C,
      variant: C.sectionVariant || 'badge',
    }),
  ];

  const brief = buildEventBrief(event, impact);
  const whatText = long ? buildLongWhat(event, impact, brief) : brief.what;
  const { background, causes } = contextFor(data, whatText, format);
  const supplements = data.agentReview?.supplements || [];
  const typeTag =
    `<span style="display:inline-block;margin-left:8px;padding:4px 10px;border-radius:999px;` +
    `font-size:13px;font-weight:800;color:${C.violet};background:${C.line};vertical-align:middle">` +
    `${esc(brief.typeLabel)}</span>`;

  const visibleFacts = brief.facts.filter(
    (f) => f.label === '发生时间' || (f.value && f.value !== '—')
  );
  const facts = visibleFacts
    .map((f, i) =>
      row(f.label, esc(f.value), {
        size: 19,
        palette: C,
        last: i === visibleFacts.length - 1,
      })
    )
    .join('');

  out.push(
    card(
      `<div style="display:flex;align-items:center;flex-wrap:wrap;margin-bottom:6px">` +
        `<span style="font-size:18px;font-weight:900;color:${C.ink}">发生了什么</span>` +
        typeTag +
        `</div>` +
        `<div style="font-size:19px;color:${C.ink};line-height:1.78;margin-bottom:8px">${esc(
          whatText
        )}</div>` +
        facts +
        contextBlock(background, causes) +
        (supplements.length
          ? `<div style="margin-top:12px;padding-top:10px;border-top:1px dashed ${C.line}">` +
            `<div style="font-size:14px;font-weight:900;color:${C.violet};margin-bottom:4px">补充要点</div>` +
            supplements
              .map(
                (s) =>
                  `<div style="font-size:15px;color:${C.ink};line-height:1.65;padding:2px 0">· ${esc(
                    s
                  )}</div>`
              )
              .join('') +
            `</div>`
          : ''),
      C.cardBg,
      C.cardBorder,
      C.radius
    )
  );

  return out.join('');
}

// ---------- 02 会产生哪些影响 ----------

function impactSection(data) {
  const out = [
    sectionTitle('📊', '会产生哪些影响', C.cyan, '02', {
      scale: 1.45,
      palette: C,
      variant: C.sectionVariant || 'badge',
    }),
  ];
  out.push(impactCard('对美股的影响', data.impact?.us, C.violet));
  out.push(impactCard('对A股的影响', data.impact?.cn, C.up));

  const prices = data.impact?.keyPrices || [];
  if (prices.length) out.push(keyPriceCard(prices));
  return out.join('');
}

function mergeNotes(...groups) {
  const map = new Map();
  for (const group of groups) {
    for (const note of group || []) {
      if (note?.sector && !map.has(note.sector)) map.set(note.sector, note);
    }
  }
  return [...map.values()];
}

function overallImpactSection(data) {
  const out = [
    sectionTitle('📊', '后续会产生哪些影响', C.cyan, '02', {
      scale: 1.45,
      palette: C,
      variant: C.sectionVariant || 'badge',
    }),
  ];
  out.push(overallImpactCard(data.impact || {}));
  const prices = data.impact?.keyPrices || [];
  if (prices.length) out.push(keyPriceCard(prices));
  return out.join('');
}

function overallImpactCard(impact) {
  const us = impact.us || {};
  const cn = impact.cn || {};
  const usDir = us.direction || '待观察';
  const cnDir = cn.direction || '待观察';

  let label;
  let tone;
  if (usDir !== cnDir && !/中性|震荡/.test(usDir) && !/中性|震荡/.test(cnDir)) {
    label = `分化（美股${usDir} / A股${cnDir}）`;
    tone = 'flat';
  } else {
    const avg = ((us.score || 0) + (cn.score || 0)) / 2;
    if (avg >= 0.5) {
      label = '整体偏多';
      tone = 'up';
    } else if (avg >= 0.15) {
      label = '整体中性偏多';
      tone = 'up';
    } else if (avg <= -0.5) {
      label = '整体偏空';
      tone = 'down';
    } else if (avg <= -0.15) {
      label = '整体中性偏空';
      tone = 'down';
    } else {
      label = '整体中性 / 震荡';
      tone = 'flat';
    }
  }

  const upNotes = mergeNotes(us.upNotes, cn.upNotes);
  const downNotes = mergeNotes(us.downNotes, cn.downNotes);
  const points = [...new Set([...(us.points || []), ...(cn.points || [])].filter(Boolean))].slice(0, 4);
  const sectors =
    sectorBlock('利好板块', C.up, upNotes) + sectorBlock('利空板块', C.down, downNotes);

  const body = points
    .map(
      (p, idx) =>
        `<div style="display:flex;padding:8px 0;${idx < points.length - 1 ? `border-bottom:1px dashed ${C.line};` : ''}">` +
        `<span style="flex:0 0 auto;width:24px;height:24px;line-height:24px;text-align:center;border-radius:6px;` +
        `background:${C.violet};color:#fff;font-size:13px;font-weight:900;margin-top:2px">${idx + 1}</span>` +
        `<span style="padding-left:8px;font-size:18px;color:${C.ink};line-height:1.68">${esc(p)}</span></div>`
    )
    .join('');

  return (
    `<div style="background:${C.cardBg};border:1px solid ${C.cardBorder};border-radius:${C.radius}px;padding:20px;margin:10px 0;box-shadow:0 10px 26px rgba(37,99,235,.06)">` +
    '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">' +
    `<div style="font-weight:900;color:${C.ink};font-size:21px">整体影响</div>` +
    dirBadge(label, tone) +
    '</div>' +
    sectors +
    `<div style="margin-top:8px">` +
    `<div style="font-size:17px;font-weight:900;color:${C.ink};margin-bottom:2px">推演逻辑</div>` +
    body +
    '</div>' +
    '</div>'
  );
}

function reasonsSection(data) {
  const out = [
    sectionTitle('🧭', '发生的原因', C.amber, '02', {
      scale: 1.45,
      palette: C,
      variant: C.sectionVariant || 'badge',
    }),
  ];
  const brief = buildEventBrief(data.event, data.impact);
  const reasons = buildEventCauses(data.event, data.impact, brief.what);
  const rows = reasons
    .map(
      (reason, idx) =>
        `<div style="display:flex;padding:10px 0;${idx < reasons.length - 1 ? `border-bottom:1px dashed ${C.line};` : ''}">` +
        `<span style="flex:0 0 auto;width:24px;height:24px;line-height:24px;text-align:center;border-radius:6px;` +
        `background:${C.amber};color:#fff;font-size:13px;font-weight:900;margin-top:2px">${idx + 1}</span>` +
        `<span style="padding-left:10px;font-size:18px;color:${C.ink};line-height:1.7">${esc(reason.text)}` +
        (reason.inferred
          ? `<span style="display:inline-block;margin-left:8px;padding:2px 8px;border-radius:999px;` +
            `background:${C.line};color:${C.violet};font-size:12px;font-weight:800;vertical-align:middle">推断</span>`
          : '') +
        '</span></div>'
    )
    .join('');

  out.push(
    card(
      `<div style="font-size:18px;font-weight:900;color:${C.ink};margin-bottom:2px">原因梳理</div>` +
        rows,
      C.cardBg,
      C.cardBorder,
      C.radius
    )
  );
  out.push(
    `<div style="margin-top:10px;font-size:14px;color:${C.faint};line-height:1.7">` +
      '基于事件标题、摘要与主题梳理，标注「推断」的为规则推演。' +
      '</div>'
  );
  return out.join('');
}

function footerSection(data) {
  const impact = data.impact || {};
  return (
    `<div style="margin-top:18px;font-size:17px;font-weight:900;color:${C.violet};letter-spacing:.5px">` +
    '#股票投资# #实时国际消息#' +
    '</div>' +
    `<div style="margin-top:14px;padding-top:14px;border-top:1px dashed #e5e1f2;` +
    `font-size:14px;color:#9a96ab;line-height:1.8">` +
    `${esc(impact.basis || '当前只是个人分析，不构成投资建议')}` +
    '</div>'
  );
}

function sectorBlock(label, color, notes) {
  if (!notes?.length) return '';
  const rows = notes
    .map(
      (n) =>
        `<div style="padding:3px 0;font-size:17px;color:${C.ink};line-height:1.65">` +
        `<b style="color:${C.ink}">${esc(n.sector)}</b>：${esc(n.reason)}</div>`
    )
    .join('');
  return (
    `<div style="padding:8px 0;border-bottom:1px dashed ${C.line}">` +
    `<div style="font-size:17px;font-weight:900;color:${color};margin-bottom:3px">${label}</div>` +
    rows +
    '</div>'
  );
}

function impactCard(title, impact = {}, accent) {
  const points = impact.points?.length
    ? impact.points
    : ['事件对指数的影响偏间接，更多通过风险偏好与相关板块传导。'];

  const sectors =
    sectorBlock('利好板块', C.up, impact.upNotes) +
    sectorBlock('利空板块', C.down, impact.downNotes);

  const body = points
    .map(
      (p, idx) =>
        `<div style="display:flex;padding:8px 0;${idx < points.length - 1 ? `border-bottom:1px dashed ${C.line};` : ''}">` +
        `<span style="flex:0 0 auto;width:24px;height:24px;line-height:24px;text-align:center;border-radius:6px;` +
        `background:${accent};color:#fff;font-size:13px;font-weight:900;margin-top:2px">${idx + 1}</span>` +
        `<span style="padding-left:8px;font-size:18px;color:${C.ink};line-height:1.68">${esc(p)}</span></div>`
    )
    .join('');

  return (
    `<div style="background:${C.cardBg};border:1px solid ${C.cardBorder};border-radius:${C.radius}px;padding:20px 20px;margin:10px 0;box-shadow:0 10px 26px rgba(37,99,235,.06)">` +
    '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px">' +
    `<div style="font-weight:900;color:${C.ink};font-size:21px">${esc(title)}</div>` +
    dirBadge(impact.direction || '待观察', impact.tone) +
    '</div>' +
    sectors +
    `<div style="margin-top:8px">` +
    `<div style="font-size:17px;font-weight:900;color:${C.ink};margin-bottom:2px">推演逻辑</div>` +
    body +
    '</div>' +
    '</div>'
  );
}

function keyPriceCard(rows) {
  const body = rows
    .map(
      (r, idx) =>
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;' +
        `padding:7px 0;${idx < rows.length - 1 ? `border-bottom:1px dashed ${C.line};` : ''}">` +
        `<span style="font-size:17px;color:${C.sub}">${esc(r.name)}</span>` +
        `<span style="font-size:17px;color:${C.ink};font-weight:700">${esc(r.price)} ${esc(
          r.unit
        )} ${pctSpan(r.pct, C)}</span>` +
        '</div>'
    )
    .join('');

  return card(
    `<div style="font-size:18px;font-weight:900;color:${C.ink};margin-bottom:2px">🔎 关键价格</div>` +
      body +
      `<div style="font-size:14px;color:${C.faint};margin-top:5px">仅保留与当前事件相关的价格参照</div>`,
    C.cardBg,
    C.cardBorder,
    C.radius
  );
}

// ---------- 03 后续关注 ----------

function watchSection(data) {
  const impact = data.impact || {};
  const out = [
    sectionTitle('🎯', '后续还应该关注哪些方面', C.pink, '03', {
      scale: 1.45,
      palette: C,
      variant: C.sectionVariant || 'badge',
    }),
  ];

  const watch = (impact.watch || [])
    .map(
      (w, i) =>
        `<div style="padding:8px 0;${i < impact.watch.length - 1 ? `border-bottom:1px dashed ${C.line};` : ''}font-size:18px;color:${C.ink}">` +
        `<span style="color:${C.pink};font-weight:900">${i + 1}.</span> ${esc(w)}</div>`
    )
    .join('');

  out.push(
    card(
      `<div style="font-size:18px;font-weight:900;color:${C.ink};margin-bottom:2px">📌 验证清单</div>` +
        watch +
        `<div style="margin-top:8px;font-size:14px;color:${C.faint}">分析置信度：${esc(
          impact.confidence || '一般'
        )}</div>`,
      C.cardBg,
      C.cardBorder,
      C.radius
    )
  );

  out.push(
    `<div style="margin-top:18px;font-size:17px;font-weight:900;color:${C.violet};letter-spacing:.5px">` +
      '#股票投资# #实时国际消息#' +
      `</div>`
  );

  out.push(
    `<div style="margin-top:14px;padding-top:14px;border-top:1px dashed #e5e1f2;` +
      `font-size:14px;color:#9a96ab;line-height:1.8">` +
      `${esc(impact.basis || '当前只是个人分析，不构成投资建议')}` +
      `</div>`
  );

  return out.join('');
}
