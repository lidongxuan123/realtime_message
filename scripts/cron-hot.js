import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import cron from 'node-cron';
import { config } from '../src/config.js';
import { REPORT_TASKS, findReportTask } from '../src/reports/presets.js';
import { getMarketSessionStatus } from '../src/lib/trading-calendar.js';
import {
  AGENT_ATTEMPTS,
  RETRY_ATTEMPTS,
  RETRY_DELAY_MS,
  sleep,
  topicCandidates,
} from '../src/lib/hot-retry.js';

/**
 * 热点速递 + 定时行情分析定时器：
 * - 每天 05:00 开始执行，基准间隔 150 分钟 + 随机(-20~20)分钟，即每轮 130~170 分钟；
 *   0:00-5:00 不发送，落在该时段的任务自动顺延到 05:00（即每天第一轮在 5 点）。
 * - 另外在固定时间生成行情分析：05:00 美股收市复盘、09:50 A股早盘、11:30 A股午盘、
 *   15:10 A股收盘、22:40 美股开盘（见 src/reports/presets.js）。
 * 流程：抓热点 + 行情 → 选事件 → 生成封面/长图 → 发布百家号。
 *
 * node scripts/cron-hot.js           常驻，启动即跑一轮，之后按随机间隔执行
 * node scripts/cron-hot.js --now     立即跑一轮后退出
 * node scripts/cron-hot.js --report=us-close  立即生成一篇定时分析后退出
 * node scripts/cron-hot.js --check   只打印配置
 * node scripts/cron-hot.js --no-initial  启动后等第一个间隔再跑
 */

