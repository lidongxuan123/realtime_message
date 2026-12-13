import { isBoilerplateLine } from '../lib/text-clean.js';

/**
 * 事件速写：根据热点类型生成「发生了什么」的说明和事实字段。
 * 不同类型用不同的字段组合，避免所有事件都套同一张表。
 */

const TYPE_RULES = [
  {
    id: 'company',
    label: '公司 / 人物',
    re: /英伟达|博通|苹果|微软|特斯拉|亚马逊|谷歌|\bmeta\b|黄仁勋|jensen huang|\bnvidia\b|\bbroadcom\b|财报|\bearnings\b|股价|市值|\bceo\b|董事长|营收|利润|(?<!逆)回购|增持|减持|业绩预告|中标|签约/i,
  },
  {
    id: 'geopolitics',
    label: '地缘局势',
    re: /战争|冲突|袭击|导弹|空袭|封锁|制裁|伊朗|以色列|俄乌|俄罗斯|乌克兰|中东|停火|北约|胡塞|霍尔木兹|红海|\bwar\b|\bconflict\b|sanction/i,
  },
  {
    id: 'policy',
    label: '政策 / 监管',
    re: /证监会|国务院|政治局|财政部|发改委|商务部|工信部|市场监管|约谈|新闻发言人|降准|\blpr\b|专项债|稳增长|刺激政策|资本市场|监管|平准基金|汇金/i,
  },
  {
    id: 'macro',
    label: '宏观数据',
    re: /\bcpi\b|\bppi\b|\bgdp\b|非农|美联储|联储|\bfed\b|通胀|利率|降息|加息|央行|\bpmi\b|社融|\bm2\b|经济数据|国债|收益率|就业|inflation|payrolls/i,
  },
  {
    id: 'quantum',
    label: '量子科技',
    re: /量子|抗量子|后量子|quantum|post-quantum/i,
  },
  {
    id: 'crypto',
    label: '加密资产',
    re: /加密货币|数字货币|虚拟货币|比特币|以太坊|稳定币|区块链|\bbitcoin\b|\bethereum\b|\bcrypto\b|blockchain|quantum|量子/i,
  },
  {
    id: 'commodity',
    label: '大宗商品',
    re: /原油|石油|黄金|金价|白银|铜|铝|锂|铁矿石|天然气|\bopec\b|欧佩克|期货|\bcrude\b|\bgold\b|futures/i,
  },
  {
    id: 'market',
    label: '市场行情',
    re: /纳指|标普|道指|a股|沪指|上证|深证|创业板|指数|美股|港股|nasdaq|s&p|\bdow\b|stock market/i,
  },
];

const ACTOR_RULES = [
  ['英伟达', /英伟达|\bnvidia\b/i],
  ['黄仁勋', /黄仁勋|jensen huang/i],
  ['博通', /博通|\bbroadcom\b/i],
  ['苹果', /苹果|\bapple\b/i],
  ['微软', /微软|\bmicrosoft\b/i],
  ['特斯拉', /特斯拉|\btesla\b/i],
  ['亚马逊', /亚马逊|\bamazon\b/i],
  ['谷歌', /谷歌|\bgoogle\b|\balphabet\b/i],
  ['Meta', /\bmeta\b/i],
  ['美联储', /美联储|\bfed\b|\bfomc\b|鲍威尔|powell/i],
  ['欧洲央行', /欧洲央行|\becb\b|拉加德|lagarde/i],
  ['中国央行', /中国央行|人民银行|央行|\bpboc\b/i],
  ['证监会', /证监会/i],
  ['国务院', /国务院/i],
  ['美国', /美国|特朗普|\btrump\b|白宫|white house/i],
  ['伊朗', /伊朗|\biran\b/i],
  ['以色列', /以色列|\bisrael\b/i],
  ['俄罗斯', /俄罗斯|\brussia\b/i],
  ['乌克兰', /乌克兰|\bukraine\b/i],
  ['OPEC', /\bopec\b|欧佩克/i],
  ['比特币', /比特币|\bbitcoin\b|\bbtc\b/i],
  ['以太坊', /以太坊|\bethereum\b|\beth\b/i],
  ['加密货币', /加密货币|数字货币|\bcrypto\b/i],
  ['量子计算', /量子|quantum/i],
  ['原油', /原油|布伦特|\bwti\b|\bcrude\b/i],
  ['黄金', /黄金|金价|\bgold\b|bullion/i],
  ['美股', /美股|纳斯达克|标普|道指|\bnasdaq\b|\bs&p\b|\bdow\b/i],
  ['A股', /a股|沪指|上证|深证|创业板|沪深/i],
];

