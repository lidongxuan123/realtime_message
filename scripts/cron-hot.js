import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../src/config.js';
import {
  AGENT_ATTEMPTS,
  RETRY_ATTEMPTS,
  RETRY_DELAY_MS,
  sleep,
  topicCandidates,
} from '../src/lib/hot-retry.js';

/**
 * 热点速递定时器：默认间隔 = 80 分钟基准 + 随机(-20~20)分钟，即每轮 60~100 分钟。
 * 0:00-4:00 不发送：若下一次发送时间落在该时段，自动顺延到 4:00。
 * 流程：抓热点 + 行情 → 选事件 → 生成封面/长图 → 发布百家号。
 *
 * node scripts/cron-hot.js           常驻，启动即跑一轮，之后按随机间隔执行
 * node scripts/cron-hot.js --now     立即跑一轮后退出
 * node scripts/cron-hot.js --check   只打印配置
 * node scripts/cron-hot.js --no-initial  启动后等第一个间隔再跑
 */

const ROOT = path.resolve('.');
const LOG_FILE = path.join(ROOT, 'output', 'cron-hot.log');
const LATEST_FILE = path.join(ROOT, 'output', 'latest-hot.json');
const BASE_INTERVAL_MINUTES = Number(process.env.HOT_INTERVAL_MINUTES || 80);
const INTERVAL_JITTER_MINUTES = Number(process.env.HOT_INTERVAL_JITTER_MINUTES ?? 20);
const QUIET_START_HOUR = Number(process.env.HOT_QUIET_START_HOUR ?? 0);
const QUIET_END_HOUR = Number(process.env.HOT_QUIET_END_HOUR ?? 4);

if (!Number.isFinite(BASE_INTERVAL_MINUTES) || BASE_INTERVAL_MINUTES < 5) {
  console.error('HOT_INTERVAL_MINUTES 必须是不小于 5 的数字');
  process.exit(1);
}
if (!Number.isFinite(INTERVAL_JITTER_MINUTES) || INTERVAL_JITTER_MINUTES < 0) {
  console.error('HOT_INTERVAL_JITTER_MINUTES 必须是不小于 0 的数字');
  process.exit(1);
}
if (BASE_INTERVAL_MINUTES - INTERVAL_JITTER_MINUTES < 1) {
  console.error('HOT_INTERVAL_MINUTES - HOT_INTERVAL_JITTER_MINUTES 必须大于 0');
  process.exit(1);
}
if (
  !Number.isInteger(QUIET_START_HOUR) ||
  !Number.isInteger(QUIET_END_HOUR) ||
  QUIET_START_HOUR < 0 ||
  QUIET_END_HOUR > 24 ||
  QUIET_START_HOUR >= QUIET_END_HOUR
) {
  console.error('静默时段配置无效：需要 0 <= HOT_QUIET_START_HOUR < HOT_QUIET_END_HOUR <= 24');
  process.exit(1);
}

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

function buildArgs(excluded = new Set()) {
  const args = [];
  if (FORCED_FORMAT) args.push(`--format=${FORCED_FORMAT}`);
  else args.push(`--format=${IMPACT_FORMATS[Math.floor(Math.random() * IMPACT_FORMATS.length)]}`);
  // 上一轮失败的事件不再重复选中，强制换一条新热点
  for (const key of excluded) args.push(`--exclude-key=${key}`);
  return args;
}

async function latestEvent() {
  try {
    const latest = JSON.parse(await fs.promises.readFile(LATEST_FILE, 'utf8'));
    return {
      key: String(latest?.eventKey || '').trim(),
      title: String(latest?.eventTitle || latest?.title || '').trim(),
    };
  } catch {
    return { key: '', title: '' };
  }
}