const ROOT = path.resolve('.');
const LOG_FILE = path.join(ROOT, 'output', 'cron-hot.log');
const LATEST_FILE = path.join(ROOT, 'output', 'latest-hot.json');
const BASE_INTERVAL_MINUTES = Number(process.env.HOT_INTERVAL_MINUTES || 150);
const INTERVAL_JITTER_MINUTES = Number(process.env.HOT_INTERVAL_JITTER_MINUTES ?? 20);
const QUIET_START_HOUR = Number(process.env.HOT_QUIET_START_HOUR ?? 0);
const QUIET_END_HOUR = Number(process.env.HOT_QUIET_END_HOUR ?? 5);
const REPORTS_ENABLED = process.env.REPORT_ENABLED !== 'false';
// 热点速递轮次与固定行情分析时间点之间至少间隔的分钟数（默认 30 分钟）
const REPORT_AVOID_MINUTES = Number(process.env.REPORT_AVOID_MINUTES ?? 30);
const REPORT_MINUTES = REPORT_TASKS.map((task) => {
  const [min, hour] = String(task.cron || '').trim().split(/\s+/);
  const m = Number(min);
  const h = Number(hour);
  return Number.isInteger(m) && Number.isInteger(h) && m >= 0 && m < 60 && h >= 0 && h < 24
    ? h * 60 + m
    : null;
}).filter((value) => value !== null);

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
if (!Number.isFinite(REPORT_AVOID_MINUTES) || REPORT_AVOID_MINUTES < 0) {
  console.error('REPORT_AVOID_MINUTES 必须是不小于 0 的数字');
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
        reportsEnabled: REPORTS_ENABLED,
        reportTasks: REPORT_TASKS.map((task) => ({
          id: task.id,
          name: task.name,
          cron: task.cron,
          schedule: task.scheduleText,
        })),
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

function reportTimeLabel(minuteOfDay) {
  const h = String(Math.floor(minuteOfDay / 60)).padStart(2, '0');
  const m = String(minuteOfDay % 60).padStart(2, '0');
  return `${h}:${m}`;
}

// 距离最近的固定行情分析时间点（前后 REPORT_AVOID_MINUTES 分钟内）则顺延到该时间点之后
function shiftAwayFromReports(ms) {
  if (!REPORTS_ENABLED || REPORT_AVOID_MINUTES <= 0 || !REPORT_MINUTES.length) {
    return { nextAt: ms, moved: false, reportTime: '' };
  }
  let candidate = ms;
  let moved = false;
  let reportTime = '';
  for (let guard = 0; guard < REPORT_MINUTES.length + 2; guard++) {
    const { hour, minute, second } = zonedTime(candidate);
    const local = hour * 60 + minute;
    let nearest = null;
    for (const reportMinute of REPORT_MINUTES) {
      let diff = local - reportMinute;
      if (diff > 720) diff -= 1440;
      if (diff < -720) diff += 1440;
      if (
        Math.abs(diff) < REPORT_AVOID_MINUTES &&
        (!nearest || Math.abs(diff) < Math.abs(nearest.diff))
      ) {
        nearest = { reportMinute, diff };
      }
    }
    if (!nearest) return { nextAt: candidate, moved, reportTime };
    if (!moved) reportTime = reportTimeLabel(nearest.reportMinute);
    moved = true;
    const targetMinute = (nearest.reportMinute + REPORT_AVOID_MINUTES) % 1440;
    const deltaMinutes = (targetMinute - local + 1440) % 1440 || 1440;
    const msIntoSecond = second * 1000 + (candidate % 1000);
    candidate = candidate - msIntoSecond + deltaMinutes * 60 * 1000;
  }
  return { nextAt: candidate, moved, reportTime };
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
let reportRunning = false;

function reportPublishArgs() {
  if (!PUBLISH_ENABLED) return ['--no-publish'];
  if (TOUTIAO_ONLY) return ['--toutiao'];
  if (BOTH) return ['--both'];
  return [];
}

// 固定时间生成行情分析：与热点任务互斥执行，避免两个浏览器同时发布互相干扰。
// 遇到周末/法定节假日休市时，改为发布一篇热点速递（可用 REPORT_HOLIDAY_FALLBACK=false 关闭）。
async function runReportTask(task) {
  if (reportRunning) {
    log(`定时分析任务进行中，跳过：${task.label}`);
    return;
  }
  reportRunning = true;
  const started = Date.now();
  try {
    if (running) {
      log(`${task.label}：等待当前热点任务结束后执行`);
      while (running) await sleep(2000);
    }

    const session = await getMarketSessionStatus(task, { now: Date.now() });
    if (!session.trading) {
      if (process.env.REPORT_HOLIDAY_FALLBACK === 'false') {
        log(`${task.label}：${session.reason}，跳过定时分析`);
        return;
      }
      log(`${task.label}：${session.reason}，改为发布热点速递`);
      const ok = await runOnce();
      log(
        ok
          ? `热点速递兜底完成（替代 ${task.label}），耗时 ${Math.round((Date.now() - started) / 1000)} 秒`
          : `热点速递兜底失败（替代 ${task.label}），等待下一轮`
      );
      return;
    }

    log(`开始定时分析：${task.label}（${task.id}，${session.reason}）`);
    await runStep('scripts/scheduled-report.js', [`--type=${task.id}`, ...reportPublishArgs()]);
    log(`定时分析完成：${task.label}，耗时 ${Math.round((Date.now() - started) / 1000)} 秒`);
  } catch (err) {
    log(`定时分析失败：${task.label}：${err.message}`);
  } finally {
    reportRunning = false;
  }
}

function registerReportTasks() {
  if (!REPORTS_ENABLED) {
    log('定时行情分析已关闭（REPORT_ENABLED=false）');
    return;
  }
  for (const task of REPORT_TASKS) {
    if (!cron.validate(task.cron)) {
      log(`定时分析「${task.label}」cron 无效：${task.cron}，已跳过`);
      continue;
    }
    cron.schedule(
      task.cron,
      () => {
        void runReportTask(task);
      },
      { timezone: TIMEZONE }
    );
    log(`已注册定时分析：${task.label}（${task.scheduleText}，cron=${task.cron}）`);
  }
}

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

// 计算下一次发送时间：基准间隔 + 随机偏移；
// 落在静默时段顺延到静默结束；落在固定行情分析时间点前后 REPORT_AVOID_MINUTES 分钟内则顺延避让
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
  const avoided = shiftAwayFromReports(nextAt);
  nextAt = avoided.nextAt;
  if (isQuietTime(nextAt)) {
    nextAt += msUntilQuietEnd(nextAt);
    pushedFromQuiet = true;
  }
  return {
    nextAt,
    intervalMinutes,
    offsetMinutes,
    pushedFromQuiet,
    pushedFromReport: avoided.moved,
    avoidedReportTime: avoided.reportTime,
  };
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
    }${
      plan.pushedFromReport
        ? `；避开 ${plan.avoidedReportTime} 定时分析，至少间隔 ${REPORT_AVOID_MINUTES} 分钟`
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
    // 兜底：唤醒时若靠近定时分析时间点，避让到安全时间后再执行
    const safe = shiftAwayFromReports(Date.now());
    if (safe.moved && safe.nextAt - Date.now() > 1000) {
      log(
        `当前靠近 ${safe.reportTime || '定时分析'} 时间点，热点任务至少间隔 ${REPORT_AVOID_MINUTES} 分钟，顺延至 ${formatTime(
          safe.nextAt
        )}`
      );
      setTimeout(tick, Math.max(1000, safe.nextAt - Date.now()));
      return;
    }
    while (reportRunning) await sleep(2000);
    await runOnce();
    scheduleNext();
  };

  setTimeout(tick, Math.max(0, plan.nextAt - Date.now()));
}

