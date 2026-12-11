import cron from 'node-cron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/config.js';

const ROOT = path.resolve('.');
const LOG_FILE = path.join(ROOT, 'output', 'cron-us-images.log');
const EXPRESSIONS = ['0 7 * * *']; // 每天 07:00
const TIMEZONE = config.timezone || 'Asia/Shanghai';

if (process.argv.includes('--check')) {
  console.log(JSON.stringify({ expressions: EXPRESSIONS, timezone: TIMEZONE }, null, 2));
  process.exit(0);
}

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true });
  fs.appendFileSync(LOG_FILE, `${line}\n`, 'utf8');
  console.log(line);
}

function runStep(script) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], {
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

async function publishUs() {
  if (running) {
    log('上一轮美股任务未结束，本次跳过');
    return;
  }
  running = true;
  try {
    log('开始生成美股行情图片');
    await runStep('scripts/make-us-images.js');
    log('开始发布美股行情');
    await runStep('scripts/publish-us-images.js');
    log('美股行情发布完成');
  } catch (err) {
    log(`美股行情发布失败：${err.message}`);
  } finally {
    running = false;
  }
}

if (process.argv.includes('--now')) {
  await publishUs();
  process.exit(0);
}

for (const expression of EXPRESSIONS) {
  if (!cron.validate(expression)) {
    console.error(`无效的 cron 表达式：${expression}`);
    continue;
  }
  cron.schedule(expression, publishUs, { timezone: TIMEZONE });
  log(`已注册美股定时任务：${expression}（${TIMEZONE}）`);
}

log('美股行情定时发布已启动：每天 07:00');
