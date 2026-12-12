import { fetchText, fetchJson } from '../lib/http.js';

/**
 * 热点速递采集器
 * - 国内：东方财富 7×24、新浪财经 7×24
 * - 海外：CNBC、MarketWatch、WSJ、Nasdaq、OilPrice 等公开 RSS
 * 统一归一化、去重、按「经济/战争/石油/黄金/美股/A股/期货」分类打分，
 * 输出可直接用于封面选事件、板块速览和影响分析的 ranked 列表。
 */

const TOPIC_DEFS = [
  {
    key: 'war',
    label: '战争',
    emoji: '⚔️',
    priority: 7,
    re: /俄乌|俄罗斯|乌克兰|普京|泽连斯基|中东|伊朗|以色列|加沙|黎巴嫩|胡塞|真主党|北约|战争|冲突|空袭|导弹|无人机|停火|袭击|军事|制裁|\bwars?\b|\bconflicts?\b|russia|ukraine|iran|israel|gaza|houthi|hezbollah|nato|ceasefire|\bstrikes?\b|\battacks?\b|\bmilitary\b|\bsanctions?\b|escalat/gi,
    coreRe: /战争|冲突|停火|俄乌|俄罗斯|乌克兰|中东|伊朗|以色列|加沙|\bwars?\b|\bconflicts?\b|ceasefire/i,
  },
  {
    key: 'oil',
    label: '石油',
    emoji: '🛢️',
    priority: 6,
    re: /原油|石油|油价|欧佩克|布伦特|汽油|柴油|炼油|油气|能源供应|\bcrude\b|\boil\b|opec|brent|wti|gasoline|diesel|refiner|energy prices/gi,
    coreRe: /原油|石油|油价|\bcrude\b|\boil\b|opec|brent|wti/i,
  },
  {
    key: 'gold',
    label: '黄金',
    emoji: '🥇',
    priority: 6,
    re: /黄金|金价|白银|避险|金矿|\bgold\b|bullion|safe.?haven|silver price/gi,
    coreRe: /黄金|金价|\bgold\b|bullion/i,
  },
  {
    key: 'a',
    label: 'A股',
    emoji: '🏮',
    priority: 5,
    re: /A股|沪指|上证|深证|创业板|科创板|北向资金|两市|涨停|跌停|券商|沪深|中证|A50|证监会|中国股市/gi,
    coreRe: /A股|沪指|上证|深证|创业板|科创板|沪深/i,
  },
  {
    key: 'us',
    label: '美股',
    emoji: '🗽',
    priority: 5,
    re: /美股|纳指|纳斯达克|标普|道琼斯|道指|华尔街|七巨头|7巨头|英伟达|黄仁勋|jensen huang|苹果|微软|特斯拉|亚马逊|谷歌|科技股|财报|\bnasdaq\b|s&p|dow|wall street|nvidia|apple|microsoft|tesla|amazon|google|meta|earnings|tech stocks|magnificent seven|stock market|shares/gi,
    coreRe: /美股|纳指|纳斯达克|标普|道琼斯|道指|七巨头|英伟达|黄仁勋|\bnasdaq\b|\bs&p\b|\bdow\b/i,
  },
  {
    key: 'quantum',
    label: '量子科技',
    emoji: '⚛️',
    priority: 5,
    re: /量子|抗量子|后量子|quantum|post-quantum|quantum computing|quantum encryption/i,
    coreRe: /量子|quantum/i,
  },
  {
    key: 'crypto',
    label: '加密货币',
    emoji: '🪙',
    priority: 5,
    re: /加密货币|数字货币|虚拟货币|加密资产|比特币|以太坊|稳定币|区块链|\bbitcoin\b|\bethereum\b|\bcrypto\b|blockchain|stablecoin|digital asset|\bbtc\b|\beth\b/i,
    coreRe: /比特币|以太坊|加密货币|\bbitcoin\b|\bethereum\b|\bcrypto\b/i,
  },
  {
    key: 'futures',
    label: '期货',
    emoji: '📊',
    priority: 4,
    re: /期货|大宗商品|铜价|铝价|碳酸锂|铁矿石|螺纹钢|焦煤|焦炭|农产品|玉米|大豆|小麦|天然气|有色|沪铜|沪铝|钯金|铂金|\bfutures\b|commodit|copper|aluminum|lithium|iron ore|natural gas|rebar|agricultur|corn|soybean|wheat|palladium|platinum/gi,
    coreRe: /期货|\bfutures\b/i,
  },
  {
    key: 'economy',
    label: '经济',
    emoji: '🏦',
    priority: 3,
    re: /经济|GDP|CPI|PPI|通胀|通缩|美联储|联储|降息|加息|利率|非农|就业|失业|关税|贸易|财政|央行|货币政策|PMI|国债|收益率|美元指数|汇率|人民币|社融|M2|衰退|软着陆|刺激|政策|国务院|财政部|发改委|统计局|商务部|\bfed\b|federal reserve|\bfomc\b|consumer price index|producer price index|inflation|deflation|rate cut|rate hike|interest rate|rate decision|\becb\b|european central bank|lagarde|jobs report|jobless|payrolls|unemployment|tariff|trade war|fiscal|central bank|treasury|yield|dollar|recession|stimulus/gi,
    coreRe: /经济|GDP|CPI|PPI|美联储|通胀|降息|加息|关税|\bfed\b|inflation/i,
  },
];