const planAtArg = process.argv.find((arg) => arg.startsWith('--plan-at='));
if (process.argv.includes('--plan') || planAtArg) {
  const from = planAtArg ? Date.parse(planAtArg.slice('--plan-at='.length)) : Date.now();
  const plan = computeNextRun(Number.isFinite(from) ? from : Date.now());
  console.log(
    JSON.stringify(
      {
        from: formatTime(Number.isFinite(from) ? from : Date.now()),
        nextRun: formatTime(plan.nextAt),
        intervalMinutes: plan.intervalMinutes,
        pushedFromQuiet: plan.pushedFromQuiet,
        pushedFromReport: plan.pushedFromReport,
        avoidedReportTime: plan.avoidedReportTime,
        reportAvoidMinutes: REPORT_AVOID_MINUTES,
        reportTimes: REPORT_MINUTES.map(reportTimeLabel),
      },
      null,
      2
    )
  );
  process.exit(0);
}

if (process.argv.includes('--now')) {
  const ok = await runOnce();
  process.exit(ok ? 0 : 1);
}

const reportArg = process.argv.find((arg) => arg.startsWith('--report='));
if (reportArg) {
  const reportId = reportArg.slice('--report='.length).trim();
  const reportTask = findReportTask(reportId);
  if (!reportTask) {
    console.error(`未知报告类型：${reportId || '(空)'}，可选：${REPORT_TASKS.map((t) => t.id).join(' / ')}`);
    process.exit(1);
  }
  try {
    const extra = ['--no-publish', '--draft', '--force', '--toutiao', '--both'].filter((flag) =>
      process.argv.includes(flag)
    );
    await runStep('scripts/scheduled-report.js', [`--type=${reportTask.id}`, ...reportPublishArgs(), ...extra]);
    process.exit(0);
  } catch (err) {
    console.error(`定时分析失败：${err.message}`);
    process.exit(1);
  }
}

log(
  `热点速递定时器已启动：间隔 ${BASE_INTERVAL_MINUTES}±${INTERVAL_JITTER_MINUTES} 分钟（${
    BASE_INTERVAL_MINUTES - INTERVAL_JITTER_MINUTES
  }~${BASE_INTERVAL_MINUTES + INTERVAL_JITTER_MINUTES} 分钟），${QUIET_START_HOUR}:00-${
    QUIET_END_HOUR
  }:00 不发送，与固定分析时间点至少间隔 ${REPORT_AVOID_MINUTES} 分钟，时区 ${TIMEZONE}，发布=${publishTargetText()}，内容结构=${
    FORCED_FORMAT || `随机(${IMPACT_FORMATS.join('/')})`
  }`
);

if (FORCED_FORMAT && !IMPACT_FORMATS.includes(FORCED_FORMAT)) {
  log(`注意：HOT_FORMAT=${FORCED_FORMAT} 不含「会产生什么影响」板块，可能不满足完整分享要求`);
}

registerReportTasks();

let initialDeferred = false;
if (RUN_ON_START) {
  if (isQuietTime()) {
    log(
      `当前处于 ${QUIET_START_HOUR}:00-${QUIET_END_HOUR}:00 静默时段，跳过启动首轮，等待 ${formatTime(
        Date.now() + msUntilQuietEnd()
      )}`
    );
  } else {
    const safe = shiftAwayFromReports(Date.now());
    if (safe.moved) {
      initialDeferred = true;
      const wait = Math.max(1000, safe.nextAt - Date.now());
      log(
        `当前靠近 ${safe.reportTime || '定时分析'} 时间点，启动首轮至少间隔 ${REPORT_AVOID_MINUTES} 分钟，顺延至 ${formatTime(
          safe.nextAt
        )}`
      );
      setTimeout(async () => {
        while (reportRunning) await sleep(2000);
        await runOnce();
        scheduleNext();
      }, wait);
    } else {
      await runOnce();
    }
  }
} else {
  log('已跳过启动首轮（HOT_RUN_ON_START=false）');
}

if (!initialDeferred) scheduleNext();
