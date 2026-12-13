/**
 * 热点去重：同一事件靠 key 精确匹配，相似主题靠标题相似度 + 共同主体判断。
 *
 * - 同一事件：HOT_DEDUPE_HOURS 内不再发布（默认 24 小时）
 * - 相同/相似热点：HOT_SIMILAR_DEDUPE_HOURS 内不再发布（默认 8 小时）
 *
 * 相似判断会先把常见主体/主题统一成规范词（英伟达/Nvidia、比特币/bitcoin、
 * 量子/quantum 等），再比较中文二字词与英文单词的重合度，避免同一件事被
 * 不同来源、不同措辞反复当成「新热点」发布。
 */

export function dedupeHours() {
  const value = Number(process.env.HOT_DEDUPE_HOURS || 24);
  return Number.isFinite(value) && value > 0 ? value : 24;
}

export function similarDedupeHours() {
  const value = Number(process.env.HOT_SIMILAR_DEDUPE_HOURS || 8);
  return Number.isFinite(value) && value > 0 ? value : 8;
}

// 规范词表：同一主体/主题的不同写法统一成同一个 token，便于跨来源匹配
const ALIASES = [
  [/抗量子|后量子|量子|post[-\s]?quantum\b|\bquantum\b/gi, ' quantum '],
  [/加密货币|数字货币|虚拟货币|区块链|加密|\bcrypto(?:currency)?\b|\bblockchain\b/gi, ' crypto '],
  [/比特币|\bbitcoin\b|\bbtc\b/gi, ' bitcoin '],
  [/以太坊|\bethereum\b|\beth\b/gi, ' ethereum '],
  [/英伟达|黄仁勋|jensen\s*huang|\bnvidia\b/gi, ' nvidia '],
  [/美联储|联储|\bfed(?:eral reserve)?\b/gi, ' fed '],
  [/原油|石油|\bcrude\b|\boil\b|\bopec\b|欧佩克/gi, ' oil '],
  [/黄金|金价|\bgold\b/gi, ' gold '],
  [/特斯拉|\btesla\b/gi, ' tesla '],
  [/苹果|\bapple\b/gi, ' apple '],
  [/微软|\bmicrosoft\b/gi, ' microsoft '],
  [/谷歌|\bgoogle\b|\balphabet\b/gi, ' google '],
  [/亚马逊|\bamazon\b/gi, ' amazon '],
  [/博通|\bbroadcom\b/gi, ' broadcom '],
  [/a股|沪指|上证|深证|创业板|中国股市/gi, ' ashare '],
  [/美股|纳指|标普|道指|\bnasdaq\b|\bs&p\b|\bdow\b/gi, ' usstock '],
  [/财报|业绩|\bearnings\b/gi, ' earnings '],
  [/通胀|\binflation\b/gi, ' inflation '],
  [/关税|\btariffs?\b/gi, ' tariff '],
  [/战争|冲突|\bwar\b|\bconflict\b/gi, ' war '],
  [/降息|\brate cut/gi, ' ratecut '],
  [/加息|\brate hike/gi, ' ratehike '],
];

// 命中两个及以上规范主体（如「量子 + 加密」「英伟达 + 比特币」）即视为同一主题
const ENTITY_TOKENS = new Set([
  'quantum',
  'crypto',
  'bitcoin',
  'ethereum',
  'nvidia',
  'fed',
  'oil',
  'gold',
  'tesla',
  'apple',
  'microsoft',
  'google',
  'amazon',
  'broadcom',
  'ashare',
  'usstock',
  'earnings',
  'inflation',
  'tariff',
  'war',
]);

// 同一主题家族只算一个共同主体：比特币/以太坊都归入 crypto，
// 避免两篇不同角度的比特币新闻被当成「两个共同主体」而误杀
const ENTITY_FAMILY = {
  bitcoin: 'crypto',
  ethereum: 'crypto',
  crypto: 'crypto',
};

function entityFamily(token) {
  return ENTITY_FAMILY[token] || token;
}

const EN_STOP = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'after', 'amid', 'over',
  'into', 'its', 'has', 'have', 'will', 'are', 'was', 'were', 'but', 'not',
  'you', 'your', 'about', 'than', 'more', 'now', 'new', 'says', 'said',
]);