if (process.argv.includes('--check')) {
  console.log(
    JSON.stringify(
      {
        baseIntervalMinutes: BASE_INTERVAL_MINUTES,
        jitterMinutes: INTERVAL_JITTER_MINUTES,
        intervalRangeMinutes: [
          BASE_INTERVAL_MINUTES - INTERVAL_JITTER_MINUTES,
          BASE_INTERVAL_MINUTES + INTERVAL_JITTER_MINUTES,
        ],
        quietHours: `${QUIET_START_HOUR}:00-${QUIET_END_HOUR}:00（不发送）`,
        runOnStart: RUN_ON_START,
        publish: PUBLISH_ENABLED,
        publishTargets: publishTargetText(),
        toutiaoNoWait: TOUTIAO_ARGS.includes('--no-wait'),
        retryAttempts: RETRY_ATTEMPTS,
        retryDelaySeconds: Math.round(RETRY_DELAY_MS / 1000),
        agentAttempts: AGENT_ATTEMPTS,
        timezone: TIMEZONE,
        format: FORCED_FORMAT || `random(${IMPACT_FORMATS.join(' / ')})`,
        avgMinutesPerDay: Math.round(((24 - (QUIET_END_HOUR - QUIET_START_HOUR)) * 60) / BASE_INTERVAL_MINUTES),
      },
      null,
      2
    )
  );
  process.exit(0);
}

// 取指定时刻在目标时区下的时/分/秒
function zonedTime(ms) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TIMEZONE,
    hourCycle: 'h23',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(ms));
  const pick = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
  return { hour: pick('hour'), minute: pick('minute'), second: pick('second') };
}

function isQuietTime(ms = Date.now()) {
  const hour = zonedTime(ms).hour;
  return hour >= QUIET_START_HOUR && hour < QUIET_END_HOUR;
}

// 当前处于静默时段时，距离静默结束（QUIET_END_HOUR 点整）还有多少毫秒
function msUntilQuietEnd(ms = Date.now()) {
  const { hour, minute, second } = zonedTime(ms);
  const msIntoSecond = ms % 1000;
  const remainingSeconds = QUIET_END_HOUR * 3600 - (hour * 3600 + minute * 60 + second);
  return Math.max(0, remainingSeconds * 1000 - msIntoSecond);
}

