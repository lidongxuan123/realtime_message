import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { config } from '../src/config.js';
import { collectHotNews, PRIORITY_RE } from '../src/collectors/hotnews.js';
import { collectUS } from '../src/collectors/us.js';
import { collectAShare } from '../src/collectors/ashare.js';
import { collectFutures } from '../src/collectors/futures.js';
import { fetchArticleBody } from '../src/collectors/article-body.js';
import { analyzeImpact } from '../src/analysis/impact.js';
import { aiArticleToMarkdown, aiWriterEnabled, generateAiArticle } from '../src/analysis/ai-writer.js';
import { similarText } from '../src/analysis/event-brief.js';
import { findRecentDuplicate, similarDedupeHours } from '../src/lib/hot-dedupe.js';
import { reviewContent } from '../src/analysis/agent-review.js';
import { translateTitles } from '../src/lib/translate.js';
import { hotImageSections, renderHotArticle, renderHotTitle } from '../src/render/hot-article.js';
import { renderHotCover } from '../src/render/hot-cover.js';
import {
  ARTICLE_TEMPLATES,
  COVER_TEMPLATES,
  FORMAT_TEMPLATES,
  findArticleTemplate,
  findCoverTemplate,
  findFormat,
  pickFormat,
  pickLead,
  pickTemplate,
} from '../src/render/hot-templates.js';
import { displayDate, nowBJ } from '../src/lib/time.js';

const PUBLISHED_FILE = path.join(config.outputDir, 'hot-published.json');
const DRAFTED_FILE = path.join(config.outputDir, 'hot-drafted.json');
const GENERATED_FILE = path.join(config.outputDir, 'hot-generated.json');
const LATEST_FILE = path.join(config.outputDir, 'latest-hot.json');
const TEMPLATE_STATE_FILE = path.join(config.outputDir, 'hot-templates.json');

function hasCjk(text) {
  return /[一-鿿]/.test(String(text || ''));
}