const TOPIC_BY_KEY = Object.fromEntries(TOPIC_DEFS.map((t) => [t.key, t]));

/**
 * 头条候选的优先关键词：用户关注的宏观/市场主线。
 * 选事件时优先从命中这些词的新闻里挑最热的一条。
 */
const PRIORITY_RE =
  /经济|美股|A股|战争|冲突|停火|石油|原油|油价|七巨头|七大巨头|magnificent seven|mag 7|黄仁勋|jensen huang|美联储|联储|\bfed\b|federal reserve|\bfomc\b|鲍威尔|powell|CPI|PPI|consumer price index|producer price index|加息|降息|利率|interest rate|rate decision|通胀|inflation|\becb\b|european central bank|lagarde|非农|就业|jobless|payrolls|关税|财报|earnings|英伟达|nvidia|苹果|apple|微软|microsoft|特斯拉|tesla|亚马逊|amazon|谷歌|google|\bmeta\b|黄金|金价|\bgold\b|bullion|\bsilver\b|期货|\bfutures\b|加密货币|数字货币|比特币|以太坊|稳定币|区块链|\bcrypto\b|\bbitcoin\b|\bethereum\b|blockchain|量子|quantum|GDP|PMI|社融|央行|证监会|\boil\b|\bcrude\b|\bbrent\b|\bwti\b|\bopec\b|hormuz|red sea|\bwars?\b|\bconflicts?\b|ceasefire|\bmilitary\b|missile|airstrike|\bsanctions?\b|wall street|nasdaq|s&p|\bdow\b|stock market|us stocks|a-shares?|china stocks|shanghai composite|shenzhen|white house|trump|tariff|treasury|yield/i;

const DOMESTIC_EM = [
  { name: '东方财富', url: 'https://newsapi.eastmoney.com/kuaixun/v1/getlist_101_ajaxResult_50_1_.html', weight: 4 },
  { name: '东方财富', url: 'https://newsapi.eastmoney.com/kuaixun/v1/getlist_102_ajaxResult_50_1_.html', weight: 3 },
  { name: '东方财富', url: 'https://newsapi.eastmoney.com/kuaixun/v1/getlist_107_ajaxResult_50_1_.html', weight: 3 },
];

const DOMESTIC_SINA =
  'https://zhibo.sina.com.cn/api/zhibo/feed?page=1&page_size=50&zhibo_id=152&tag_id=0&dire=f&dpc=1';

