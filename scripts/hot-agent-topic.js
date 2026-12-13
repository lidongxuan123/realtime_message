import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { config } from '../src/config.js';
import { nowBJ, displayDate } from '../src/lib/time.js';
import { hotImageSections, renderHotArticle, renderHotTitle } from '../src/render/hot-article.js';
import { renderHotCover } from '../src/render/hot-cover.js';
import {
  ARTICLE_TEMPLATES,
  COVER_TEMPLATES,
  findArticleTemplate,
  findCoverTemplate,
  findFormat,
  pickLead,
  pickTemplate,
} from '../src/render/hot-templates.js';
import { publishImageArticle } from '../src/publish/image-article.js';
import { analyzeImpact } from '../src/analysis/impact.js';
import { aiArticleToMarkdown, aiWriterEnabled, generateAiArticle } from '../src/analysis/ai-writer.js';
import { findRecentDuplicate, dedupeHours, similarDedupeHours } from '../src/lib/hot-dedupe.js';

/**
 * Agent 专题生成：当新闻流里没有匹配事件，或事件内容与主题不符时，
 * 用预置的专题知识生成一篇结构完整的分析。
 *
 * npm run hot:agent -- --topic=抗量子加密对加密货币的影响
 * npm run hot:agent -- --topic=抗量子加密对加密货币的影响 --draft
 * npm run hot:agent -- --topic=抗量子加密对加密货币的影响 --no-publish
 */

const PRESETS = {
  抗量子加密对加密货币的影响: {
    title: '抗量子加密对加密货币的影响',
    summary:
      '量子计算正在从实验室走向工程化。比特币、以太坊等主流公链目前使用的 ECDSA / Schnorr 签名，依赖椭圆曲线离散对数难题；一旦量子计算机达到足够规模，Shor 算法理论上可以破解这类签名。为此，NIST 已推进后量子密码（PQC）标准化，抗量子加密与后量子签名成为加密行业绕不开的中长期议题。短期看，量子计算尚未对比特币和以太坊构成现实威胁，但“先收集、后解密”和钱包私钥迁移风险，已经开始被交易所、托管机构和公链社区讨论。',
    topics: [
      { key: 'quantum', label: '量子科技', emoji: '⚛️' },
      { key: 'crypto', label: '加密货币', emoji: '🪙' },
    ],
    themes: [{ id: 'quantum-crypto', label: '量子加密 / 量子安全' }],
    us: {
      direction: '中性偏多',
      tone: 'up',
      score: 0.3,
      up: ['量子计算', '网络安全', '加密技术'],
      down: ['传统加密'],
      points: [
        '量子计算对传统加密体系构成长期挑战，量子安全与后量子密码方向受益。',
        '传统加密与部分区块链安全叙事可能承压，但短期影响偏主题。',
        '加密交易所与托管机构需要提前布局钱包迁移和 PQC 签名支持。',
      ],
      upNotes: [
        { sector: '量子计算', reason: '量子硬件与后量子密码投入增加，主题关注度上升。' },
        { sector: '网络安全', reason: '加密迁移与安全合规需求提升。' },
        { sector: '加密技术', reason: '抗量子签名与密钥管理方案受益。' },
      ],
      downNotes: [{ sector: '传统加密', reason: '长期存在被量子计算削弱的安全叙事。' }],
    },
    cn: {
      direction: '中性偏多',
      tone: 'up',
      score: 0.3,
      up: ['量子科技', '网络安全', '密码安全', '数字货币'],
      down: [],
      points: [
        '量子加密与后量子密码主题容易获得资金关注，网络安全与密码安全方向受益。',
        'A股相关标的偏主题投资，需关注政策与订单落地。',
        '数字货币 / 区块链概念可能受加密安全叙事催化，但波动较大。',
      ],
      upNotes: [
        { sector: '量子科技', reason: '量子计算与后量子密码主题催化。' },
        { sector: '网络安全', reason: '加密迁移带来安全合规需求。' },
        { sector: '密码安全', reason: '抗量子密码与密钥管理方向受益。' },
        { sector: '数字货币', reason: '加密资产安全叙事带来主题机会。' },
      ],
      downNotes: [],
    },
    watch: [
      'NIST 后量子密码标准的落地与迁移时间表',
      '比特币、以太坊社区的抗量子升级讨论',
      '交易所与托管机构的钱包迁移方案',
      '量子计算硬件进展（逻辑量子比特数与纠错）',
      '监管对加密资产安全的要求',
    ],
    lead: '量子计算与加密资产的交叉议题正在升温，下面把事件背景、影响路径和后续观察点分开讲清楚。',
    supplements: [
      'NIST 已推进后量子密码（PQC）标准化，迁移不是一次性升级，而是钱包、交易所、托管机构和公链的长期改造。',
      '短期加密资产价格仍由流动性和监管主导；量子威胁更多影响安全叙事、老钱包迁移和公链升级共识。',
      '主题受益方向集中在量子计算、网络安全、密码安全和数字货币，但多数标的仍偏概念，需结合订单和政策验证。',
    ],
  },
};

