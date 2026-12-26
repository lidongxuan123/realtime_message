import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { config } from '../src/config.js';
import { displayDate, nowBJ } from '../src/lib/time.js';
import { findReportTask } from '../src/reports/presets.js';
import { collectReportData } from '../src/reports/data.js';
import {
  generateReportArticle,
  reportToMarkdown,
  reportWriterEnabled,
} from '../src/reports/writer.js';
import {
  renderReportArticle,
  renderReportIntroHtml,
  reportImageSections,
} from '../src/render/report-article.js';
import { renderReportCover } from '../src/render/report-cover.js';
import { publishImageArticle } from '../src/publish/image-article.js';
import { sleep } from '../src/lib/hot-retry.js';

/**
 * 定时行情分析生成 + 发布。
 *
 * node scripts/scheduled-report.js --type=us-close
 * node scripts/scheduled-report.js --type=a-early --no-publish
 * node scripts/scheduled-report.js --type=a-close --both
 *
 * 类型：us-close（05:00 美股收市复盘）、a-early（09:50 A股早盘）、
 *       a-noon（11:30 A股午盘）、a-close（15:10 A股收盘）、us-open（22:40 美股开盘）。
 */

const ROOT = path.resolve('.');
const args = process.argv.slice(2);

function argValue(name) {
  const inline = args.find((a) => a.startsWith(`${name}=`));
  if (inline) return inline.slice(name.length + 1).trim();
  const index = args.indexOf(name);
  return index >= 0 ? String(args[index + 1] || '').trim() : '';
}

const type = argValue('--type');
const task = findReportTask(type);
if (!task) {
  console.error(`[report] 未知报告类型：${type || '(空)'}，可选：us-close / a-early / a-noon / a-close / us-open`);
  process.exit(1);
}

const DRAFT = args.includes('--draft');
const FORCE = args.includes('--force');
const PUBLISH_ENABLED =
  process.env.REPORT_PUBLISH !== 'false' && process.env.HOT_PUBLISH !== 'false';
const NO_PUBLISH =
  args.includes('--no-publish') || args.includes('--dry-run') || !PUBLISH_ENABLED;
const TOUTIAO_ONLY = args.includes('--toutiao');
const BOTH = args.includes('--both');
const TO_BAIJIAHAO = !NO_PUBLISH && !TOUTIAO_ONLY;
const TO_TOUTIAO = !NO_PUBLISH && (TOUTIAO_ONLY || BOTH);
const TOUTIAO_NO_WAIT = process.env.REPORT_TOUTIAO_NO_WAIT !== 'false';

const PUBLISHED_FILE = path.join(config.outputDir, 'report-published.json');
const attempts = Math.max(1, Number(process.env.REPORT_RETRY_ATTEMPTS || 2) || 2);