async function loadHistory(file) {
  try {
    const list = JSON.parse(await fs.readFile(file, 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

async function saveGeneratedHistory(entry) {
  const list = await loadHistory(GENERATED_FILE);
  const cutoff = Date.now() - Math.max(7 * 24, generatedDedupeHours()) * 3600000;
  const kept = list
    .filter((item) => {
      const when = Date.parse(item?.selectedAt || item?.createdAt);
      return Number.isFinite(when) && when >= cutoff;
    })
    .slice(-300);
  kept.push(entry);
  await fs.mkdir(config.outputDir, { recursive: true });
  await fs.writeFile(GENERATED_FILE, JSON.stringify(kept, null, 2), 'utf8');
}

function dedupeHours() {
  const value = Number(process.env.HOT_DEDUPE_HOURS || 24);
  return Number.isFinite(value) && value > 0 ? value : 24;
}

// 只生成、不发布时也要轮换事件，否则每次都会选到同一条最热新闻
function generatedDedupeHours() {
  const value = Number(process.env.HOT_GENERATED_DEDUPE_HOURS || 6);
  return Number.isFinite(value) && value > 0 ? value : 6;
}

function isEventUsed(event, publishedHistory, generatedHistory) {
  const usedIn = (history, sameKeyHours, similarHours) =>
    Boolean(
      findRecentDuplicate({
        key: event.key,
        titles: [event.title, event.titleZh],
        history,
        sameKeyHours,
        similarHours,
      })
    );
  // 已发布/草稿按 8 小时相似窗口；只是预览生成时沿用原来的 6 小时轮换窗口
  return (
    usedIn(publishedHistory, dedupeHours(), similarDedupeHours()) ||
    usedIn(generatedHistory, generatedDedupeHours(), generatedDedupeHours())
  );
}

const KEYWORD_ALIASES = {
  黄仁勋: ['黄仁勋', 'Jensen Huang', 'Nvidia', '英伟达'],
  英伟达: ['英伟达', 'Nvidia', 'Jensen Huang', '黄仁勋'],
  加密货币: ['加密货币', '数字货币', '比特币', 'bitcoin', 'crypto', 'blockchain'],
  量子加密: ['量子加密', '量子', 'quantum', '加密', 'crypto'],
  量子加密和加密货币: [
    '量子加密',
    '量子',
    'quantum',
    '加密货币',
    '加密',
    'crypto',
    'cryptocurrency',
    'bitcoin',
    'blockchain',
    '数字货币',
  ],
  抗量子和加密货币: [
    '抗量子',
    '后量子',
    'post-quantum',
    '量子',
    'quantum',
    '加密货币',
    '加密',
    'crypto',
    'bitcoin',
    'blockchain',
    '数字货币',
  ],
  抗量子加密对加密货币的影响: [
    '抗量子加密',
    '抗量子',
    '后量子',
    'post-quantum',
    '量子',
    'quantum',
    '加密货币',
    '加密',
    'crypto',
    'bitcoin',
    'blockchain',
    '数字货币',
  ],
};

// 精确命中优先：找「黄仁勋」时，先选标题真的提到黄仁勋/Jensen Huang 的新闻，
// 没有才退而求其次选英伟达相关新闻。
const EXACT_ALIASES = {
  黄仁勋: ['黄仁勋', 'Jensen Huang'],
  英伟达: ['英伟达', 'Nvidia'],
  加密货币: ['加密货币', '比特币', 'bitcoin', 'crypto', 'blockchain'],
  量子加密: ['量子加密', '量子', 'quantum'],
  量子加密和加密货币: ['量子', 'quantum', '加密货币', 'crypto', 'bitcoin', 'blockchain', '数字货币'],
  抗量子和加密货币: [
    '抗量子',
    '后量子',
    'post-quantum',
    '量子',
    'quantum',
    '加密货币',
    'crypto',
    'bitcoin',
    'blockchain',
    '数字货币',
  ],
  抗量子加密对加密货币的影响: [
    '抗量子加密',
    '抗量子',
    '后量子',
    'post-quantum',
    '量子',
    'quantum',
    '加密货币',
    'crypto',
    'bitcoin',
    'blockchain',
    '数字货币',
  ],
};

function splitTerms(keyword) {
  const parts = String(keyword || '')
    .split(/和|对|的影响|影响|、|，|,|\s+/)
    .map((term) => term.trim())
    .filter((term) => term.length >= 2);
  return parts.length ? parts : [keyword];
}

function focusKeyword() {
  const inline = process.argv.find((arg) => arg.startsWith('--keyword='));
  if (inline) return inline.slice('--keyword='.length).trim();
  const index = process.argv.indexOf('--keyword');
  if (index >= 0) return String(process.argv[index + 1] || '').trim();
  return String(process.env.HOT_FOCUS_KEYWORD || '').trim();
}

function buildRegex(terms, keyword) {
  const list = terms[keyword] || splitTerms(keyword);
  const escaped = list.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return new RegExp(escaped.join('|'), 'i');
}

function keywordRegex(keyword) {
  return buildRegex(KEYWORD_ALIASES, keyword);
}

function exactRegex(keyword) {
  return buildRegex(EXACT_ALIASES, keyword);
}

async function selectEvent(
  news,
  history,
  keyword = '',
  generatedHistory = [],
  excluded = new Set(),
  forcedKey = ''
) {
  // 指定事件：用于「重新生成当前热点」，跳过去重和轮换
  if (forcedKey) {
    const forced = (news.ranked || []).find((item) => item.key === forcedKey);
    if (forced) {
      return { event: forced, repeat: false, priorityFallback: false, focusKeyword: '' };
    }
    console.warn(`[hot-build] 没有找到事件 ${forcedKey}，改回正常选择`);
  }

  let candidates = (news.ranked || []).filter((item) => Date.now() - item.ts <= 24 * 3600000);
  if (!candidates.length) {
    throw new Error('没有抓取到可用的热点事件（检查网络或数据源）');
  }

  // 排除重试前刚失败的事件；如果排除后没有候选，就退回原列表，避免无热点可选
  const withoutExcluded = (list) => {
    if (!excluded.size) return list;
    const remaining = list.filter((item) => !excluded.has(item.key));
    return remaining.length ? remaining : list;
  };
  candidates = withoutExcluded(candidates);

  const used = (item) => isEventUsed(item, history, generatedHistory);

  // 指定关注词时，只在该关键词命中的新闻里选最热的一条
  if (keyword) {
    const focus = keywordRegex(keyword);
    const exact = exactRegex(keyword);
    const exactMatches = withoutExcluded(candidates.filter((item) => exact.test(item.title)));
    const focused = exactMatches.length
      ? exactMatches
      : withoutExcluded(candidates.filter((item) => focus.test(item.title)));
    if (!focused.length) {
      throw new Error(`没有找到与「${keyword}」相关的热点事件（检查数据源或换个关键词）`);
    }
    const fresh = focused.find((item) => !used(item));
    return {
      event: fresh || focused[0],
      repeat: !fresh,
      priorityFallback: false,
      focusKeyword: keyword,
    };
  }

  // 只从命中优先关键词（经济/美股/A股/战争/石油/七巨头/黄仁勋/美联储/CPI/PPI/加息等）的新闻里选
  const priority = withoutExcluded(candidates.filter((item) => PRIORITY_RE.test(item.title)));
  const pool = priority.length ? priority : candidates;
  const fresh = pool.find((item) => !used(item));
  return {
    event: fresh || pool[0],
    repeat: !fresh,
    priorityFallback: !priority.length,
    focusKeyword: '',
  };
}

function collectTexts(event) {
  return [event.title, event.summary].filter((t) => t && !hasCjk(t));
}

function applyTranslations(event, translate) {
  if (!hasCjk(event.title)) event.titleZh = translate(event.title);
  if (event.summary && !hasCjk(event.summary)) event.summaryZh = translate(event.summary);
}

function ensureChineseTitle(event) {
  const shown = event.titleZh || event.title;
  if (hasCjk(shown)) return;
  const label = event.topics?.[0]?.label || '全球市场';
  event.titleZh = `【${label}】${event.title}`;
}

// ---------- 原文正文：只取与事件相关的关键摘录 ----------

const EN_STOP = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'after', 'amid', 'over', 'into',
  'says', 'said', 'will', 'has', 'have', 'its', 'their', 'about', 'while', 'before',
  'under', 'more', 'than', 'been', 'were', 'was', 'are', 'but', 'not', 'you', 'your',
]);

function eventTokens(event, articleText) {
  if (hasCjk(articleText)) {
    const title = String(event.titleZh || event.title || '');
    const tokens = [];
    for (let i = 0; i < title.length - 1; i++) {
      const gram = title.slice(i, i + 2);
      if (/[一-鿿]{2}/.test(gram) && !/的|了|在|和|与|是|有|将|从|对|为|及|或/.test(gram)) {
        tokens.push(gram);
      }
    }
    return [...new Set(tokens)];
  }
  const reference = `${event.title || ''} ${event.summary || ''}`.toLowerCase();
  return [
    ...new Set(
      reference.split(/[^a-z0-9]+/).filter((word) => word.length >= 4 && !EN_STOP.has(word))
    ),
  ];
}

// 防止链接跳到首页/付费墙/无关页面，正文至少命中一个事件关键词才使用
function articleRelevant(text, event) {
  const tokens = eventTokens(event, text);
  if (!tokens.length) return true;
  const haystack = String(text || '').toLowerCase();
  return tokens.some((token) => haystack.includes(token.toLowerCase()));
}

function selectArticleExcerpt(article, event) {
  const eventText = `${event.title || ''} ${event.summary || ''}`;
  const marker =
    /because|after|amid|following|due to|previously|earlier|last (week|month|year)|since|analysts|according to|由于|因为|此前|上周|去年|分析师|数据显示/i;
  const paragraphs = (article.paragraphs || [])
    .filter((p) => p.length >= 40 && p.length <= 600)
    .filter((p) => !similarText(eventText, p));

  const scored = paragraphs
    .map((text, index) => ({
      text,
      index,
      score: (marker.test(text) ? 3 : 0) + (/\d/.test(text) ? 1 : 0) - Math.min(index, 6) * 0.2,
    }))
    .sort((a, b) => b.score - a.score || a.index - b.index);

  let excerpt = '';
  for (const { text } of scored) {
    if ((excerpt + ' ' + text).length > 420) continue;
    excerpt = excerpt ? `${excerpt} ${text}` : text;
    if (excerpt.length >= 160) break;
  }
  return excerpt || (paragraphs[0] || '').slice(0, 420);
}

async function prepareArticleText(article, event) {
  if (!article?.ok || !article.text) return { text: '', mode: 'none' };
  if (!articleRelevant(article.text, event)) return { text: '', mode: 'irrelevant' };
  if (hasCjk(article.text)) return { text: article.text, mode: 'zh' };

  if (process.env.HOT_ARTICLE_TRANSLATE === 'false') {
    return { text: '', mode: 'english-skipped' };
  }
  const excerpt = selectArticleExcerpt(article, event);
  if (!excerpt) return { text: '', mode: 'empty' };
  const translate = await translateTitles([excerpt]);
  const translated = translate(excerpt);
  if (!hasCjk(translated) || translated === excerpt) {
    return { text: '', mode: 'translate-failed' };
  }
  return { text: translated, mode: 'translated' };
}

function cliValue(prefix) {
  const inline = process.argv.find((arg) => arg.startsWith(prefix));
  return inline ? inline.slice(prefix.length).trim() : '';
}

// 原文正文抓不到时是否换一条热点（默认关闭，保持原有回退逻辑）
function requireArticleBody() {
  const value = String(process.env.HOT_REQUIRE_ARTICLE || '').toLowerCase();
  return value === 'true' || value === '1' || value === 'yes';
}

// 找不到可抓正文的事件时，最多换几条热点再放弃
function articleAttempts() {
  const value = Number(process.env.HOT_ARTICLE_ATTEMPTS || 3);
  return Number.isFinite(value) && value >= 1 ? Math.min(Math.floor(value), 10) : 3;
}

function fetchEventArticle(event) {
  if (process.env.HOT_ARTICLE_FETCH === 'false') {
    return Promise.resolve({
      ok: false,
      disabled: true,
      url: event.url || '',
      error: 'HOT_ARTICLE_FETCH=false',
    });
  }
  return fetchArticleBody(event.url, { timeout: 10000, maxChars: 8000 });
}

// 失败重试时排除刚用过的事件，强制换一条新热点
function excludedEventKeys() {
  const argv = process.argv.slice(2);
  const keys = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--exclude-key=')) {
      keys.push(arg.slice('--exclude-key='.length));
    } else if (arg === '--exclude-key' && argv[i + 1]) {
      keys.push(argv[++i]);
    }
  }
  const envKeys = String(process.env.HOT_EXCLUDE_KEYS || '').split(',');
  return new Set([...keys, ...envKeys].map((key) => key.trim()).filter(Boolean));
}

