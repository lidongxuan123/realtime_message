import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../src/config.js';
import { findRecentDuplicate, dedupeHours, similarDedupeHours } from '../src/lib/hot-dedupe.js';
import { publishImageArticle } from '../src/publish/image-article.js';

const LATEST_FILE = path.join(config.outputDir, 'latest-hot.json');
const PUBLISHED_FILE = path.join(config.outputDir, 'hot-published.json');
const DRAFTED_FILE = path.join(config.outputDir, 'hot-drafted.json');
const DRAFT = process.argv.includes('--draft') || process.env.HOT_PUBLISH_MODE === 'draft';
const DRY_RUN =
  !DRAFT && (process.argv.includes('--dry-run') || process.env.HOT_PUBLISH === 'false');

function articleIdArg() {
  const inline = process.argv.find((arg) => arg.startsWith('--article-id='));
  if (inline) return inline.slice('--article-id='.length).trim();
  const index = process.argv.indexOf('--article-id');
  if (index >= 0) return String(process.argv[index + 1] || '').trim();
  return String(process.env.HOT_ARTICLE_ID || '').trim();
}

const ARTICLE_ID = articleIdArg();

async function loadHistory(file) {
  try {
    const list = JSON.parse(await fs.readFile(file, 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

async function saveHistory(file, list, dateField) {
  const cutoff = Date.now() - 7 * 24 * 3600000;
  const pruned = list
    .filter((entry) => {
      const when = Date.parse(entry[dateField] || entry.publishedAt || entry.draftedAt);
      return Number.isFinite(when) && when >= cutoff;
    })
    .slice(-300);
  await fs.mkdir(config.outputDir, { recursive: true });
  await fs.writeFile(file, JSON.stringify(pruned, null, 2), 'utf8');
}

async function main() {
  let latest;
  try {
    latest = JSON.parse(await fs.readFile(LATEST_FILE, 'utf8'));
  } catch {
    throw new Error('还没有生成热点速递，请先运行：npm run hot:build');
  }

  const data = JSON.parse(await fs.readFile(path.join(latest.dir, 'data.json'), 'utf8'));

  // 大模型正文已生成时，以它为准，不再用规则引擎的篇幅校验拦截发布
  const aiArticle = data.aiArticle?.ok ? data.aiArticle : null;

  if (
    !aiArticle &&
    data.agentReview &&
    data.agentReview.ok === false &&
    !process.argv.includes('--force')
  ) {
    throw new Error(
      `内容校验未通过：${(data.agentReview.issues || []).join('；')}。` +
        '请使用 npm run hot:agent 生成，或在确认内容后加 --force 强制发布'
    );
  }

  const title = (await fs.readFile(path.join(latest.dir, 'title.txt'), 'utf8')).trim();
  const manifest = JSON.parse(
    await fs.readFile(path.join(latest.dir, 'images', 'manifest.json'), 'utf8')
  );
  const coverPath = path.join(latest.dir, 'cover.png');

  if (DRY_RUN) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          skipped: true,
          reason: 'HOT_PUBLISH=false 或 --dry-run',
          title,
          event: latest.eventTitle,
          images: manifest.files.length,
          cover: coverPath,
          dir: latest.dir,
        },
        null,
        2
      )
    );
    return;
  }

  // 发布前再查一次：同一事件或相似热点在窗口期内都不重复发布
  const published = await loadHistory(PUBLISHED_FILE);
  const duplicate =
    !process.argv.includes('--force') &&
    findRecentDuplicate({
      key: String(latest.eventKey || '').trim(),
      titles: [latest.eventTitle, data.event?.titleZh, data.event?.title].filter(Boolean),
      history: published,
      sameKeyHours: dedupeHours(),
      similarHours: similarDedupeHours(),
      platform: 'baijiahao',
      excludeDir: latest.dir,
    });
  if (!DRAFT && !ARTICLE_ID && duplicate) {
    console.log(
      JSON.stringify(
        {
          ok: true,
          skipped: true,
          reason:
            duplicate.reason === 'same'
              ? `${dedupeHours()} 小时内已发布过同一事件`
              : `${similarDedupeHours()} 小时内已发布过相似热点`,
          event: latest.eventTitle,
          previous: duplicate.entry,
          dir: latest.dir,
        },
        null,
        2
      )
    );
    return;
  }

  let introHtml;
  if (aiArticle) {
    const parts = [
      `<p>🕒 ${escapeHtml(data.event?.time || '')} · 热点速递</p>`,
      `<p>${escapeHtml(data.event?.titleZh || data.event?.title || '')}</p>`,
    ];
    if (aiArticle.opening) parts.push(`<p>${escapeHtml(aiArticle.opening)}</p>`);
    for (const section of aiArticle.sections || []) {
      parts.push(`<h3>${escapeHtml(section.label)}</h3>`);
      parts.push(`<p>${escapeHtml(section.text)}</p>`);
    }
    if (aiArticle.ending) parts.push(`<p>${escapeHtml(aiArticle.ending)}</p>`);
    if (aiArticle.interaction) parts.push(`<p>${escapeHtml(aiArticle.interaction)}</p>`);
    parts.push('<p style="color:#7c3aed;font-weight:700">#股票投资# #实时国际消息#</p>');
    introHtml = parts.join('');
  } else {
    const lead = String(
      data.introLead || '先看事件本身，再看对美股和 A 股的板块传导，最后列出后续观察点。'
    );
    introHtml =
      `<p>🕒 ${escapeHtml(data.event?.time || '')} · 热点速递</p>` +
      `<p>${escapeHtml(data.event?.titleZh || data.event?.title || '')}</p>` +
      `<p>${escapeHtml(lead)}</p>` +
      '<p style="color:#7c3aed;font-weight:700">#股票投资# #实时国际消息#</p>';
  }

  const footerHtml =
    '<p style="color:#7c3aed;font-size:12px;font-weight:700">#股票投资# #实时国际消息#</p>' +
    '<p style="color:#999;font-size:12px">当前只是个人分析，不构成投资建议</p>';

  const result = await publishImageArticle({
    title,
    images: manifest.files,
    coverPath,
    introHtml,
    footerHtml,
    prefix: 'hot-publish',
    mode: DRAFT ? 'draft' : 'publish',
    articleId: ARTICLE_ID || null,
  });

  if (result.ok && DRAFT) {
    const drafts = await loadHistory(DRAFTED_FILE);
    drafts.push({
      key: latest.eventKey,
      eventTitle: latest.eventTitle,
      title,
      dir: latest.dir,
      draftedAt: new Date().toISOString(),
    });
    await saveHistory(DRAFTED_FILE, drafts, 'draftedAt');
  }

  if (result.ok && !DRAFT && !ARTICLE_ID) {
    published.push({
      key: latest.eventKey,
      eventTitle: latest.eventTitle,
      sourceTitle: data.event?.title || '',
      title,
      dir: latest.dir,
      platform: 'baijiahao',
      publishedAt: new Date().toISOString(),
      articleId: result.article?.id || null,
      status: result.article?.status ?? null,
    });
    await saveHistory(PUBLISHED_FILE, published, 'publishedAt');
  }

  console.log(
    JSON.stringify(
      {
        title,
        event: latest.eventTitle,
        articleId: ARTICLE_ID || null,
        ...result,
      },
      null,
      2
    )
  );

  if (!result.ok) process.exitCode = 1;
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
  console.error('热点速递发布失败：', err?.stack || err?.message || err);
  process.exit(1);
});
