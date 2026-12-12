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
const PUBLISH = process.env.HOT_PUBLISH !== 'false';
const TIMEZONE = config.timezone || 'Asia/Shanghai';

if (process.argv.includes('--check')) {
  console.log(
    JSON.stringify(
      {
        intervalMinutes: INTERVAL_MINUTES,
        intervalMs: INTERVAL_MS,
        runOnStart: RUN_ON_START,
        publish: PUBLISH,
        timezone: TIMEZONE,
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
    log('开始生成热点速递');
    await runStep('scripts/hot-build.js');
    log('热点速递生成完成');

    if (PUBLISH) {
      log('开始发布百家号');
      await runStep('scripts/hot-publish.js');
      log('百家号发布流程结束');
    } else {
      log('HOT_PUBLISH=false，跳过发布');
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
  )} 小时）一轮，时区 ${TIMEZONE}，发布=${PUBLISH ? '开' : '关'}`
);

if (RUN_ON_START) {
  await runOnce();
} else {
  log('已跳过启动首轮（HOT_RUN_ON_START=false）');
}

log(`下一轮预计：${nextRunText()}`);
scheduleNext();