async function pickTemplates() {
  let state = {};
  try {
    state = JSON.parse(await fs.readFile(TEMPLATE_STATE_FILE, 'utf8'));
  } catch {
    /* 首次运行没有状态文件 */
  }

  const forcedArticleId = cliValue('--article-template=') || process.env.HOT_ARTICLE_TEMPLATE || '';
  const forcedCoverId = cliValue('--cover-template=') || process.env.HOT_COVER_TEMPLATE || '';
  const forcedFormatId = cliValue('--format=') || process.env.HOT_FORMAT || '';

  const article =
    (forcedArticleId && findArticleTemplate(forcedArticleId)) ||
    pickTemplate(ARTICLE_TEMPLATES, state.article || '');
  const cover =
    (forcedCoverId && findCoverTemplate(forcedCoverId)) ||
    pickTemplate(COVER_TEMPLATES, state.cover || '');
  const format = (forcedFormatId && findFormat(forcedFormatId)) || pickFormat(state.format || '');
  const lead = pickLead(article.id, state.lead || '');

  await fs
    .writeFile(
      TEMPLATE_STATE_FILE,
      JSON.stringify(
        {
          article: article.id,
          cover: cover.id,
          format: format.id,
          lead,
          updatedAt: new Date().toISOString(),
        },
        null,
        2
      ),
      'utf8'
    )
    .catch(() => {});

  return { article, cover, format, lead };
}