const NUMBER_RE =
  /[+\-]?\d[\d,]*(?:\.\d+)?\s*(?:%|％|万亿美元|亿美元|万美元|万亿|亿|万|美元|元|桶|盎司|点|个基点|bp|个百分点)/gi;

const REACTION_RE =
  /(股价|市值|指数|纳指|标普|道指|美股|A股|沪指|油价|金价|原油|黄金|美元|人民币|期货)[^，。；,.;]{0,8}(飙升|大涨|暴涨|暴跌|下跌|上涨|跳水|重挫|反弹|回落|蒸发|创新高|创新低|涨停|跌停|走低|走高)(?:(?:近|超|约)?\s*\d[\d,]*(?:\.\d+)?\s*(?:%|％|万亿美元|亿美元|万美元|万亿|亿|美元|元|点|个基点|bp))?/g;

function classifyType(text, title = '') {
  // 标题里有明确的宏观指标/政策信号时，优先按宏观数据归类，
  // 避免摘要里出现“利润/营收”等词把宏观报告误判成公司事件。
  if (/CPI|PPI|GDP|非农|通胀|利率|美联储|联储|PMI|社融|M2|经济数据/i.test(title)) {
    return TYPE_RULES.find((rule) => rule.id === 'macro') || TYPE_RULES[0];
  }
  for (const rule of TYPE_RULES) {
    if (rule.re.test(text)) return rule;
  }
  return { id: 'other', label: '市场事件' };
}

function extractActors(text) {
  const out = [];
  for (const [name, re] of ACTOR_RULES) {
    if (re.test(text) && !out.includes(name)) out.push(name);
  }
  return out.slice(0, 3);
}

function extractNumbers(text) {
  return [...new Set((String(text).match(NUMBER_RE) || []).map((s) => s.trim()))].slice(0, 4);
}

function extractReaction(text) {
  const matches = [...String(text).matchAll(REACTION_RE)].map((m) => m[0].trim());
  if (!matches.length) return '';
  const score = (value) => (/\d/.test(value) ? 3 : 0) + Math.min(12, value.length);
  matches.sort((a, b) => score(b) - score(a));
  return matches[0];
}

function cleanSummary(event) {
  const raw = event.summaryZh || (/[一-鿿]/.test(event.summary || '') ? event.summary : '');
  let text = String(raw || '')
    .replace(/^【[^】]{4,90}】\s*/, '')
    .trim();
  if (text.length > 200) {
    const cut = text.slice(0, 240);
    const last = Math.max(
      cut.lastIndexOf('。'),
      cut.lastIndexOf('！'),
      cut.lastIndexOf('？'),
      cut.lastIndexOf('. '),
      cut.lastIndexOf('! '),
      cut.lastIndexOf('? ')
    );
    if (last > 80) text = cut.slice(0, last + 1);
  }
  return text;
}

const COMPANY_ACTORS = new Set(['英伟达', '黄仁勋', '博通', '苹果', '微软', '特斯拉', '亚马逊', '谷歌', 'Meta']);
const CRYPTO_ACTORS = new Set(['比特币', '以太坊', '加密货币', '量子计算']);
const INSTITUTIONS = new Set(['美联储', '欧洲央行', '中国央行', '证监会', '国务院', 'OPEC']);
const COUNTRIES = new Set(['美国', '伊朗', '以色列', '俄罗斯', '乌克兰']);
const COMMODITIES = new Set(['原油', '黄金']);
const MARKETS = new Set(['美股', 'A股']);

function actorsForType(type, actors) {
  if (!actors.length) return actors;
  if (type.id === 'company') {
    const companies = actors.filter((a) => COMPANY_ACTORS.has(a));
    return companies.length ? companies : actors.filter((a) => !MARKETS.has(a) && !COMMODITIES.has(a));
  }
  if (type.id === 'geopolitics') {
    const parties = actors.filter((a) => COUNTRIES.has(a) || INSTITUTIONS.has(a));
    if (parties.length) return parties;
  }
  if (type.id === 'macro' || type.id === 'policy') {
    const institutions = actors.filter((a) => INSTITUTIONS.has(a) || COUNTRIES.has(a));
    if (institutions.length) return institutions;
  }
  if (type.id === 'quantum') {
    const list = actors.filter((a) => a === '量子计算');
    if (list.length) return list;
  }
  if (type.id === 'crypto') {
    const list = actors.filter((a) => CRYPTO_ACTORS.has(a));
    if (list.length) return list;
  }
  if (type.id === 'commodity') {
    const commodities = actors.filter((a) => COMMODITIES.has(a) || a === 'OPEC');
    if (commodities.length) return commodities;
  }
  if (type.id === 'market') {
    const markets = actors.filter((a) => MARKETS.has(a));
    if (markets.length) return markets;
  }
  return actors;
}

