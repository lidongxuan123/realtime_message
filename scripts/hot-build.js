import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { config } from '../src/config.js';
import { collectHotNews, PRIORITY_RE } from '../src/collectors/hotnews.js';
import { collectUS } from '../src/collectors/us.js';
import { collectAShare } from '../src/collectors/ashare.js';
import { collectFutures } from '../src/collectors/futures.js';
import { analyzeImpact } from '../src/analysis/impact.js';
import { reviewContent } from '../src/analysis/agent-review.js';
import { translateTitles } from '../src/lib/translate.js';
import { renderHotArticle, renderHotTitle } from '../src/render/hot-article.js';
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

function dedupeHours() {
  const value = Number(process.env.HOT_DEDUPE_HOURS || 24);
  return Number.isFinite(value) && value > 0 ? value : 24;
}

function recentlyUsed(event, history) {
  const cutoff = Date.now() - dedupeHours() * 3600000;
  return history.some((entry) => {
    const when = Date.parse(entry?.publishedAt || entry?.draftedAt || entry?.createdAt);
    return entry?.key === event.key && Number.isFinite(when) && when >= cutoff;
  });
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

async function selectEvent(news, history, keyword = '') {
  const candidates = (news.ranked || []).filter((item) => Date.now() - item.ts <= 24 * 3600000);
  if (!candidates.length) {
    throw new Error('没有抓取到可用的热点事件（检查网络或数据源）');
  }

  // 指定关注词时，只在该关键词命中的新闻里选最热的一条
  if (keyword) {
    const focus = keywordRegex(keyword);
    const exact = exactRegex(keyword);
    const exactMatches = candidates.filter((item) => exact.test(item.title));
    const focused = exactMatches.length
      ? exactMatches
      : candidates.filter((item) => focus.test(item.title));
    if (!focused.length) {
      throw new Error(`没有找到与「${keyword}」相关的热点事件（检查数据源或换个关键词）`);
    }
    const fresh = focused.find((item) => !recentlyUsed(item, history));
    return {
      event: fresh || focused[0],
      repeat: !fresh,
      priorityFallback: false,
      focusKeyword: keyword,
    };
  }

  // 只从命中优先关键词（经济/美股/A股/战争/石油/七巨头/黄仁勋/美联储/CPI/PPI/加息等）的新闻里选
  const priority = candidates.filter((item) => PRIORITY_RE.test(item.title));
  const pool = priority.length ? priority : candidates;
  const fresh = pool.find((item) => !recentlyUsed(item, history));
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

function cliValue(prefix) {
  const inline = process.argv.find((arg) => arg.startsWith(prefix));
  return inline ? inline.slice(prefix.length).trim() : '';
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

function sectionsFor(format) {
  const map = {
    'format-1': [
      ['00-hero', '#hot-hero'],
      ['01-what', '#hot-what'],
      ['02-impact-overall', '#hot-impact-overall'],
      ['03-footer', '#hot-footer'],
    ],
    'format-2': [
      ['00-hero', '#hot-hero'],
      ['01-what', '#hot-what'],
      ['02-footer', '#hot-footer'],
    ],
    'format-3': [
      ['00-hero', '#hot-hero'],
      ['01-what', '#hot-what'],
      ['02-reasons', '#hot-reasons'],
      ['03-footer', '#hot-footer'],
    ],
    full: [
      ['00-hero', '#hot-hero'],
      ['01-what', '#hot-what'],
      ['02-impact', '#hot-impact'],
      ['03-watch', '#hot-watch'],
    ],
  };
  return map[format] || map.full;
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

  const [newsResult, usResult, aResult, futuresResult, published, drafted] = await Promise.all([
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
  ]);

  data.errors.push(...(newsResult.errors || []));

  const history = [...published, ...drafted];
  const { event, repeat, priorityFallback, focusKeyword: selectedKeyword } = await selectEvent(
    newsResult,
    history,
    focusKeyword()
  );

  // 翻译展示层标题与事件摘要（仅英文，失败回退原文）
  const translate = await translateTitles(collectTexts(event));
  applyTranslations(event, translate);
  ensureChineseTitle(event);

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

  const templates = await pickTemplates();
  data.agentReview = reviewContent(data, selectedKeyword || '', templates.format.id);
  data.title = renderHotTitle(data, templates.format.id);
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
  ]);

  const coverPath = path.join(dir, 'cover.png');
  await renderHotCover(data, coverPath, templates.cover);

  const files = await sliceImages(article, dir, sectionsFor(templates.format.id));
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
