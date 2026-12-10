import cron from 'node-cron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/config.js';

const ROOT = path.resolve('.');
const LOG_FILE = path.join(ROOT, 'output', 'cron-images.log');
const EXPRESSIONS = ['30 9 * * *', '0 15 * * *']; // 每天 09:30、15:00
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

async function publishImages() {
  if (running) {
    log('上一轮任务未结束，本次跳过');
    return;
  }
  running = true;

  try {
    log('开始执行长图版发布');
    await runStep('scripts/run-once.js');
    await runStep('scripts/make-images.js');
    await runStep('scripts/publish-images.js');
    log('长图版发布完成');
  } catch (err) {
    log(`长图版发布失败：${err.message}`);
  } finally {
    running = false;
  }
}

if (process.argv.includes('--now')) {
  await publishImages();
  process.exit(0);
}

for (const expression of EXPRESSIONS) {
  if (!cron.validate(expression)) {
    console.error(`无效的 cron 表达式：${expression}`);
    continue;
  }
  cron.schedule(expression, publishImages, { timezone: TIMEZONE });
  log(`已注册定时任务：${expression}（${TIMEZONE}）`);
}

log('长图版定时发布已启动：每天 09:30、15:00');