function log(message) {
  console.log(`[report:${task.id}] ${message}`);
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

async function loadHistory() {
  try {
    const list = JSON.parse(await fs.readFile(PUBLISHED_FILE, 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

async function saveHistory(list) {
  const cutoff = Date.now() - 7 * 24 * 3600000;
  const kept = list
    .filter((entry) => {
      const when = Date.parse(entry.publishedAt || entry.draftedAt || '');
      return Number.isFinite(when) && when >= cutoff;
    })
    .slice(-300);
  await fs.mkdir(config.outputDir, { recursive: true });
  await fs.writeFile(PUBLISHED_FILE, JSON.stringify(kept, null, 2), 'utf8');
}

function runStep(script, stepArgs) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...stepArgs], {
      cwd: ROOT,
      env: process.env,
      stdio: 'inherit',
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${script} 退出码 ${code}`));
    });
  });
}

async function sliceImages(article, dir, sections) {
  const imagesDir = path.join(dir, 'images');
  await fs.mkdir(imagesDir, { recursive: true });

  const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #f4f6ff; }
  .article { max-width: none !important; margin: 0 !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; padding: 12px !important; }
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
  if (!reportWriterEnabled()) {
    throw new Error('大模型写作未配置或已关闭（检查 HOT_LLM_API_KEY / ANTHROPIC_API_KEY 与 REPORT_AI_WRITER）');
  }

  const t = nowBJ();
  const key = `report:${task.id}:${t.dateKey}`;
  const history = await loadHistory();
  const done = (platform) =>
    history.some((entry) => entry?.key === key && entry?.platform === platform);

  let publishBaijiahao = TO_BAIJIAHAO;
  let publishToutiao = TO_TOUTIAO;
  if (!FORCE && !NO_PUBLISH) {
    const baijiahaoDone = !TO_BAIJIAHAO || done('baijiahao');
    const toutiaoDone = !TO_TOUTIAO || done('toutiao');
    if (baijiahaoDone && toutiaoDone) {
      console.log(JSON.stringify({ ok: true, skipped: true, reason: `${task.label} 今天的报告已发布过`, key }, null, 2));
      return;
    }
    if (done('baijiahao')) publishBaijiahao = false;
    if (done('toutiao')) publishToutiao = false;
  }

  // 1) 采集真实行情与新闻 + 大模型写作（失败自动重试）
  let collected = null;
  let article = null;
  let lastError = null;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      log(`采集行情与新闻（第 ${attempt}/${attempts} 次）…`);
      collected = await collectReportData(task);
      log(`大模型写作：${task.label}…`);
      article = await generateReportArticle(task, collected.payload);
      lastError = null;
      break;
    } catch (err) {
      lastError = err;
      log(`第 ${attempt} 次生成失败：${err.message}`);
      if (attempt < attempts) await sleep(5000);
    }
  }
  if (!article) throw lastError || new Error('生成失败');

  // 2) 整理文章数据
  const stamp = `${displayDate(t.dateKey)} ${t.hour}:${t.minute}`;
  // 统一标题格式（分两行展示）：
  // 第一行 MM-DD HH:mm + 报告名，第二行原来的内容标题
  const timeTag = `${t.dateKey.slice(5)} ${t.hour}:${t.minute}`;
  const titlePrefix = task.titleTag || task.label;
  const titleHead = `${timeTag}${titlePrefix}`;
  const formatTitle = (contentTitle) => `${titleHead}\n${contentTitle}`;
  const formattedTitles = article.titles.map(formatTitle);
  const displayTitle = formattedTitles[0];
  const dir = path.join(
    config.outputDir,
    `report-${task.id}-${t.dateKey}-${t.hour}${t.minute}${t.second}`
  );
  const notes = (collected.payload?.['数据缺失提示'] || []);
  const data = {
    reportId: task.id,
    reportLabel: task.label,
    reportName: task.name,
    market: task.market,
    dateKey: t.dateKey,
    displayDate: displayDate(t.dateKey),
    generatedAt: t.iso.replace('T', ' '),
    stamp,
    timeTag,
    titleHead,
    titleBody: article.titles[0],
    title: displayTitle,
    titles: formattedTitles,
    article,
    model: article.model || '',
    errors: collected.errors || [],
    dataNotes: Array.isArray(notes) ? notes : [],
  };

  await fs.mkdir(dir, { recursive: true });
  const html = renderReportArticle(data);
  const pageHtml = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(data.title)}</title>
<style>
  body { margin: 0; background: #eef1ff; font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif; }
  .wrap { max-width: 720px; margin: 0 auto; padding: 16px; }
</style></head><body><div class="wrap">${html}</div></body></html>`;

  await Promise.all([
    fs.writeFile(path.join(dir, 'data.json'), JSON.stringify(data, null, 2), 'utf8'),
    fs.writeFile(path.join(dir, 'title.txt'), data.title, 'utf8'),
    fs.writeFile(path.join(dir, 'titles.txt'), data.titles.join('\n'), 'utf8'),
    fs.writeFile(path.join(dir, 'article.html'), html, 'utf8'),
    fs.writeFile(path.join(dir, 'page.html'), pageHtml, 'utf8'),
    fs.writeFile(path.join(dir, 'ai-article.json'), JSON.stringify(article, null, 2), 'utf8'),
    fs.writeFile(path.join(dir, 'ai-article.md'), reportToMarkdown(task, data), 'utf8'),
  ]);

  const coverPath = path.join(dir, 'cover.png');
  await renderReportCover(data, coverPath);
  const files = await sliceImages(html, dir, reportImageSections(data));

  const manifest = {
    dateKey: data.dateKey,
    type: task.id,
    reportLabel: task.label,
    generatedAt: data.generatedAt,
    eventKey: key,
    eventTitle: task.label,
    title: data.title,
    cover: coverPath,
    dir,
    files,
    market: task.market,
  };
  await fs.writeFile(
    path.join(dir, 'images', 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );

  const latestFile = path.join(config.outputDir, `latest-report-${task.id}.json`);
  await fs.writeFile(
    latestFile,
    JSON.stringify(
      {
        dateKey: data.dateKey,
        type: task.id,
        reportLabel: task.label,
        title: data.title,
        titles: data.titles,
        dir,
        eventKey: key,
        eventTitle: task.label,
        generatedAt: data.generatedAt,
        market: task.market,
      },
      null,
      2
    ),
    'utf8'
  );

  log(`生成完成：${data.title}`);
  log(`输出目录：${dir}`);

  if (NO_PUBLISH) {
    console.log(JSON.stringify({ ok: true, skippedPublish: true, title: data.title, dir, titles: data.titles, images: files }, null, 2));
    return;
  }

  // 3) 发布
  const failures = [];
  let baijiahaoOk = false;
  let toutiaoOk = false;

  if (publishBaijiahao) {
    log(`发布到百家号${DRAFT ? '（存草稿）' : ''}…`);
    try {
      const introHtml = renderReportIntroHtml(data);
      const footerHtml =
        '<p style="color:#7c3aed;font-size:12px;font-weight:700">#股票投资# #实时国际消息#</p>' +
        '<p style="color:#999;font-size:12px">当前只是个人分析，不构成投资建议</p>';
      const result = await publishImageArticle({
        title: data.title,
        images: files,
        coverPath,
        introHtml,
        footerHtml,
        prefix: `report-${task.id}`,
        mode: DRAFT ? 'draft' : 'publish',
      });
      baijiahaoOk = Boolean(result.ok);
      if (baijiahaoOk) {
        history.push({
          key,
          type: task.id,
          reportLabel: task.label,
          title: data.title,
          dir,
          platform: 'baijiahao',
          publishedAt: new Date().toISOString(),
          articleId: result.article?.id || null,
          status: result.article?.status ?? null,
        });
        await saveHistory(history);
        log('百家号发布成功');
      } else {
        failures.push('百家号：发布结果未确认成功');
        log('百家号发布结果未确认成功');
      }
    } catch (err) {
      failures.push(`百家号：${err.message}`);
      log(`百家号发布失败：${err.message}`);
    }
  }

  if (publishToutiao) {
    log(`发布到今日头条${TOUTIAO_NO_WAIT ? '（不等待人工确认）' : ''}…`);
    try {
      const ttArgs = [`--report=${latestFile}`];
      if (TOUTIAO_NO_WAIT) ttArgs.push('--no-wait');
      if (FORCE) ttArgs.push('--force');
      await runStep('scripts/publish-toutiao.js', ttArgs);
      toutiaoOk = true;
      history.push({
        key,
        type: task.id,
        reportLabel: task.label,
        title: data.title,
        dir,
        platform: 'toutiao',
        publishedAt: new Date().toISOString(),
      });
      await saveHistory(history);
      log('今日头条发布流程结束');
    } catch (err) {
      failures.push(`今日头条：${err.message}`);
      log(`今日头条发布失败：${err.message}`);
    }
  }

  console.log(
    JSON.stringify(
      {
        ok: failures.length === 0,
        type: task.id,
        title: data.title,
        titles: data.titles,
        dir,
        images: files,
        cover: coverPath,
        published: { baijiahao: baijiahaoOk, toutiao: toutiaoOk },
        failures,
      },
      null,
      2
    )
  );

  if (failures.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(`[report:${task?.id || type}] 失败：`, err?.stack || err?.message || err);
  process.exit(1);
});
