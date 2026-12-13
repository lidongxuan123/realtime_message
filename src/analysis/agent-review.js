import {
  buildEventBackground,
  buildEventBrief,
  buildEventCauses,
  buildLongWhat,
  similarText,
} from './event-brief.js';

/**
 * Agent 内容审查：
 * 1. 校验生成内容是否覆盖关键词、是否有足够的事件描述和影响分析；
 * 2. 内容正确时，补充背景、前提原因、关键数字、主体、影响主线和后续关注；
 * 3. 审查结果会写入 data.agentReview，渲染时插入「背景与原因」和「补充要点」。
 */

const SIDE_ALIASES = {
  抗量子加密: ['抗量子加密', '抗量子', '后量子', '量子', 'quantum', 'post-quantum'],
  抗量子: ['抗量子', '后量子', '量子', 'quantum', 'post-quantum'],
  量子加密: ['量子加密', '量子', 'quantum'],
  量子: ['量子', 'quantum'],
  加密货币: ['加密货币', '加密', '比特币', '数字货币', 'crypto', 'bitcoin', 'blockchain'],
  加密: ['加密', '加密货币', '比特币', 'crypto', 'bitcoin', 'blockchain'],
  比特币: ['比特币', 'bitcoin', 'btc', '加密货币', 'crypto'],
  黄仁勋: ['黄仁勋', 'jensen huang', '英伟达', 'nvidia'],
  英伟达: ['英伟达', 'nvidia', '黄仁勋', 'jensen huang'],
};

function keywordSides(keyword) {
  return String(keyword || '')
    .split(/对|和|的影响|影响/)
    .map((side) => side.trim())
    .filter((side) => side.length >= 2);
}

function sideMatches(text, side) {
  const terms = SIDE_ALIASES[side] || [side];
  return terms.some((term) => text.includes(term.toLowerCase()));
}

function buildSupplements(data, brief, what, keyword) {
  const event = data.event || {};
  const impact = data.impact || {};
  const text = `${event.title || ''} ${event.titleZh || ''} ${event.summary || ''} ${
    event.summaryZh || ''
  }`;
  const supplements = [];

  if (/抗量子|量子/.test(text) && /加密|加密货币|crypto/i.test(text)) {
    supplements.push(
      'NIST 已推进后量子密码（PQC）标准化，迁移不是一次性升级，而是钱包、交易所、托管机构和公链的长期改造。',
      '短期加密资产价格仍由流动性和监管主导；量子威胁更多影响安全叙事、老钱包迁移和公链升级共识。',
      '主题受益方向集中在量子计算、网络安全、密码安全和数字货币，但多数标的仍偏概念，需结合订单和政策验证。'
    );
  }

  const numbers = (brief.numbers || []).filter((n) => !what.includes(n));
  if (numbers.length) supplements.push(`关键数字：${numbers.slice(0, 4).join('、')}`);

  const actors = (brief.actors || []).filter((a) => !what.includes(a));
  if (actors.length) supplements.push(`涉及主体：${actors.slice(0, 3).join('、')}`);

  const themes = (impact.themes || []).map((t) => t.label).filter(Boolean);
  if (themes.length) supplements.push(`影响主线：${themes.join('、')}`);

  const watch = impact.watch || [];
  if (watch.length) supplements.push(`后续关注：${watch.slice(0, 2).join('；')}`);

  return [...new Set(supplements)].slice(0, 4);
}

export function reviewContent(data, keyword = '', format = 'full', articleText = '') {
  const event = data.event || {};
  const impact = data.impact || {};
  const text = `${event.title || ''} ${event.titleZh || ''} ${event.summary || ''} ${
    event.summaryZh || ''
  }`.toLowerCase();

  const brief = buildEventBrief(event, impact);
  const what = format === 'format-1' ? buildLongWhat(event, impact, brief) : brief.what;
  const issues = [];
  const missing = [];

  for (const side of keywordSides(keyword)) {
    if (!sideMatches(text, side)) missing.push(side);
  }
  if (missing.length) issues.push(`缺少关键词：${missing.join('、')}`);

  const minLength = format === 'format-2' ? 60 : 120;
  if (!what || what.length < minLength) issues.push('发生了什么描述过短');

  if (format === 'format-1' || format === 'full') {
    const hasImpact =
      (impact.themes || []).length > 0 ||
      (impact.us?.up || []).length > 0 ||
      (impact.cn?.up || []).length > 0 ||
      (impact.us?.points || []).length > 0 ||
      (impact.cn?.points || []).length > 0;
    if (!hasImpact) issues.push('缺少影响分析');
  }

  const background = buildEventBackground(event, impact, what, brief, articleText);
  const causes = buildEventCauses(event, impact, what, articleText).filter(
    (cause) => !background.some((sentence) => similarText(sentence, cause.text))
  );

  return {
    ok: issues.length === 0,
    issues,
    missing,
    whatLength: what?.length || 0,
    context: { background, causes },
    supplements: buildSupplements(data, brief, what, keyword),
  };
}