const OVERSEAS_FEEDS = [
  {
    name: 'CNBC',
    url: 'https://www.cnbc.com/id/100003114/device/rss/rss.html',
    weight: 5,
  },
  {
    name: 'CNBC Markets',
    url: 'https://www.cnbc.com/id/10000664/device/rss/rss.html',
    weight: 5,
  },
  {
    name: 'CNBC Economy',
    url: 'https://www.cnbc.com/id/20910258/device/rss/rss.html',
    weight: 5,
  },
  {
    name: 'CNBC World',
    url: 'https://www.cnbc.com/id/100727362/device/rss/rss.html',
    weight: 4,
  },
  {
    name: 'CNBC Oil',
    url: 'https://www.cnbc.com/id/19836768/device/rss/rss.html',
    weight: 4,
  },
  {
    name: 'MarketWatch',
    url: 'https://feeds.content.dowjones.io/public/rss/mw_topstories',
    weight: 4,
  },
  {
    name: 'MarketWatch',
    url: 'https://feeds.content.dowjones.io/public/rss/mw_marketpulse',
    weight: 3,
  },
  {
    name: 'WSJ Markets',
    url: 'https://feeds.a.dj.com/rss/RSSMarketsMain.xml',
    weight: 5,
  },
  {
    name: 'Nasdaq',
    url: 'https://www.nasdaq.com/feed/rssoutbound?category=Markets',
    weight: 3,
  },
  {
    name: 'OilPrice',
    url: 'https://oilprice.com/rss/main',
    weight: 3,
  },
  {
    name: '美联储',
    url: 'https://www.federalreserve.gov/feeds/press_all.xml',
    weight: 5,
  },
  {
    name: '欧洲央行',
    url: 'https://www.ecb.europa.eu/rss/press.html',
    weight: 4,
  },
  {
    name: '美国能源信息署',
    url: 'https://www.eia.gov/rss/todayinenergy.xml',
    weight: 4,
    encoding: 'latin1',
  },
  {
    name: '美国证监会',
    url: 'https://www.sec.gov/news/pressreleases.rss',
    weight: 2,
  },
  {
    name: 'WSJ World',
    url: 'https://feeds.a.dj.com/rss/RSSWorldNews.xml',
    weight: 4,
  },
  {
    name: 'MarketWatch',
    url: 'https://feeds.content.dowjones.io/public/rss/mw_realtimeheadlines',
    weight: 3,
  },
  {
    name: 'CNBC Asia',
    url: 'https://www.cnbc.com/id/19832390/device/rss/rss.html',
    weight: 4,
  },
  {
    name: 'CNBC Tech',
    url: 'https://www.cnbc.com/id/19854910/device/rss/rss.html',
    weight: 3,
  },
  {
    name: 'Cointelegraph',
    url: 'https://cointelegraph.com/rss',
    weight: 4,
  },
  {
    name: 'Decrypt',
    url: 'https://decrypt.co/feed',
    weight: 4,
  },
  {
    name: 'The Quantum Insider',
    url: 'https://thequantuminsider.com/feed/',
    weight: 3,
  },
];

// ---------- 文本工具 ----------

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  middot: '·',
};

function decodeEntities(text) {
  return String(text || '').replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, entity) => {
    if (entity[0] === '#') {
      const code = entity[1].toLowerCase() === 'x'
        ? parseInt(entity.slice(2), 16)
        : parseInt(entity.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : all;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? all;
  });
}

function cleanText(raw) {
  return decodeEntities(
    String(raw || '')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeKey(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]/gu, '')
    .slice(0, 80);
}

function hasCjk(text) {
  return /[一-鿿]/.test(String(text || ''));
}

/** 从快讯正文中提取短标题：优先「【标题】正文」里的标题 */
function headline(raw) {
  const text = cleanText(raw);
  const bracket = text.match(/^【([^】]{4,80})】/);
  if (bracket) return bracket[1];
  const sentence = text.split(/[。！？!?]/)[0];
  return (sentence || text).slice(0, 90).trim();
}

