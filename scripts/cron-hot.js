import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/config.js';

/**
 * 热点速递定时器：默认每 69 分钟（1.15 小时）执行一次。
 * 流程：抓热点 + 行情 → 选事件 → 生成封面/长图 → 发布百家号。
 *
 * node scripts/cron-hot.js           常驻，启动即跑一轮，之后每 69 分钟
 * node scripts/cron-hot.js --now     立即跑一轮后退出
 * node scripts/cron-hot.js --check   只打印配置
 * node scripts/cron-hot.js --no-initial  启动后等第一个间隔再跑
 */

const ROOT = path.resolve('.');
const LOG_FILE = path.join(ROOT, 'output', 'cron-hot.log');
const INTERVAL_MINUTES = Number(process.env.HOT_INTERVAL_MINUTES || 69);

if (!Number.isFinite(INTERVAL_MINUTES) || INTERVAL_MINUTES < 5) {
  console.error('HOT_INTERVAL_MINUTES 必须是不小于 5 的数字');
  process.exit(1);
}

const INTERVAL_MS = Math.round(INTERVAL_MINUTES * 60 * 1000);
const RUN_ON_START = process.env.HOT_RUN_ON_START !== 'false' && !process.argv.includes('--no-initial');
const TIMEZONE = config.timezone || 'Asia/Shanghai';
// 定时任务面向普通读者，必须包含「会产生什么影响」；format-2 / format-3 没有影响板块。
const IMPACT_FORMATS = ['format-1', 'full'];
const FORCED_FORMAT = String(process.env.HOT_FORMAT || '').trim();

// 发布目标：默认百家号；--toutiao 只发头条；--both 同时发百家号和头条
const TOUTIAO_ONLY = process.argv.includes('--toutiao');
const BOTH = process.argv.includes('--both');
const PUBLISH_ENABLED = process.env.HOT_PUBLISH !== 'false';
const PUBLISH_BAIJIAHAO = PUBLISH_ENABLED && !TOUTIAO_ONLY;
const PUBLISH_TOUTIAO = PUBLISH_ENABLED && (TOUTIAO_ONLY || BOTH);
const TOUTIAO_ARGS = ['--hot'];
// 定时任务默认无人值守，不等待头条页面的人工确认
if (process.env.HOT_TOUTIAO_NO_WAIT !== 'false') TOUTIAO_ARGS.push('--no-wait');

function publishTargetText() {
  if (!PUBLISH_ENABLED) return '关';
  const targets = [PUBLISH_BAIJIAHAO && '百家号', PUBLISH_TOUTIAO && '今日头条'].filter(Boolean);
  return targets.length ? targets.join('+') : '关';
}

function buildArgs() {
  if (FORCED_FORMAT) return [`--format=${FORCED_FORMAT}`];
  const format = IMPACT_FORMATS[Math.floor(Math.random() * IMPACT_FORMATS.length)];
  return [`--format=${format}`];
}

if (process.argv.includes('--check')) {
  console.log(
    JSON.stringify(
      {
        intervalMinutes: INTERVAL_MINUTES,
        intervalMs: INTERVAL_MS,
        runOnStart: RUN_ON_START,
        publish: PUBLISH_ENABLED,
        publishTargets: publishTargetText(),
        toutiaoNoWait: TOUTIAO_ARGS.includes('--no-wait'),
        timezone: TIMEZONE,
        format: FORCED_FORMAT || `random(${IMPACT_FORMATS.join(' / ')})`,
        minutesPerDay: Math.round((24 * 60) / INTERVAL_MINUTES),
      },
      null,
      2
    )
  );
  process.exit(0);
}

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  fs.appendFileSync(LOG_FILE, `${line}\n`, 'utf8');
  console.log(line);
}

function runStep(script, args = []) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...args], {
      cwd: ROOT,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (d) => process.stdout.write(d));
    child.stderr.on('data', (d) => process.stderr.write(d));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${script} 退出码 ${code}`));
    });
  });
}

let running = false;

function nextRunText() {
  return new Date(Date.now() + INTERVAL_MS).toLocaleString('zh-CN', {
    timeZone: TIMEZONE,
    hour12: false,
  });
}

async function runOnce() {
  if (running) {
    log('上一轮任务未结束，本次跳过');
    return false;
  }
  running = true;
  let ok = true;
  const started = Date.now();
  try {
    const buildArgsList = buildArgs();
    log(`开始生成热点速递（内容结构：${buildArgsList[0].replace('--format=', '')}）`);
    await runStep('scripts/hot-build.js', buildArgsList);
    log('热点速递生成完成');

    const failures = [];

    if (PUBLISH_BAIJIAHAO) {
      log('开始发布百家号');
      try {
        await runStep('scripts/hot-publish.js');
        log('百家号发布流程结束');
      } catch (err) {
        failures.push(`百家号：${err.message}`);
        log(`百家号发布失败：${err.message}`);
      }
    }

    if (PUBLISH_TOUTIAO) {
      log(
        `开始发布今日头条${TOUTIAO_ARGS.includes('--no-wait') ? '（不等待人工确认）' : ''}`
      );
      try {
        await runStep('scripts/publish-toutiao.js', TOUTIAO_ARGS);
        log('今日头条发布流程结束');
      } catch (err) {
        failures.push(`今日头条：${err.message}`);
        log(`今日头条发布失败：${err.message}`);
      }
    }

    if (!PUBLISH_BAIJIAHAO && !PUBLISH_TOUTIAO) {
      log('HOT_PUBLISH=false，跳过发布');
    }
    if (failures.length) {
      throw new Error(`发布未全部成功（${failures.join('；')}）`);
    }

    log(`本轮完成，耗时 ${Math.round((Date.now() - started) / 1000)} 秒`);
  } catch (err) {
    ok = false;
    log(`本轮失败：${err.message}`);
  } finally {
    running = false;
  }
  return ok;
}

function scheduleNext() {
  setTimeout(async () => {
    await runOnce();
    scheduleNext();
  }, INTERVAL_MS);
}

if (process.argv.includes('--now')) {
  const ok = await runOnce();
  process.exit(ok ? 0 : 1);
}

log(
  `热点速递定时器已启动：每 ${INTERVAL_MINUTES} 分钟（约 ${(INTERVAL_MINUTES / 60).toFixed(
    2
  )} 小时）一轮，时区 ${TIMEZONE}，发布=${publishTargetText()}，内容结构=${
    FORCED_FORMAT || `随机(${IMPACT_FORMATS.join('/')})`
  }`
);

if (FORCED_FORMAT && !IMPACT_FORMATS.includes(FORCED_FORMAT)) {
  log(`注意：HOT_FORMAT=${FORCED_FORMAT} 不含「会产生什么影响」板块，可能不满足完整分享要求`);
}

if (RUN_ON_START) {
  await runOnce();
} else {
  log('已跳过启动首轮（HOT_RUN_ON_START=false）');
}

log(`下一轮预计：${nextRunText()}`);
scheduleNext();