function detectTopicType(topic) {
  if (/美联储|加息|降息|通胀|CPI|PPI|利率|非农|GDP|就业/i.test(topic)) return 'macro';
  if (/英伟达|黄仁勋|苹果|特斯拉|博通|微软|Meta|亚马逊|谷歌/i.test(topic)) return 'company';
  if (/战争|冲突|伊朗|以色列|俄乌|俄罗斯|乌克兰|停火|制裁|中东/i.test(topic)) return 'geopolitics';
  if (/原油|石油|黄金|铜|铝|锂|期货|OPEC|欧佩克/i.test(topic)) return 'commodity';
  if (/比特币|加密货币|数字货币|区块链|crypto|bitcoin/i.test(topic)) return 'crypto';
  if (/量子|quantum|抗量子|后量子/i.test(topic)) return 'quantum';
  return 'other';
}

function genericSummary(topic, type) {
  switch (type) {
    case 'macro':
      return `市场正在重新评估「${topic}」。当前讨论的核心是美联储的利率路径：如果通胀黏性超预期、就业仍有韧性，加息或维持高利率的预期会升温；反之，经济放缓会重新打开降息空间。该主题主要通过美债收益率、美元指数和风险偏好向美股、A股及大宗商品传导。`;
    case 'company':
      return `围绕「${topic}」，市场关注公司的业绩、估值和产业链传导。事件本身可能影响投资者对增长预期、资本开支和竞争格局的判断，并通过科技板块和供应链向A股相关方向传导。`;
    case 'geopolitics':
      return `围绕「${topic}」，市场关注地缘风险对能源供应、避险情绪和风险资产的传导。事件可能推升原油、黄金和美元等避险资产，同时压制航空、旅游和风险成长板块。`;
    case 'commodity':
      return `围绕「${topic}」，市场关注供需、库存和价格变化。商品价格波动会通过通胀预期、企业成本和资源股盈利向美股与A股传导。`;
    case 'crypto':
      return `围绕「${topic}」，市场关注监管、资金流和风险偏好。加密资产波动通常与美元流动性、ETF资金和科技股情绪联动，并影响数字货币、区块链和算力相关主题。`;
    case 'quantum':
      return `围绕「${topic}」，市场关注量子计算与后量子密码的技术进展、标准化和商业化节奏。主题主要通过量子科技、网络安全、密码安全和算力方向传导。`;
    default:
      return `围绕「${topic}」，市场正在评估事件本身、影响路径和后续变量。短期内风险偏好和资金流向可能先于基本面反应。`;
  }
}

function typeTopics(type) {
  const map = {
    macro: [{ key: 'economy', label: '经济', emoji: '🏦' }],
    company: [{ key: 'us', label: '美股', emoji: '🗽' }],
    geopolitics: [{ key: 'war', label: '战争', emoji: '⚔️' }],
    commodity: [{ key: 'futures', label: '期货', emoji: '📊' }],
    crypto: [{ key: 'crypto', label: '加密货币', emoji: '🪙' }],
    quantum: [{ key: 'quantum', label: '量子科技', emoji: '⚛️' }],
    other: [{ key: 'economy', label: '经济', emoji: '🏦' }],
  };
  return map[type] || map.other;
}

function buildGenericPreset(topic) {
  const type = detectTopicType(topic);
  const summary = genericSummary(topic, type);
  const impact = analyzeImpact({ title: topic, summary }, {}, {});
  const themes = impact.themes || [];
  const up = [
    ...new Set([...(impact.us?.up || []), ...(impact.cn?.up || [])]),
  ].slice(0, 4);
  const watch = impact.watch || [];

  const supplements = [
    themes.length ? `影响主线：${themes.map((t) => t.label).join('、')}` : '',
    up.length ? `受益方向：${up.join('、')}` : '',
    watch.length ? `后续关注：${watch.slice(0, 2).join('；')}` : '',
  ].filter(Boolean);

  return {
    title: topic,
    summary,
    topics: typeTopics(type),
    themes,
    us: impact.us,
    cn: impact.cn,
    watch,
    lead: `围绕「${topic}」，下面把事件背景、影响路径和后续观察点分开讲清楚。`,
    supplements,
  };
}

const args = process.argv.slice(2);

function argValue(name) {
  const inline = args.find((a) => a.startsWith(`${name}=`));
  if (inline) return inline.slice(name.length + 1).trim();
  const index = args.indexOf(name);
  return index >= 0 ? String(args[index + 1] || '').trim() : '';
}

