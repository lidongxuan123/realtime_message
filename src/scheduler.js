import cron from 'node-cron';
import path from 'node:path';
import { config } from './config.js';
import { collectAll } from './collect.js';
import { renderBaijiahaoArticle, renderRichArticle, renderTitle } from './render/article.js';
import { renderPage } from './render/page.js';
import { renderText } from './render/text.js';
import { renderCover } from './render/cover.js';
import { saveOutputs } from './publish/export.js';
import { publishToBaijiahao } from './publish/baijiahao.js';

let running = false;

export async function runDaily({ publish = true } = {}) {
  const data = await collectAll();
  const title = renderTitle(data);
  const article = renderBaijiahaoArticle(data);
  const rich = renderRichArticle(data);
  const page = renderPage(data, rich);
  const text = renderText(data);
  const dir = await saveOutputs(data, { title, article, page, text });

  // 每日封面：日期 + 财经早报
  const coverPath = path.join(dir, 'cover.png');
  let cover = null;
  try {
    await renderCover(data, coverPath);
    cover = coverPath;
  } catch (err) {
    console.error('[cover] 封面生成失败：', err.message);
  }

  let publishResult = null;
  if (publish && config.publishMode !== 'off') {
    try {
      publishResult = await publishToBaijiahao({
        title,
        html: article,
        text,
        mode: config.publishMode,
        coverPath: cover,
      });
    } catch (err) {
      publishResult = { ok: false, error: err.message };
    }
  }

  return {
    ok: true,
    dateKey: data.dateKey,
    title,
    dir,
    cover,
    errors: data.errors,
    publish: publishResult,
  };
}

export function startScheduler() {
  if (!config.cronEnabled) {
    console.log('[cron] 定时任务已关闭（CRON_ENABLED=false）');
    return;
  }
  if (!cron.validate(config.cron)) {
    console.error('[cron] 无效的 cron 表达式：', config.cron);
    return;
  }

  cron.schedule(
    config.cron,
    async () => {
      if (running) {
        console.warn('[cron] 上一次任务尚未结束，本次跳过');
        return;
      }
      running = true;
      console.log('[cron] 开始生成早报…');
      try {
        const result = await runDaily();
        console.log('[cron] 完成：', result.dir);
        if (result.publish) console.log('[cron] 发布结果：', result.publish);
      } catch (err) {
        console.error('[cron] 执行失败：', err);
      } finally {
        running = false;
      }
    },
    { timezone: config.timezone }
  );

  console.log(`[cron] 已启动：${config.cron}（${config.timezone}）`);
}