function normalizeTitle(text) {
  let value = String(text || '').toLowerCase();
  for (const [re, token] of ALIASES) value = value.replace(re, token);
  return value;
}

function topicTokens(text) {
  const tokens = new Set();
  const normalized = normalizeTitle(text);

  for (const word of normalized.match(/[a-z][a-z0-9]{2,}/g) || []) {
    if (!EN_STOP.has(word)) tokens.add(word);
  }

  // 中文按二字词切分（规范词替换后留下的中文部分）
  const cjk = normalized.replace(/[^一-鿿]/g, '');
  for (let i = 0; i < cjk.length - 1; i++) tokens.add(cjk.slice(i, i + 2));

  return tokens;
}

/**
 * 判断两条标题是否在说同一件/高度相似的热点。
 */
export function similarTopic(a, b, threshold = 0.45) {
  const ta = topicTokens(a);
  const tb = topicTokens(b);
  if (!ta.size || !tb.size) return false;

  const [small, large] = ta.size <= tb.size ? [ta, tb] : [tb, ta];
  let inter = 0;
  for (const token of small) {
    if (large.has(token)) inter++;
  }
  if (!inter) return false;

  // 两个以上共同主体家族：量子+加密、英伟达+财报等，直接判为相似主题
  const familiesA = new Set([...ta].filter((t) => ENTITY_TOKENS.has(t)).map(entityFamily));
  const familiesB = new Set([...tb].filter((t) => ENTITY_TOKENS.has(t)).map(entityFamily));
  let sharedFamilies = 0;
  for (const family of familiesA) if (familiesB.has(family)) sharedFamilies++;
  if (sharedFamilies >= 2) return true;

  const union = ta.size + tb.size - inter;
  if (inter / union >= threshold) return true;

  // 短标题被长标题完整覆盖（如「抗量子加密」对「抗量子加密对加密货币的影响」）
  return inter >= 3 && inter / small.size >= 0.6;
}

export function entryTimestamp(entry) {
  return Date.parse(
    entry?.publishedAt || entry?.draftedAt || entry?.selectedAt || entry?.createdAt
  );
}

/**
 * 在发布历史里查找窗口期内的重复热点。
 *
 * @param {object} options
 * @param {string} options.key            当前事件 key（精确匹配用）
 * @param {string[]} options.titles       当前事件的标题（可传原文/中文标题）
 * @param {object[]} options.history      发布/草稿/生成历史
 * @param {number} options.sameKeyHours   同一 key 的去重窗口
 * @param {number} options.similarHours   相同/相似热点的去重窗口
 * @param {string} options.platform       只比较指定平台；留空表示不区分平台
 * @param {string} options.excludeDir     排除当前输出目录，避免把本次发布当成历史
 * @returns {{ entry: object, reason: 'same' | 'similar', hours: number } | null}
 */
export function findRecentDuplicate({
  key = '',
  titles = [],
  history = [],
  sameKeyHours = dedupeHours(),
  similarHours = similarDedupeHours(),
  platform = '',
  excludeDir = '',
} = {}) {
  const now = Date.now();
  const list = Array.isArray(history) ? history : [];

  for (const entry of list) {
    if (!entry) continue;
    if (platform && (entry.platform || 'baijiahao') !== platform) continue;

    const when = entryTimestamp(entry);
    if (!Number.isFinite(when)) continue;
    const ageHours = (now - when) / 3600000;
    const sameDir = Boolean(excludeDir) && entry.dir === excludeDir;

    if (key && entry.key === key && ageHours < sameKeyHours) {
      if (sameDir) continue;
      return { entry, reason: 'same', hours: sameKeyHours };
    }

    // 同一份内容的重复记录不算新热点
    if (sameDir) continue;
    if (ageHours >= similarHours) continue;

    const previousTitles = [entry.eventTitle, entry.sourceTitle].filter(Boolean);
    if (!previousTitles.length || !titles.length) continue;
    if (titles.some((title) => previousTitles.some((prev) => similarTopic(title, prev)))) {
      return { entry, reason: 'similar', hours: similarHours };
    }
  }

  return null;
}