async function cleanupOldDirs(keep, currentDir) {
  if (!Number.isFinite(keep) || keep <= 0) return [];
  const entries = await fs.readdir(config.outputDir, { withFileTypes: true }).catch(() => []);
  const dirs = entries
    .filter((entry) => entry.isDirectory() && /^hot-\d{4}-\d{2}-\d{2}-/.test(entry.name))
    .map((entry) => path.join(config.outputDir, entry.name))
    .sort()
    .reverse();

  const removed = [];
  for (const dir of dirs.slice(keep)) {
    if (path.resolve(dir) === path.resolve(currentDir)) continue;
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    removed.push(path.basename(dir));
  }
  return removed;
}

async function sliceImages(article, dir, sections) {
  const imagesDir = path.join(dir, 'images');
  await fs.mkdir(imagesDir, { recursive: true });

  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #eef1ff; }
  .article {
    max-width: none !important;
    margin: 0 !important;
    padding: 0 !important;
    border: 0 !important;
    border-radius: 0 !important;
    box-shadow: none !important;
  }
  #hot-hero, #hot-what, #hot-impact, #hot-watch,
  #hot-impact-overall, #hot-reasons, #hot-footer {
    padding: 0 12px;
  }
</style></head><body>${article}</body></html>`;

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 720, height: 1200 },
      deviceScaleFactor: 2,
    });
    await page.setContent(html, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);

    const files = [];
    for (const [name, selector] of sections) {
      const file = path.join(imagesDir, `${name}.png`);
      await page.locator(selector).screenshot({ path: file });
      files.push(file);
    }
    return files;
  } finally {
    await browser.close().catch(() => {});
  }
}

async function main() {
  const t = nowBJ();
  const stampForDir = `${t.hour}${t.minute}${t.second}`;
  const dir = path.join(config.outputDir, `hot-${t.dateKey}-${stampForDir}`);

  const data = {
    dateKey: t.dateKey,
    displayDate: displayDate(t.dateKey),
    generatedAt: t.iso.replace('T', ' '),
    stamp: t.stamp,
    errors: [],
  };

  const [newsResult, usResult, aResult, futuresResult, published, drafted, generated] =
    await Promise.all([
    collectHotNews().catch((err) => {
      data.errors.push({ section: 'news', message: err.message });
      return { ranked: [], topics: [], domestic: [], overseas: [], stats: {}, errors: [] };
    }),
    collectUS().catch((err) => {
      data.errors.push({ section: 'us', message: err.message });
      return null;
    }),
    collectAShare().catch((err) => {
      data.errors.push({ section: 'a', message: err.message });
      return null;
    }),
    collectFutures().catch((err) => {
      data.errors.push({ section: 'futures', message: err.message });
      return null;
    }),
    loadHistory(PUBLISHED_FILE),
    loadHistory(DRAFTED_FILE),
    loadHistory(GENERATED_FILE),
  ]);

  data.errors.push(...(newsResult.errors || []));

  const history = [...published, ...drafted];
  const focus = focusKeyword();
  const excluded = excludedEventKeys();

  // --latest-event：重新生成当前（上一次）热点；也可以 --event-key=<key> 指定
  let forcedKey = cliValue('--event-key=');
  if (!forcedKey && process.argv.includes('--latest-event')) {
    try {
      const latest = JSON.parse(await fs.readFile(LATEST_FILE, 'utf8'));
      forcedKey = String(latest?.eventKey || '').trim();
    } catch {
      /* 没有历史时按正常流程选择 */
    }
  }
  if (forcedKey) console.log(`[hot-build] 指定事件：${forcedKey}`);
  const requireArticle = requireArticleBody();
  const tries = requireArticle ? articleAttempts() : 1;

  // 选中事件后抓原文正文；开启 HOT_REQUIRE_ARTICLE 时，抓不到就换下一条热点
  let selection;
  let articleFetch;
  for (let i = 0; i < tries; i++) {
    selection = await selectEvent(newsResult, history, focus, generated, excluded, forcedKey);
    articleFetch = await fetchEventArticle(selection.event);
    const noMoreCandidates = excluded.has(selection.event.key);
    if (!requireArticle || articleFetch.ok || articleFetch.disabled || noMoreCandidates) break;
    excluded.add(selection.event.key);
    if (i < tries - 1) {
      console.log(
        `[hot-build] 原文正文不可用（${articleFetch.error || '未知原因'}），换下一条热点重试…`
      );
    }
  }
  const { event, repeat, priorityFallback, focusKeyword: selectedKeyword } = selection;

  // 翻译展示层标题与事件摘要（仅英文，失败回退原文）
  const translate = await translateTitles(collectTexts(event));
  applyTranslations(event, translate);
  ensureChineseTitle(event);

  const articleContext = await prepareArticleText(articleFetch, event);

  data.news = {
    stats: newsResult.stats || {},
    topics: newsResult.topics || [],
    domestic: newsResult.domestic || [],
    overseas: newsResult.overseas || [],
    ranked: newsResult.ranked || [],
    errors: newsResult.errors || [],
  };
  data.event = event;
  data.repeat = repeat;
  data.priorityFallback = priorityFallback;
  data.focusKeyword = selectedKeyword || '';
  data.markets = { us: usResult, a: aResult, futures: futuresResult };
  data.impact = analyzeImpact(event, data.markets, data.news.stats);
  data.article = {
    url: event.url || '',
    ok: Boolean(articleFetch.ok),
    length: articleFetch.length || 0,
    mode: articleContext.mode,
    error: articleFetch.error || '',
    sample: articleContext.text ? articleContext.text.slice(0, 300) : '',
  };

  // 大模型写作：按「爆款标题 + 五层因果链 + 可执行建议」生成，失败自动回退规则内容
  if (aiWriterEnabled()) {
    try {
      data.aiArticle = await generateAiArticle(data, { articleText: articleContext.text });
      console.log(`[hot-build] 大模型写作完成（${data.aiArticle.model || '未知模型'}）`);
    } catch (err) {
      data.aiArticle = { ok: false, error: err?.message || String(err) };
      console.warn(`[hot-build] 大模型写作失败，回退规则内容：${err?.message || err}`);
    }
  }

  const templates = await pickTemplates();
  data.agentReview = reviewContent(
    data,
    selectedKeyword || '',
    templates.format.id,
    articleContext.text
  );
  data.title = renderHotTitle(data, templates.format.id);
  // 头条/百家号用大模型给的第一个爆款标题；封面仍用事件标题
  if (data.aiArticle?.ok && process.env.HOT_AI_TITLE !== 'false' && data.aiArticle.titles?.[0]) {
    data.title = data.aiArticle.titles[0];
  }
  data.templates = {
    article: templates.article.id,
    articleName: templates.article.name,
    cover: templates.cover.id,
    coverName: templates.cover.name,
    format: templates.format.id,
    formatName: templates.format.name,
  };
  data.introLead = templates.lead;

  await fs.mkdir(dir, { recursive: true });

  const article = renderHotArticle(data, templates.article, templates.format.id);
  const pageHtml = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(data.title)}</title>
<style>
  body { margin: 0; background: #eef1ff; font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif; }
  .wrap { max-width: 720px; margin: 0 auto; padding: 16px; }
</style></head>
<body><div class="wrap">${article}</div></body></html>`;

  await Promise.all([
    fs.writeFile(path.join(dir, 'data.json'), JSON.stringify(data, null, 2), 'utf8'),
    fs.writeFile(path.join(dir, 'title.txt'), data.title, 'utf8'),
    fs.writeFile(path.join(dir, 'article.html'), article, 'utf8'),
    fs.writeFile(path.join(dir, 'page.html'), pageHtml, 'utf8'),
    ...(data.aiArticle?.ok
      ? [
          fs.writeFile(
            path.join(dir, 'ai-article.json'),
            JSON.stringify(data.aiArticle, null, 2),
            'utf8'
          ),
          fs.writeFile(
            path.join(dir, 'ai-article.md'),
            aiArticleToMarkdown(data.aiArticle),
            'utf8'
          ),
        ]
      : []),
  ]);

  const coverPath = path.join(dir, 'cover.png');
  await renderHotCover(data, coverPath, templates.cover);

  const files = await sliceImages(article, dir, hotImageSections(data, templates.format.id));
  const manifest = {
    dateKey: data.dateKey,
    generatedAt: data.generatedAt,
    eventKey: event.key,
    eventTitle: event.titleZh || event.title,
    title: data.title,
    cover: coverPath,
    dir,
    files,
    templates: data.templates,
  };
  await fs.writeFile(
    path.join(dir, 'images', 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );

  await fs.writeFile(
    LATEST_FILE,
    JSON.stringify(
      {
        dateKey: data.dateKey,
        title: data.title,
        dir,
        eventKey: event.key,
        eventTitle: event.titleZh || event.title,
        generatedAt: data.generatedAt,
        templates: data.templates,
        repeat,
      },
      null,
      2
    ),
    'utf8'
  );

  await saveGeneratedHistory({
    key: event.key,
    eventTitle: event.titleZh || event.title,
    sourceTitle: event.title,
    title: data.title,
    dir,
    selectedAt: new Date().toISOString(),
  }).catch(() => {});

  const keep = Number(process.env.HOT_KEEP_DIRS || 72);
  const removed = await cleanupOldDirs(keep, dir);

  console.log(
    JSON.stringify(
      {
        ok: true,
        title: data.title,
        event: {
          title: event.titleZh || event.title,
          source: event.source,
          time: event.time,
          topics: (event.topics || []).map((x) => x.label),
        },
        impact: {
          us: data.impact.us.direction,
          cn: data.impact.cn.direction,
          themes: data.impact.themes.map((x) => x.label),
        },
        stats: data.news.stats,
        dir,
        cover: coverPath,
        images: files,
        templates: data.templates,
        repeat,
        priorityFallback,
        focusKeyword: data.focusKeyword,
        article: data.article
          ? {
              url: data.article.url,
              ok: data.article.ok,
              mode: data.article.mode,
              length: data.article.length,
              error: data.article.error,
            }
          : null,
        removed,
        errors: data.errors,
      },
      null,
      2
    )
  );
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

main().catch((err) => {
  console.error('热点速递生成失败：', err?.stack || err?.message || err);
  process.exit(1);
});