function formatTime(ms) {
  return new Date(ms).toLocaleString('zh-CN', { timeZone: TIMEZONE, hour12: false });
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

let lastFormatId = FORCED_FORMAT || 'format-1';

// 发布到指定平台；任一平台失败时在 error.failedTargets 上标出，供外层只重试失败项
async function publishRound({ baijiahao, toutiao }) {
  const failures = [];
  let baijiahaoFailed = false;
  let toutiaoFailed = false;

  if (baijiahao) {
    log('开始发布百家号');
    try {
      await runStep('scripts/hot-publish.js');
      log('百家号发布流程结束');
    } catch (err) {
      baijiahaoFailed = true;
      failures.push(`百家号：${err.message}`);
      log(`百家号发布失败：${err.message}`);
    }
  }

  if (toutiao) {
    log(`开始发布今日头条${TOUTIAO_ARGS.includes('--no-wait') ? '（不等待人工确认）' : ''}`);
    try {
      await runStep('scripts/publish-toutiao.js', TOUTIAO_ARGS);
      log('今日头条发布流程结束');
    } catch (err) {
      toutiaoFailed = true;
      failures.push(`今日头条：${err.message}`);
      log(`今日头条发布失败：${err.message}`);
    }
  }

  if (!baijiahao && !toutiao) {
    log('HOT_PUBLISH=false，跳过发布');
  }
  if (failures.length) {
    const err = new Error(`发布未全部成功（${failures.join('；')}）`);
    err.failedTargets = { baijiahao: baijiahaoFailed, toutiao: toutiaoFailed };
    throw err;
  }
}

// 一次尝试：生成一条新热点，再发布到指定平台
async function runRound(targets, excluded) {
  const buildArgsList = buildArgs(excluded);
  lastFormatId = buildArgsList[0].replace('--format=', '');
  log(`开始生成热点速递（内容结构：${lastFormatId}）`);

  try {
    await runStep('scripts/hot-build.js', buildArgsList);
  } catch (err) {
    err.buildFailed = true;
    throw err;
  }
  log('热点速递生成完成');

  // 本轮事件记入排除列表：重试时会换一条新热点
  const event = await latestEvent();
  if (event.key) excluded.add(event.key);

  try {
    await publishRound(targets);
  } catch (err) {
    err.event = event;
    throw err;
  }
  return event;
}

// 主线重试用尽后：用失败事件里提取的关键字做 agent 专题，最多再试 AGENT_ATTEMPTS 次
async function runAgentFallback({ titles, targets }) {
  if (AGENT_ATTEMPTS < 1) {
    log('HOT_AGENT_ATTEMPTS=0，跳过 agent 兜底');
    return false;
  }

  const topics = topicCandidates(titles);
  if (!topics.length) {
    log('主线重试已用尽，但没有可用于 agent 的关键字，跳过兜底');
    return false;
  }

  log(
    `主线 ${RETRY_ATTEMPTS} 次均失败，改用 agent 专题生成（最多 ${AGENT_ATTEMPTS} 次）：${topics.join(
      ' / '
    )}`
  );

  let current = { ...targets };
  for (let attempt = 1; attempt <= AGENT_ATTEMPTS; attempt++) {
    const topic = topics[(attempt - 1) % topics.length];
    log(`agent 第 ${attempt}/${AGENT_ATTEMPTS} 次：${topic}`);
    try {
      await runStep('scripts/hot-agent-topic.js', [
        `--topic=${topic}`,
        `--format=${lastFormatId}`,
        '--no-publish',
      ]);
      await publishRound(current);
      log(`agent 生成并发布成功：${topic}`);
      return true;
    } catch (err) {
      // 只有部分平台失败时，下次只重发失败的平台
      if (err.failedTargets) {
        current = {
          baijiahao: current.baijiahao && Boolean(err.failedTargets.baijiahao),
          toutiao: current.toutiao && Boolean(err.failedTargets.toutiao),
        };
      }
      log(`agent 第 ${attempt} 次失败：${err.message}`);
      if (attempt < AGENT_ATTEMPTS) await sleep(RETRY_DELAY_MS);
    }
  }
  return false;
}

async function runOnce() {
  if (running) {
    log('上一轮任务未结束，本次跳过');
    return false;
  }
  running = true;
  const started = Date.now();
  const excluded = new Set();
  const failedTitles = [];
  let targets = { baijiahao: PUBLISH_BAIJIAHAO, toutiao: PUBLISH_TOUTIAO };
  let lastError = null;

  try {
    for (let attempt = 1; attempt <= RETRY_ATTEMPTS; attempt++) {
      if (attempt > 1) {
        log(
          `第 ${attempt}/${RETRY_ATTEMPTS} 次尝试：重新获取一条新热点，重发${
            [targets.baijiahao && '百家号', targets.toutiao && '今日头条'].filter(Boolean).join('+') ||
            '（不发布）'
          }`
        );
      }

      try {
        await runRound(targets, excluded);
        log(`本轮完成，耗时 ${Math.round((Date.now() - started) / 1000)} 秒`);
        return true;
      } catch (err) {
        lastError = err;

        // 记录失败事件标题，主线用尽后用它提取 agent 关键字
        if (!err.buildFailed) {
          const event = err.event || (await latestEvent());
          if (event?.key) failedTitles.push(event.title || event.key);
        }

        // 生成失败时整轮重试；只有部分平台发布失败时，下次只重发失败平台
        if (err.failedTargets) {
          targets = {
            baijiahao: targets.baijiahao && Boolean(err.failedTargets.baijiahao),
            toutiao: targets.toutiao && Boolean(err.failedTargets.toutiao),
          };
        }

        if (attempt >= RETRY_ATTEMPTS) break;
        log(
          `本轮失败：${err.message}；${Math.round(RETRY_DELAY_MS / 1000)} 秒后换一条新热点重试`
        );
        await sleep(RETRY_DELAY_MS);
      }
    }

    // 主线重试用尽：改用 agent 专题兜底，完成后照常回到下一轮定时任务
    let agentTried = false;
    if (targets.baijiahao || targets.toutiao) {
      agentTried = AGENT_ATTEMPTS > 0 && topicCandidates(failedTitles).length > 0;
      const ok = await runAgentFallback({ titles: failedTitles, targets });
      if (ok) {
        log(`本轮完成（agent 兜底），耗时 ${Math.round((Date.now() - started) / 1000)} 秒`);
        return true;
      }
    }

    log(
      `本轮失败：${lastError?.message || '生成失败'}（主线 ${RETRY_ATTEMPTS} 次${
        agentTried ? `、agent ${AGENT_ATTEMPTS} 次` : ''
      }均未成功，等待下一轮）`
    );
    return false;
  } finally {
    running = false;
  }
}

// 计算下一次发送时间：基准间隔 + 随机偏移，落在静默时段则顺延到静默结束
function computeNextRun(from = Date.now()) {
  const offsetMinutes =
    INTERVAL_JITTER_MINUTES > 0
      ? Math.floor(Math.random() * (INTERVAL_JITTER_MINUTES * 2 + 1)) - INTERVAL_JITTER_MINUTES
      : 0;
  const intervalMinutes = BASE_INTERVAL_MINUTES + offsetMinutes;
  let nextAt = from + intervalMinutes * 60 * 1000;
  let pushedFromQuiet = false;
  if (isQuietTime(nextAt)) {
    nextAt += msUntilQuietEnd(nextAt);
    pushedFromQuiet = true;
  }
  return { nextAt, intervalMinutes, offsetMinutes, pushedFromQuiet };
}

function scheduleNext() {
  const plan = computeNextRun();
  log(
    `下一轮预计：${formatTime(plan.nextAt)}（基准 ${BASE_INTERVAL_MINUTES} 分钟，随机 ${
      plan.offsetMinutes >= 0 ? '+' : ''
    }${plan.offsetMinutes} 分钟，间隔 ${plan.intervalMinutes} 分钟${
      plan.pushedFromQuiet
        ? `；落在 ${QUIET_START_HOUR}:00-${QUIET_END_HOUR}:00 静默时段，顺延至 ${QUIET_END_HOUR}:00`
        : ''
    }）`
  );

  const tick = async () => {
    // 兜底：到点时若仍处于静默时段（如系统休眠后唤醒），直接顺延
    if (isQuietTime()) {
      const wait = msUntilQuietEnd();
      log(
        `当前处于 ${QUIET_START_HOUR}:00-${QUIET_END_HOUR}:00 静默时段，不发送，顺延至 ${formatTime(
          Date.now() + wait
        )}`
      );
      setTimeout(tick, Math.max(1000, wait));
      return;
    }
    await runOnce();
    scheduleNext();
  };

  setTimeout(tick, Math.max(0, plan.nextAt - Date.now()));
}

if (process.argv.includes('--now')) {
  const ok = await runOnce();
  process.exit(ok ? 0 : 1);
}

log(
  `热点速递定时器已启动：间隔 ${BASE_INTERVAL_MINUTES}±${INTERVAL_JITTER_MINUTES} 分钟（${
    BASE_INTERVAL_MINUTES - INTERVAL_JITTER_MINUTES
  }~${BASE_INTERVAL_MINUTES + INTERVAL_JITTER_MINUTES} 分钟），${QUIET_START_HOUR}:00-${
    QUIET_END_HOUR
  }:00 不发送，时区 ${TIMEZONE}，发布=${publishTargetText()}，内容结构=${
    FORCED_FORMAT || `随机(${IMPACT_FORMATS.join('/')})`
  }`
);

if (FORCED_FORMAT && !IMPACT_FORMATS.includes(FORCED_FORMAT)) {
  log(`注意：HOT_FORMAT=${FORCED_FORMAT} 不含「会产生什么影响」板块，可能不满足完整分享要求`);
}

if (RUN_ON_START) {
  if (isQuietTime()) {
    log(
      `当前处于 ${QUIET_START_HOUR}:00-${QUIET_END_HOUR}:00 静默时段，跳过启动首轮，等待 ${formatTime(
        Date.now() + msUntilQuietEnd()
      )}`
    );
  } else {
    await runOnce();
  }
} else {
  log('已跳过启动首轮（HOT_RUN_ON_START=false）');
}

scheduleNext();