const topic = argValue('--topic') || args.find((a) => !a.startsWith('--')) || '';

if (!topic) {
  console.error('[hot:agent] 请用 --topic=... 指定专题');
  process.exit(1);
}

// 没有预置知识时，用主题识别 + 分析引擎自动生成
const preset = PRESETS[topic] || buildGenericPreset(topic);

const draft = args.includes('--draft');
const noPublish = args.includes('--no-publish');
const formatId = argValue('--format') || 'format-1';
const format = findFormat(formatId) || findFormat('format-1');
const articleTemplate =
  (argValue('--article-template') && findArticleTemplate(argValue('--article-template'))) ||
  pickTemplate(ARTICLE_TEMPLATES, '');
const coverTemplate =
  (argValue('--cover-template') && findCoverTemplate(argValue('--cover-template'))) ||
  pickTemplate(COVER_TEMPLATES, '');

async function sliceImages(article, dir, sections) {
  const imagesDir = path.join(dir, 'images');
  await fs.mkdir(imagesDir, { recursive: true });

  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #eef1ff; }
  .article {
    max-width: none !important; margin: 0 !important; padding: 0 !important;
    border: 0 !important; border-radius: 0 !important; box-shadow: none !important;
  }
  #hot-hero, #hot-what, #hot-impact, #hot-watch,
  #hot-impact-overall, #hot-reasons, #hot-footer { padding: 0 12px; }
</style></head><body>${article}</body></html>`;

  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 720, height: 1200 },
      deviceScaleFactor: 2,
    });
    await page.setContent(html, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);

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
  const timeLabel = `${t.dateKey.slice(5)} ${t.hour}:${t.minute}`;
  const dir = path.join(
    config.outputDir,
    `hot-agent-${t.dateKey}-${t.hour}${t.minute}${t.second}`
  );

  const data = {
    dateKey: t.dateKey,
    displayDate: displayDate(t.dateKey),
    generatedAt: t.iso.replace('T', ' '),
    stamp: timeLabel,
    event: {
      title: preset.title,
      titleZh: preset.title,
      time: timeLabel,
      summary: preset.summary,
      summaryZh: preset.summary,
      topics: preset.topics,
    },
    impact: {
      themes: preset.themes,
      us: preset.us,
      cn: preset.cn,
      watch: preset.watch,
      basis: '当前只是个人分析，不构成投资建议',
      confidence: '中等',
      crossTopics: [],
      keyPrices: [],
    },
    markets: { us: null, a: null, futures: [] },
    news: { stats: {} },
    agentReview: {
      ok: true,
      issues: [],
      missing: [],
      supplements: preset.supplements || [],
    },
    templates: {
      article: articleTemplate.id,
      articleName: articleTemplate.name,
      cover: coverTemplate.id,
      coverName: coverTemplate.name,
      format: format.id,
      formatName: format.name,
    },
    introLead: preset.lead || pickLead(articleTemplate.id),
  };
  data.title = renderHotTitle(data, format.id);

  // 与 cron:hot 相同：优先生成大模型正文（爆款标题 + 因果链 + 可执行建议），
  // 这样 agent 专题和定时任务产出的内容结构一致；失败再回退到规则内容
  if (aiWriterEnabled()) {
    try {
      data.aiArticle = await generateAiArticle(data, { articleText: preset.summary });
      console.log(`[hot:agent] 大模型写作完成（${data.aiArticle.model || '未知模型'}）`);
    } catch (err) {
      data.aiArticle = { ok: false, error: err?.message || String(err) };
      console.warn(`[hot:agent] 大模型写作失败，回退规则内容：${err?.message || err}`);
    }
  }
  // 与 cron:hot 一致：头条/百家号用大模型给的第一个爆款标题
  if (data.aiArticle?.ok && process.env.HOT_AI_TITLE !== 'false' && data.aiArticle.titles?.[0]) {
    data.title = data.aiArticle.titles[0];
  }

  await fs.mkdir(dir, { recursive: true });
  const article = renderHotArticle(data, articleTemplate, format.id);

  const pageHtml = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(data.title)}</title>
<style>
  body { margin: 0; background: #eef1ff; font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif; }
  .wrap { max-width: 720px; margin: 0 auto; padding: 16px; }
</style></head><body><div class="wrap">${article}</div></body></html>`;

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
  await renderHotCover(data, coverPath, coverTemplate);

  const files = await sliceImages(article, dir, hotImageSections(data, format.id));

  const manifest = {
    dateKey: data.dateKey,
    generatedAt: data.generatedAt,
    eventTitle: preset.title,
    title: data.title,
    cover: coverPath,
    dir,
    files,
    templates: data.templates,
    agent: true,
  };
  await fs.writeFile(
    path.join(dir, 'images', 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );

  await fs.writeFile(
    path.join(config.outputDir, 'latest-hot.json'),
    JSON.stringify(
      {
        dateKey: data.dateKey,
        title: data.title,
        dir,
        eventKey: `agent:${preset.title}`,
        eventTitle: preset.title,
        generatedAt: data.generatedAt,
        templates: data.templates,
        repeat: false,
      },
      null,
      2
    ),
    'utf8'
  );

  console.log(
    JSON.stringify(
      {
        ok: true,
        title: data.title,
        dir,
        images: files,
        templates: data.templates,
        agent: true,
      },
      null,
      2
    )
  );

  if (noPublish) {
    console.log('[hot:agent] --no-publish，跳过发布');
    return;
  }

  // 专题重复度高：同一/相似主题在窗口期内不再发百家号
  if (!draft && !args.includes('--force')) {
    const historyFile = path.join(config.outputDir, 'hot-published.json');
    let history = [];
    try {
      history = JSON.parse(await fs.readFile(historyFile, 'utf8'));
    } catch {
      history = [];
    }
    const duplicate = findRecentDuplicate({
      key: `agent:${preset.title}`,
      titles: [preset.title],
      history,
      sameKeyHours: dedupeHours(),
      similarHours: similarDedupeHours(),
      platform: 'baijiahao',
    });
    if (duplicate) {
      console.log(
        JSON.stringify(
          {
            ok: true,
            skipped: true,
            reason:
              duplicate.reason === 'same'
                ? `${dedupeHours()} 小时内已发布过同一专题`
                : `${similarDedupeHours()} 小时内已发布过相似热点`,
            event: preset.title,
            previous: duplicate.entry,
            dir,
          },
          null,
          2
        )
      );
      return;
    }
  }

  // 正文引导与 cron:hot 的发布流程保持一致：有大模型正文时按开篇/段落/结尾铺开
  let introHtml;
  if (data.aiArticle?.ok) {
    const ai = data.aiArticle;
    const parts = [
      `<p>🕒 ${escapeHtml(timeLabel)} · 热点速递</p>`,
      `<p>${escapeHtml(preset.title)}</p>`,
    ];
    if (ai.opening) parts.push(`<p>${escapeHtml(ai.opening)}</p>`);
    for (const section of ai.sections || []) {
      parts.push(`<h3>${escapeHtml(section.label)}</h3>`);
      parts.push(`<p>${escapeHtml(section.text)}</p>`);
    }
    if (ai.ending) parts.push(`<p>${escapeHtml(ai.ending)}</p>`);
    if (ai.interaction) parts.push(`<p>${escapeHtml(ai.interaction)}</p>`);
    parts.push('<p style="color:#7c3aed;font-weight:700">#股票投资# #实时国际消息#</p>');
    introHtml = parts.join('');
  } else {
    introHtml =
      `<p>🕒 ${escapeHtml(timeLabel)} · 热点速递</p>` +
      `<p>${escapeHtml(preset.title)}</p>` +
      `<p>${escapeHtml(data.introLead)}</p>` +
      '<p style="color:#7c3aed;font-weight:700">#股票投资# #实时国际消息#</p>';
  }

  const footerHtml =
    '<p style="color:#7c3aed;font-size:12px;font-weight:700">#股票投资# #实时国际消息#</p>' +
    '<p style="color:#999;font-size:12px">当前只是个人分析，不构成投资建议</p>';

  const result = await publishImageArticle({
    title: data.title,
    images: files,
    coverPath,
    introHtml,
    footerHtml,
    prefix: 'hot-agent',
    mode: draft ? 'draft' : 'publish',
  });

  console.log(JSON.stringify({ title: data.title, ...result }, null, 2));

  if (result.ok && !draft) {
    const historyFile = path.join(config.outputDir, 'hot-published.json');
    let history = [];
    try {
      history = JSON.parse(await fs.readFile(historyFile, 'utf8'));
    } catch {
      history = [];
    }
    history.push({
      key: `agent:${preset.title}`,
      eventTitle: preset.title,
      title: data.title,
      dir,
      platform: 'baijiahao',
      publishedAt: new Date().toISOString(),
      articleId: result.article?.id || null,
      status: result.article?.status ?? null,
      agent: true,
    });
    await fs
      .writeFile(historyFile, JSON.stringify(history.slice(-300), null, 2), 'utf8')
      .catch(() => {});
  }

  if (!result.ok) process.exitCode = 1;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

main().catch((err) => {
  console.error('[hot:agent] 失败：', err?.stack || err?.message || err);
  process.exit(1);
});