function bjShort(ms) {
  if (!Number.isFinite(ms)) return '';
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(new Date(ms));
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return `${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

/** 解析国内 "2026-12-11 19:35:00"（北京时间） */
function parseCnTime(value) {
  const text = String(value || '').trim();
  if (!text) return NaN;
  const direct = Date.parse(text.replace(' ', 'T') + (text.includes('+') ? '' : '+08:00'));
  return Number.isNaN(direct) ? Date.parse(text) : direct;
}

function parseAnyTime(value) {
  const text = String(value || '').trim();
  if (!text) return NaN;
  const direct = Date.parse(text);
  if (!Number.isNaN(direct)) return direct;
  return parseCnTime(text);
}

// ---------- RSS / 快讯解析 ----------

function rssTag(block, tag) {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const m = block.match(re);
  return m ? cleanText(m[1]) : '';
}

function parseRss(xml) {
  const blocks = xml.match(/<(?:item|entry)[\s>][\s\S]*?<\/(?:item|entry)>/gi) || [];
  const out = [];
  for (const block of blocks) {
    const title = rssTag(block, 'title');
    if (!title) continue;
    const link =
      rssTag(block, 'link') ||
      (block.match(/<link[^>]+href="([^"]+)"/i) || [])[1] ||
      rssTag(block, 'guid');
    const date = rssTag(block, 'pubDate') || rssTag(block, 'published') || rssTag(block, 'updated');
    const summary = rssTag(block, 'description') || rssTag(block, 'summary') || '';
    out.push({ title, link, date, summary });
  }
  return out;
}

function parseEastMoney(text) {
  const json = JSON.parse(
    String(text || '').replace(/^\s*var\s+ajaxResult\s*=\s*/, '').replace(/;?\s*$/, '')
  );
  return (json.LivesList || []).map((item) => ({
    title: headline(item.title),
    link: item.url_w || '',
    date: item.showtime,
    summary: cleanText(item.digest || item.title).slice(0, 400),
  }));
}

function parseSina(json) {
  return (json?.result?.data?.feed?.list || []).map((item) => ({
    title: headline(item.rich_text),
    link: item.docurl || '',
    date: item.create_time,
    summary: cleanText(item.rich_text).slice(0, 400),
  }));
}

// ---------- 分类与打分 ----------

function classify(title) {
  const hits = [];
  for (const def of TOPIC_DEFS) {
    const matched = String(title).match(def.re);
    if (matched && matched.length) {
      hits.push({ key: def.key, count: matched.length, priority: def.priority });
    }
  }
  hits.sort((a, b) => b.count - a.count || b.priority - a.priority);
  return hits;
}

const MOVE_RE =
  /暴涨|暴跌|飙升|跳水|大涨|大跌|新高|新低|创纪录|涨停|跌停|\bsurge|\bsoar|\bplunge|\bslump|record high|record low|\bcrash|\brally|\bjump|\btumble|\bspike|selloff|sell-off/gi;

// 例行复盘/盘前提示/研报观点不作为「热点事件」候选
const ROUTINE_RE =
  /涨停复盘|收盘复盘|盘前必读|早盘必读|午间收评|收盘播报|龙虎榜|资金流向|大宗交易|新股申购|停复牌|公告速递|研报精选|券商晨会|后市展望|年度展望|策略展望|机构预测|金价怎么走|投资建议|党组|学习贯彻|党建|巡视|人事任免|招聘|考试|天气|体育|娱乐|明星|电影|电视剧|拟以[^。]{0,24}回购|回购公司股份|股东拟(?:减持|增持)/i;

const COMPANY_RE =
  /股价(?:暴跌|大涨|下跌|上涨)|stock (?:tumbles|surges|falls|rises|jumps)|shares (?:fall|rise|drop|jump|tumble)|裁员|回购计划|收购/i;

const MACRO_RE =
  /美联储|CPI|PPI|GDP|非农|通胀|降息|加息|关税|战争|停火|冲突|欧佩克|OPEC|原油|油价|黄金|金价|A股|沪指|纳指|标普|道指|央行|证监会|国务院|财政|PMI|社融|楼市|房地产|交易所|英伟达|苹果|微软|特斯拉|亚马逊|谷歌|Meta/i;

function scoreItem(item, now) {
  const ageHours = Math.max(0, (now - item.ts) / 3600000);
  const recency = Math.min(14, Math.max(0, 14 - ageHours * 0.55));
  const matchCount = Math.min(6, item.topics.reduce((sum, t) => sum + t.count, 0));
  const move = item.title.match(MOVE_RE)?.length ? 5 : 0;
  const multiSource = (item.alsoIn?.length || 0) * 2;
  const agePenalty = ageHours > 36 ? -10 : 0;
  const macroBonus = MACRO_RE.test(item.title) ? 2 : 0;
  // 单家公司股价异动（非宏观/巨头）降低权重，避免挤掉真正的宏观热点
  const companyPenalty = COMPANY_RE.test(item.title) && !MACRO_RE.test(item.title) ? -4 : 0;
  return (
    Math.round(
      (recency +
        (item.weight || 2) * 1.6 +
        matchCount * 2.2 +
        move +
        multiSource +
        macroBonus +
        companyPenalty +
        agePenalty) *
        10
    ) / 10
  );
}

function makeItem(raw, { region, source, weight, now }) {
  const title = cleanText(raw.title).replace(/\s+-\s+[^-]{2,20}$/, '').trim();
  if (!title || title.length < 6) return null;
  if (ROUTINE_RE.test(title)) return null;

  const topics = classify(title);
  if (!topics.length) return null;

  const ts = parseAnyTime(raw.date);
  const timeMs = Number.isFinite(ts) ? ts : now;
  if (now - timeMs > 72 * 3600000) return null;

  return {
    key: normalizeKey(title),
    title,
    titleZh: '',
    source,
    region, // cn | us
    weight,
    url: raw.link || '',
    summary: cleanText(raw.summary).slice(0, 400),
    ts: timeMs,
    time: bjShort(timeMs),
    topics: topics.map((t) => ({
      key: t.key,
      label: TOPIC_BY_KEY[t.key].label,
      emoji: TOPIC_BY_KEY[t.key].emoji,
      count: t.count,
    })),
    primary: topics[0].key,
    alsoIn: [],
    score: 0,
  };
}

function collect(rawItems, meta, now, seen) {
  const out = [];
  for (const raw of rawItems) {
    const item = makeItem(raw, { ...meta, now });
    if (!item) continue;
    const existing = seen.get(item.key);
    if (existing) {
      if (existing.source !== item.source && !existing.alsoIn.includes(item.source)) {
        existing.alsoIn.push(item.source);
        existing.score = scoreItem(existing, now);
      }
      continue;
    }
    item.score = scoreItem(item, now);
    seen.set(item.key, item);
    out.push(item);
  }
  return out;
}

function byScore(a, b) {
  return b.score - a.score || b.ts - a.ts;
}

function buildTopicBoard(items) {
  return TOPIC_DEFS.map((def) => {
    // 先保证板块核心词命中（如黄金板块优先黄金而非白银），再按热度排序
    const own = items
      .filter((i) => i.primary === def.key)
      .sort((a, b) => {
        const aCore = def.coreRe?.test(a.title) ? 1 : 0;
        const bCore = def.coreRe?.test(b.title) ? 1 : 0;
        return bCore - aCore || byScore(a, b);
      });
    if (!own.length) {
      return { key: def.key, label: def.label, emoji: def.emoji, items: [], hasBoth: false };
    }
    const picks = [own[0]];
    const otherRegion = own.find((i) => i.region !== own[0].region);
    if (otherRegion) picks.push(otherRegion);
    return {
      key: def.key,
      label: def.label,
      emoji: def.emoji,
      items: picks,
      hasBoth: picks.length > 1 && new Set(picks.map((i) => i.region)).size > 1,
    };
  });
}

// ---------- 主入口 ----------

export async function collectHotNews({ now = Date.now() } = {}) {
  const errors = [];
  const seen = new Map();
  const domestic = [];
  const overseas = [];

  const domesticTasks = [
    ...DOMESTIC_EM.map((src) =>
      fetchText(src.url)
        .then((text) => ({ src, items: parseEastMoney(text) }))
        .catch((err) => {
          errors.push({ section: 'cn', source: src.name, message: err.message });
          return null;
        })
    ),
    fetchJson(DOMESTIC_SINA)
      .then((json) => ({ src: { name: '新浪财经', weight: 3 }, items: parseSina(json) }))
      .catch((err) => {
        errors.push({ section: 'cn', source: '新浪财经', message: err.message });
        return null;
      }),
  ];

  const overseasTasks = OVERSEAS_FEEDS.map((src) =>
    fetchText(src.url, { encoding: src.encoding || 'utf-8' })
      .then((xml) => ({ src, items: parseRss(xml) }))
      .catch((err) => {
        errors.push({ section: 'us', source: src.name, message: err.message });
        return null;
      })
  );

  const [cnResults, usResults] = await Promise.all([
    Promise.all(domesticTasks),
    Promise.all(overseasTasks),
  ]);

  for (const result of cnResults) {
    if (!result) continue;
    domestic.push(
      ...collect(
        result.items,
        { region: 'cn', source: result.src.name, weight: result.src.weight || 3 },
        now,
        seen
      )
    );
  }

  for (const result of usResults) {
    if (!result) continue;
    overseas.push(
      ...collect(
        result.items,
        { region: 'us', source: result.src.name, weight: result.src.weight || 3 },
        now,
        seen
      )
    );
  }

  domestic.sort((a, b) => b.ts - a.ts);
  overseas.sort((a, b) => b.ts - a.ts);

  const all = [...seen.values()]
    .filter((i) => now - i.ts <= 48 * 3600000)
    .sort(byScore);

  const ranked = all.slice(0, 40);
  const topics = buildTopicBoard(all);

  const crossTopics = topics.filter((t) => t.hasBoth).map((t) => t.label);

  return {
    generatedAt: new Date(now).toISOString(),
    stats: {
      total: all.length,
      domestic: all.filter((i) => i.region === 'cn').length,
      overseas: all.filter((i) => i.region === 'us').length,
      sources: new Set(all.map((i) => i.source)).size,
      crossTopics,
    },
    topics,
    ranked,
    domestic: domestic.filter((i) => seen.get(i.key) === i).slice(0, 20),
    overseas: overseas.filter((i) => seen.get(i.key) === i).slice(0, 20),
    errors,
  };
}

export { TOPIC_DEFS, TOPIC_BY_KEY, PRIORITY_RE };