function firstSentence(text) {
  const value = String(text || '').trim();
  if (!value) return '';
  const sentence = value.split(/[。！？!?]/)[0];
  return sentence ? `${sentence}。` : '';
}

function typeContext(type, actors, numbers, themes) {
  const actor = actors.length ? actors.join('、') : '相关各方';
  const theme = themes.length ? themes.join('、') : type.label;
  switch (type.id) {
    case 'company':
      return `事件主体为${actor}，涉及${theme}。`;
    case 'macro':
      return `这是一条${theme}相关的宏观消息。`;
    case 'geopolitics':
      return `事件涉及${actor}。`;
    case 'policy':
      return `政策发布方为${actor}，涉及${theme}。`;
    case 'commodity':
      return `涉及${actor}，价格变化为${numbers.join('、') || '—'}。`;
    case 'market':
      return '这是一条市场行情消息。';
    default:
      return `事件涉及${actor}。`;
  }
}

function normalizeForCompare(text) {
  return String(text || '')
    .replace(/[「」“”"'‘’：:，,。；;、\s]/g, '')
    .trim();
}

function endSentence(text) {
  const value = String(text || '').trim();
  if (!value) return '';
  return /[。！？!?]$/.test(value) ? value : `${value}。`;
}

function composeWhat(event, type, summary, actors, numbers, themes) {
  const title = String(event.titleZh || event.title || '').trim();
  let detail = summary;

  if (detail.startsWith(title)) detail = detail.slice(title.length).trim();

  // 摘要如果明显是栏目介绍/订阅说明，或者完全没提到事件主体和市场，则不使用
  const actorInSummary = actors.some(
    (a) => detail.includes(a) || (a === 'Meta' && /\bmeta\b/i.test(detail))
  );
  const MARKET_TERMS = /标普|纳斯达克|道指|指数|半导体|原油|黄金|美元|美债|板块|市场|股价|市值/;
  const NOISE_RE = /投资俱乐部|订阅|newsletter|subscribe|每个工作日都会发布/;
  if (detail && actors.length && !actorInSummary && !MARKET_TERMS.test(detail)) detail = '';
  if (detail && NOISE_RE.test(detail)) detail = '';

  const titleKey = normalizeForCompare(title).slice(0, 12);
  const detailKey = normalizeForCompare(detail).slice(0, 12);
  const similar =
    titleKey &&
    detailKey &&
    (titleKey.slice(0, 7) === detailKey.slice(0, 7) ||
      titleKey.startsWith(detailKey.slice(0, 5)) ||
      detailKey.startsWith(titleKey.slice(0, 5)));

  const parts = [];
  if (similar && detail) {
    // 摘要本身已经复述了标题，不再重复标题
    const head = event.time ? `${event.time}，` : '';
    parts.push(`${head}${endSentence(detail)}`);
  } else {
    parts.push(event.time ? `${event.time}，${endSentence(title)}` : endSentence(title));
    if (detail) parts.push(endSentence(detail));
  }

  if (!detail || detail.length < 40) {
    const context = typeContext(type, actors, numbers, themes);
    if (context && !parts.join('').includes(context)) parts.push(context);
  }
  return parts.join('');
}

function buildFacts(type, event, actors, numbers, reaction, impact, themes, summary) {
  const facts = [{ label: '发生时间', value: event.time || '—' }];
  const actorText = actors.length ? actors.join('、') : '—';
  const numberText = numbers.length ? numbers.join('、') : '—';
  const reactionText = reaction || '—';
  const upSectors = [...(impact.us?.up || []), ...(impact.cn?.up || [])];

  switch (type.id) {
    case 'company':
      facts.push({ label: '事件主体', value: actorText });
      facts.push({ label: '关键数字', value: numberText });
      facts.push({ label: '市场反应', value: reactionText });
      break;
    case 'macro':
      facts.push({ label: '宏观主题', value: themes.join('、') || actorText });
      facts.push({ label: '关键数字', value: numberText });
      facts.push({ label: '市场反应', value: reactionText });
      break;
    case 'geopolitics':
      facts.push({ label: '涉及方', value: actorText });
      facts.push({ label: '关键动作', value: event.titleZh || event.title || '—' });
      facts.push({ label: '市场反应', value: reactionText });
      break;
    case 'policy':
      facts.push({ label: '发布方', value: actorText });
      facts.push({ label: '政策要点', value: firstSentence(summary) || '—' });
      facts.push({ label: '受益方向', value: upSectors.slice(0, 5).join('、') || '—' });
      break;
    case 'quantum':
      facts.push({ label: '涉及领域', value: actorText !== '—' ? actorText : '量子科技' });
      facts.push({ label: '关键进展', value: firstSentence(summary) || reactionText });
      facts.push({ label: '驱动因素', value: themes.join('、') || '—' });
      break;
    case 'crypto':
      facts.push({ label: '涉及品种', value: actorText !== '—' ? actorText : themes.join('、') || '—' });
      facts.push({
        label: '价格变化',
        value: numberText !== '—' ? numberText : reactionText,
      });
      facts.push({ label: '驱动因素', value: themes.join('、') || '—' });
      break;
    case 'commodity':
      facts.push({ label: '涉及品种', value: actorText !== '—' ? actorText : themes.join('、') || '—' });
      facts.push({
        label: '价格变化',
        value:
          reaction && /\d/.test(reaction)
            ? reaction
            : [numberText !== '—' ? numberText : '', reaction].filter(Boolean).join('，') || '—',
      });
      facts.push({ label: '驱动因素', value: themes.join('、') || '—' });
      break;
    case 'market':
      facts.push({ label: '市场 / 指数', value: actorText !== '—' ? actorText : themes.join('、') || '—' });
      facts.push({
        label: '关键变化',
        value:
          reaction && /\d/.test(reaction)
            ? reaction
            : [numberText !== '—' ? numberText : '', reaction].filter(Boolean).join('，') || '—',
      });
      facts.push({ label: '资金 / 板块', value: upSectors.slice(0, 5).join('、') || '—' });
      break;
    default:
      facts.push({ label: '事件主体', value: actorText });
      facts.push({ label: '关键信息', value: firstSentence(summary) || '—' });
      facts.push({ label: '市场反应', value: reactionText });
  }

  return facts;
}

const CAUSE_PATTERNS = [
  /由于([^。；，]{4,40})/g,
  /因为([^。；，]{4,40})/g,
  /受([^。；，]{4,30})影响/g,
  /在([^。；，]{4,30})的(?:背景|影响|带动|情况)下/g,
  /原因是([^。；，]{4,40})/g,
  /自([^。；，]{4,30})以来/g,
  /随着([^。；，]{4,40})/g,
  /在([^。；，]{4,30})(?:之后|后)/g,
  /\b(?:as|because|due to|after|amid|following)\s+([^.,;]{8,80})/gi,
];

const THEME_CAUSES = {
  'oil-price-down': ['供应预期改善或需求走弱', '地缘风险溢价回落'],
  'oil-price-up': ['供应扰动或地缘风险上升', '需求预期改善'],
  'oil-tight': ['OPEC+ 减产或供应中断', '库存下降与地缘风险'],
  'oil-glut': ['OPEC+ 增产或库存上升', '需求预期走弱'],
  'war-escalation': ['地缘冲突升级', '市场避险情绪升温'],
  'war-deescalation': ['停火或谈判预期升温', '风险溢价回落'],
  'core-inflation': ['能源价格回落但核心通胀仍有黏性', '美联储转向预期推迟'],
  'inflation-hot': ['通胀数据超预期', '能源或服务价格推升'],
  'inflation-pass-through': ['经济过热放大能源价格传导', '核心通胀黏性使美联储更难转向'],
  'inflation-cool': ['通胀数据低于预期', '能源价格回落'],
  'fed-ease': ['降息预期升温', '利率下行预期'],
  'fed-tight': ['鹰派表态或加息预期', '通胀压力仍高'],
  'us-tech-miss': ['财报或指引不及预期', '高估值下利率与风险偏好变化'],
  'us-tech-beat': ['财报或指引超预期', 'AI / 科技景气度提升'],
  'us-tech-rally': ['科技股风险偏好回升', '板块资金从防御回流成长'],
  'cn-policy-ease': ['政策宽松或稳增长预期', '流动性改善'],
  'cn-policy-tight': ['监管收紧或风险处置', '风险偏好下降'],
  tariff: ['关税或贸易摩擦升级', '供应链与成本担忧'],
  'crypto-rally': ['资金回流风险资产', '监管或ETF资金面改善'],
  'crypto-selloff': ['风险偏好下降', '监管收紧或资金流出'],
  'quantum-crypto': ['量子计算对传统加密的潜在威胁', '后量子密码与安全需求上升'],
  'gold-rally': ['避险需求或实际利率下行', '美元走弱'],
  'gold-selloff': ['实际利率上行或避险降温', '美元走强'],
  'commodity-rally': ['供需偏紧或需求预期改善', '库存下降'],
  'commodity-slump': ['需求走弱或供应增加', '库存上升'],
  'dollar-strong': ['美联储偏鹰或避险资金回流', '利差走阔'],
  'dollar-weak': ['降息预期或风险偏好回升', '美元走弱'],
  'yield-up': ['美债供给或通胀预期上升', '降息预期降温'],
  'bank-stress': ['银行流动性或信用风险', '风险偏好下降'],
};

const TYPE_CAUSE_FALLBACK = {
  company: '盈利预期、估值或行业景气的重新定价',
  macro: '数据与市场预期之间的落差',
  geopolitics: '局势升级或缓和带来的风险溢价变化',
  policy: '政策方向、力度或落地节奏的变化',
  quantum: '技术进展或标准化预期的变化',
  crypto: '资金面、监管预期或风险偏好的变化',
  commodity: '供需、库存或风险溢价的变化',
  market: '资金面与风险偏好的变化',
  other: '事件直接触发，叠加市场情绪与板块资金轮动',
};

function bigrams(text) {
  const value = normalizeForCompare(text);
  const out = new Set();
  for (let i = 0; i < value.length - 1; i++) out.add(value.slice(i, i + 2));
  return out;
}

/** 判断两句话是否在说同一件事（包含关系或二元组 Jaccard 重合度足够高） */
export function similarText(a, b, threshold = 0.4) {
  const na = normalizeForCompare(a);
  const nb = normalizeForCompare(b);
  if (!na || !nb) return false;
  if (na === nb || na.includes(nb) || nb.includes(na)) return true;
  const A = bigrams(na);
  const B = bigrams(nb);
  if (!A.size || !B.size) return false;
  let inter = 0;
  for (const gram of A) if (B.has(gram)) inter++;
  return inter / (A.size + B.size - inter) >= threshold;
}

function extractCausalPhrases(text) {
  const out = [];
  const value = String(text || '');
  for (const re of CAUSE_PATTERNS) {
    re.lastIndex = 0;
    for (const match of value.matchAll(re)) {
      const phrase = String(match[1] || '')
        .trim()
        .replace(/[，。；,.;]$/, '');
      if (phrase.length >= 4 && !out.includes(phrase)) out.push(phrase);
    }
  }
  return out;
}

/**
 * 梳理事件原因：原文正文化先，其次标题/摘要，最后用主题映射补推断。
 * what 已包含的因果句不再重复展示，只补充用户还没看到的解释。
 */
export function buildEventCauses(event = {}, impact = {}, what = '', articleText = '') {
  const text = `${event.titleZh || event.title || ''} ${event.summaryZh || event.summary || ''}`;
  const rawCauses = [];
  const candidates = [
    ...(articleText ? extractCausalPhrases(articleText) : []),
    ...extractCausalPhrases(text),
  ];
  for (const phrase of candidates) {
    if (rawCauses.some((item) => similarText(item, phrase))) continue;
    rawCauses.push(phrase);
    if (rawCauses.length >= 4) break;
  }
  const factual = (what ? rawCauses.filter((phrase) => !similarText(what, phrase)) : rawCauses).slice(
    0,
    2
  );

  const inferred = [];
  for (const theme of impact.themes || []) {
    for (const cause of THEME_CAUSES[theme.id] || []) {
      if (!inferred.includes(cause)) inferred.push(cause);
    }
    if (inferred.length >= 2) break;
  }

  const reasons = factual.map((text) => ({ text, inferred: false }));
  for (const cause of inferred) {
    if (reasons.length >= 3) break;
    if (reasons.some((r) => similarText(r.text, cause))) continue;
    reasons.push({ text: cause, inferred: true });
  }
  // 没有新解释时，至少保留一条原文因果句，避免「原因」板块空白
  if (!reasons.length && rawCauses.length) {
    reasons.push({ text: rawCauses[0], inferred: false });
  }
  if (!reasons.length) {
    const typeId = classifyType(text, event.titleZh || event.title || '').id;
    reasons.push({
      text: TYPE_CAUSE_FALLBACK[typeId] || TYPE_CAUSE_FALLBACK.other,
      inferred: true,
    });
  }
  return reasons.slice(0, 3);
}

/**
 * 背景与前提：回答“这件事为什么发生、需要先知道什么”。
 * 先取摘要里带背景/因果标记的句子，再用类型知识补足前提，避免只交代事件本身。
 */
const BACKGROUND_MARKERS =
  /此前|早前|早些时候|上周|上月|去年|今年|自[^。；，]{2,25}以来|长期以来|过去[^。；，]{0,10}(?:年|个月)|背景|由于|因为|受[^。；，]{2,20}影响|在[^。；，]{2,25}(?:背景|情况|环境)下|市场(?:担忧|预期|担心)|分析师|数据显示|报告显示|after|amid|due to|because|following|since|historically/i;

function premiseFor(type, event = {}, impact = {}) {
  const text = `${event.titleZh || event.title || ''} ${event.summaryZh || event.summary || ''}`;
  const themes = (impact.themes || []).map((t) => t.label).filter(Boolean);

  switch (type) {
    case 'macro':
      if (/CPI|PPI|通胀|inflation/i.test(text)) {
        return [
          '通胀数据是美联储利率路径的核心输入：数据高于预期通常意味着降息推迟，美债收益率和美元走强，高估值成长股承压；低于预期则相反。',
          '单次通胀数据还要结合分项（能源、房租、服务）和趋势看，市场更关注核心分项是否持续降温。',
        ];
      }
      if (/非农|就业|失业|payroll|jobless|unemployment/i.test(text)) {
        return [
          '就业数据通过“增长—通胀—利率”链条影响市场：就业过热会强化紧缩预期，就业走弱则提升降息预期。',
          '市场通常同时看新增就业、失业率和薪资增速，三者方向不一致时，利率预期的反应会更纠结。',
        ];
      }
      if (/美联储|联储|\bfed\b|fomc|鲍威尔|powell|利率|降息|加息/i.test(text)) {
        return [
          '美联储政策的核心是平衡通胀与就业，市场交易的不是决议本身，而是决议相对此前预期的落差。',
          '点阵图、声明措辞和发布会表态都会影响利率路径定价，进而传导到美元、美债和风险资产。',
        ];
      }
      return [
        '宏观数据的背景是市场对增长与利率路径的定价，单次数据需要放在趋势中理解。',
        themes.length ? `当前市场关注的主线包括${themes.join('、')}。` : '',
      ].filter(Boolean);
    case 'company':
      if (/(?<!逆)回购/.test(text)) {
        return [
          '回购的影响主要看三个变量：回购金额占流通市值的比例、回购股份是注销还是用于股权激励、以及回购价相对现价的位置。',
          '金额占比很小、又不注销的回购，更多是信号意义，难以单独改变筹码结构和趋势。',
        ];
      }
      return [
        '个股消息需要区分“事实”与“预期差”：财报、指引、订单或高管表态之所以影响股价，是因为它们改变了市场对盈利和估值的假设。',
        '同一消息在高低估值环境下的反应不同，后续还要看成交量、机构持仓和产业链公司的跟随。',
      ];
    case 'geopolitics':
      return [
        '地缘事件的传导链条通常是：冲突升级→供应中断概率上升→原油、黄金、美元等避险资产走强→风险资产承压；局势降级则反向。',
        '市场会先评估事件是否影响能源运输、航运成本和全球风险偏好，再决定是否给风险溢价。',
      ];
    case 'policy':
      return [
        '政策事件通常按“预期—落地—验证”三段式交易：市场先交易方向，再观察力度和细则，最后看执行数据。',
        '判断政策影响，除了方向，还要看覆盖范围、资金规模和落地节奏。',
      ];
    case 'quantum':
      if (/加密|加密货币|比特币|crypto|bitcoin/i.test(text)) {
        return [
          '比特币、以太坊等公链目前主要使用 ECDSA / Schnorr 等椭圆曲线签名；量子计算机达到足够规模后，Shor 算法理论上可以破解这类签名。',
          'NIST 已推进后量子密码（PQC）标准化，但钱包、交易所、托管机构和公链的签名迁移是长期工程，不是一次升级。',
        ];
      }
      return [
        '量子科技的背景是硬件规模、纠错能力和后量子密码标准化的进展，主题投资往往先于商业化落地。',
        '判断相关消息的含金量，要看它是否改变了量子比特数、错误率或标准化时间表。',
      ];
    case 'crypto':
      if (/量子|quantum/i.test(text)) {
        return [
          '比特币、以太坊等公链目前主要使用 ECDSA / Schnorr 等椭圆曲线签名；量子计算机达到足够规模后，Shor 算法理论上可以破解这类签名。',
          'NIST 已推进后量子密码（PQC）标准化，但钱包、交易所、托管机构和公链的签名迁移是长期工程，不是一次升级。',
        ];
      }
      return [
        '加密资产的价格主线通常是美元流动性、监管预期和 ETF 资金流；短期价格由资金面主导，安全与合规叙事更多影响中长期估值。',
        '链上数据、稳定币流动性和交易所资金流，是判断行情持续性的常用参照。',
      ];
    case 'commodity':
      return [
        '商品价格由供需、库存、成本和风险溢价共同决定；单一消息能否改变趋势，取决于它是否改变这些变量。',
        '后续需要区分短期情绪冲击和实际供需变化，库存与产量数据是重要验证。',
      ];
    case 'market':
      return [
        '行情消息要结合成交量、资金流向和板块轮动理解，指数涨跌本身不说明驱动因素。',
        '判断行情能否延续，通常要看领涨板块、成交额和外资/机构资金是否配合。',
      ];
    default:
      return [
        '理解这类事件需要区分已确认事实、市场预期和后续验证信号，避免只根据标题下结论。',
        '后续官方表态、数据披露和市场价格反应，是判断事件影响能否持续的关键。',
      ];
  }
}

function splitSentences(text) {
  return String(text || '')
    .split(/(?<=[。！？!?])\s*|\n+|(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

export function buildEventBackground(
  event = {},
  impact = {},
  what = '',
  brief = null,
  articleText = ''
) {
  const base = brief || buildEventBrief(event, impact);
  const rawSummary = String(event.summaryZh || event.summary || '').trim();
  const eventText = `${event.titleZh || event.title || ''} ${rawSummary}`.trim();
  const whatKey = normalizeForCompare(what);
  const out = [];

  const add = (sentence) => {
    const value = String(sentence || '')
      .replace(/^[。；，\s]+/, '')
      .trim();
    if (value.length < 8 || value.length > 180) return false;
    if (isBoilerplateLine(value)) return false;
    const key = normalizeForCompare(value);
    if (!key) return false;
    if (whatKey && whatKey.includes(key)) return false;
    if (what && similarText(what, value)) return false;
    // 不要用复述事件本身的句子充当「背景」
    if (eventText && similarText(eventText, value)) return false;
    const overlaps = out.some((s) => {
      const keyOf = normalizeForCompare(s);
      return (
        keyOf.includes(key) ||
        key.includes(keyOf) ||
        similarText(s, value)
      );
    });
    if (overlaps) return false;
    out.push(endSentence(value));
    return true;
  };

  // 原文正文优先：先找带背景/因果标记的句子；没有标记时取正文前几句
  const collect = (text, { limit = 2, allowLead = false } = {}) => {
    const sentences = splitSentences(text);
    let added = 0;
    for (const sentence of sentences) {
      if (added >= limit || out.length >= 3) return;
      if (!BACKGROUND_MARKERS.test(sentence)) continue;
      if (add(sentence)) added++;
    }
    if (added || !allowLead) return;
    for (const sentence of sentences) {
      if (added >= limit || out.length >= 3) return;
      if (sentence.length < 30 || sentence.length > 180) continue;
      if (add(sentence)) added++;
    }
  };

  collect(articleText, { limit: 2, allowLead: true });
  collect(rawSummary, { limit: 2 });

  for (const sentence of premiseFor(base.type, event, impact)) {
    if (out.length >= 3) break;
    add(sentence);
  }

  return out;
}

const TYPE_BACKGROUNDS = {
  company: [
    (actors) => `从市场表现看，${actors[0] || '相关公司'}的股价变化是本次事件最直接的反应。`,
    () => '在消息面尚未完全明朗前，股价波动可能更多受情绪、资金和板块联动影响。',
    () => '后续需要关注公司官方表态、成交量与产业链公司的跟随情况。',
    () => '公司基本面、估值和行业景气度仍是判断股价持续性的关键。',
  ],
  macro: [
    (actors, numbers, themes) =>
      `从报告/数据内容看，核心变量是${themes.join('、') || '通胀与利率路径'}。`,
    () => '市场会据此重新评估降息时点、美元和美债收益率的走向。',
    () => '后续需要结合更多数据验证这一变化是否持续。',
    () => '这一变化对美联储政策路径的影响，仍需结合后续通胀和就业数据观察。',
  ],
  geopolitics: [
    (actors) => `从事件本身看，涉及方包括${actors.join('、') || '相关各方'}。`,
    () => '市场主要关注事件对能源供应、避险情绪和风险资产的影响。',
    () => '后续需要跟踪各方表态和局势是否进一步升级。',
    () => '能源、航运和避险资产的价格变化，是观察事件外溢影响的重要窗口。',
  ],
  policy: [
    (actors) => `从政策内容看，发布方为${actors.join('、') || '相关部门'}。`,
    () => '市场关注政策力度、覆盖范围和落地节奏。',
    () => '后续需要观察配套细则和资金是否到位。',
    () => '受益方向能否兑现，取决于政策执行力度和市场风险偏好。',
  ],
  quantum: [
    () => '从技术进展看，量子计算与后量子密码是本次事件的核心领域。',
    () => '市场关注技术突破、标准化进展和商业化落地节奏。',
    () => '后续需要跟踪政策、订单和产业链验证情况。',
    () => '量子科技仍偏主题投资，消息面情绪容易放大相关标的波动。',
  ],
  crypto: [
    (actors) => `从价格与资金面看，${actors.join('、') || '加密资产'}是本次事件的核心品种。`,
    () => '市场关注监管政策、ETF资金流和链上数据的变化。',
    () => '后续需要跟踪成交量、稳定币流动性和风险偏好。',
    () => '加密资产波动较大，消息面情绪容易放大价格变化。',
  ],
  commodity: [
    (actors, numbers) =>
      `从价格数据看，涉及品种为${actors.join('、') || '相关商品'}，关键数字包括${
        numbers.join('、') || '—'
      }。`,
    () => '市场关注供需变化、库存和风险溢价。',
    () => '后续需要跟踪库存、产量和政策变化。',
    () => '库存、产量和需求端的变化，决定价格波动的持续性。',
  ],
  market: [
    () => '从盘面看，市场关注指数变化、资金流向和板块轮动。',
    () => '后续需要观察成交量能否配合。',
    () => '资金面和成交量能否配合，决定行情能否延续。',
  ],
  other: [
    () => '从已披露的信息看，事件仍在发酵，具体影响取决于后续官方表态和数据验证。',
    () => '后续需要关注事件进展、市场情绪和板块资金的变化。',
  ],
};

function trimToMax(text, max) {
  const value = String(text || '');
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  const last = Math.max(
    cut.lastIndexOf('。'),
    cut.lastIndexOf('！'),
    cut.lastIndexOf('？'),
    cut.lastIndexOf('. '),
    cut.lastIndexOf('! '),
    cut.lastIndexOf('? ')
  );
  return last > 120 ? cut.slice(0, last + 1) : cut;
}

/** format-1 使用更完整的「发生了什么」描述，目标 180–280 字 */
export function buildLongWhat(event = {}, impact = {}, brief = null) {
  const base = brief || buildEventBrief(event, impact);
  const parts = [base.what];
  const text = () => parts.join('');
  const add = (sentence) => {
    const value = String(sentence || '').trim();
    if (!value) return;
    if (text().includes(value.replace(/[。！？!?]$/, ''))) return;
    if (text().length >= 180) return;
    parts.push(/[。！？!?]$/.test(value) ? value : `${value}。`);
  };

  const fact = Object.fromEntries((base.facts || []).map((f) => [f.label, f.value]));
  const actorText = fact['事件主体'] || fact['涉及方'] || fact['涉及品种'] || fact['发布方'];
  if (actorText && actorText !== '—' && !text().includes(actorText)) {
    add(`事件主体为${actorText}`);
  }

  const numberText = fact['关键数字'] || fact['价格变化'];
  if (numberText && numberText !== '—') {
    const items = numberText.split(/[、，]/).map((s) => s.trim()).filter(Boolean);
    if (!items.length || !items.every((n) => text().includes(n))) {
      add(`关键数字包括${numberText}`);
    }
  }

  const reaction = fact['市场反应'];
  if (reaction && reaction !== '—' && !text().includes(reaction)) {
    add(`市场反应表现为${reaction}`);
  }

  const backgrounds = TYPE_BACKGROUNDS[base.type] || TYPE_BACKGROUNDS.other;
  const themes = (impact.themes || []).map((t) => t.label);
  for (const factory of backgrounds) {
    if (text().length >= 180) break;
    add(factory(base.actors || [], base.numbers || [], themes));
  }

  if (text().length < 180 && !text().includes('后续需要')) {
    add('从已披露的信息看，事件仍在发酵，具体影响取决于后续官方表态和数据验证');
  }
  if (text().length < 180) {
    add('目前公开信息仍在更新，市场对细节的消化需要时间');
  }
  if (text().length < 180) {
    add('事件的具体影响还会受到市场环境和资金面的影响');
  }

  return trimToMax(text(), 280);
}

/**
 * @param {object} event 热点事件
 * @param {object} impact 影响分析结果
 */
export function buildEventBrief(event = {}, impact = {}) {
  const text = `${event.title || ''} ${event.titleZh || ''} ${event.summary || ''} ${event.summaryZh || ''}`;
  const type = classifyType(text, event.titleZh || event.title || '');
  const summary = cleanSummary(event);
  const themes = (impact.themes || []).map((t) => t.label);
  const actors = actorsForType(type, extractActors(text));
  const numbers = extractNumbers(`${event.titleZh || event.title || ''} ${summary}`);
  const reaction = extractReaction(`${event.titleZh || event.title || ''} ${summary}`);

  return {
    type: type.id,
    typeLabel: type.label,
    what: composeWhat(event, type, summary, actors, numbers, themes),
    facts: buildFacts(type, event, actors, numbers, reaction, impact, themes, summary),
    actors,
    numbers,
    reaction,
  };
}
