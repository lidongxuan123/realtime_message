import fs from 'node:fs';
import path from 'node:path';
import { spawn, execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * cron:hot 后台常驻管理器（Windows 友好）。
 *
 * 用法（在项目根目录）：
 *   node cron-hot-daemon.js start            后台启动，启动即跑一轮，每天 5:00 开始，间隔 150±20 分钟一轮（0-5 点不发送），并按固定时间生成行情分析
 *   node cron-hot-daemon.js start --both     后台启动，同时发百家号和今日头条
 *   node cron-hot-daemon.js start --toutiao  后台启动，只发今日头条
 *   node cron-hot-daemon.js start --no-initial  启动后等第一个间隔再跑
 *   node cron-hot-daemon.js start --now      只跑一轮后退出（不常驻）
 *   node cron-hot-daemon.js stop             停止（含子进程）
 *   node cron-hot-daemon.js restart          重启
 *   node cron-hot-daemon.js status           查看运行状态
 *   node cron-hot-daemon.js logs [-f]        查看日志，-f 持续跟踪
 *
 * 等价 npm 命令：cron:hot:bg / cron:hot:stop / cron:hot:status / cron:hot:logs
 */

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const OUTPUT_DIR = path.join(ROOT, 'output');
const PID_FILE = path.join(OUTPUT_DIR, 'cron-hot.daemon.json');
const LOG_FILE = path.join(OUTPUT_DIR, 'cron-hot.out.log');
const SCRIPT = path.join(ROOT, 'scripts', 'cron-hot.js');
const IS_WINDOWS = process.platform === 'win32';

const [, , command = 'status', ...rest] = process.argv;

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

function readState() {
  try {
    return JSON.parse(fs.readFileSync(PID_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err.code === 'EPERM';
  }
}

function commandLineOf(pid) {
  if (!IS_WINDOWS) {
    try {
      return fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8').replace(/\0/g, ' ').trim();
    } catch {
      return '';
    }
  }
  try {
    return execSync(
      `powershell -NoProfile -Command "(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine"`,
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 8000 }
    ).trim();
  } catch {
    return '';
  }
}

// PID 可能被系统复用：能读到命令行时，确认确实是本项目的 cron-hot.js。
function isRunning(state = readState()) {
  if (!state?.pid) return false;
  if (!isAlive(state.pid)) return false;
  const cmd = commandLineOf(state.pid);
  if (cmd && !/cron-hot\.js/.test(cmd)) return false;
  return true;
}

function removeState() {
  try {
    fs.unlinkSync(PID_FILE);
  } catch {
    // ignore
  }
}

function nowText() {
  return new Date().toLocaleString('zh-CN', { hour12: false });
}

function durationText(fromIso) {
  const ms = Date.now() - new Date(fromIso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return '未知';
  const minutes = Math.floor(ms / 60000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  return [days ? `${days}天` : '', hours ? `${hours}小时` : '', `${mins}分钟`]
    .filter(Boolean)
    .join('');
}

function tailLines(file, count) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const size = fs.fstatSync(fd).size;
    const start = Math.max(0, size - 64 * 1024);
    const buf = Buffer.alloc(size - start);
    fs.readSync(fd, buf, 0, buf.length, start);
    const lines = buf.toString('utf8').split(/\r?\n/);
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    return lines.slice(-count);
  } catch {
    return [];
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function start() {
  const forward = [];
  for (const arg of ['--now', '--no-initial', '--both', '--toutiao']) {
    const flag = rest.find((a) => a === arg || a.startsWith(`${arg}=`));
    if (flag) forward.push(flag);
  }

  const state = readState();
  if (isRunning(state)) {
    console.log(`cron:hot 已在后台运行，PID=${state.pid}（启动于 ${state.startedAt}）`);
    console.log('如需重启：node cron-hot-daemon.js restart');
    return 0;
  }
  removeState();

  const out = fs.openSync(LOG_FILE, 'a');
  const child = spawn(process.execPath, [SCRIPT, ...forward], {
    cwd: ROOT,
    env: process.env,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', out, out],
  });

  const onError = (err) => {
    console.error(`启动失败：${err.message}`);
    fs.closeSync(out);
    process.exitCode = 1;
  };
  child.once('error', onError);

  child.once('spawn', () => {
    child.unref();
    fs.closeSync(out);
    const state = {
      pid: child.pid,
      startedAt: new Date().toISOString(),
      args: forward,
      log: LOG_FILE,
    };
    fs.writeFileSync(PID_FILE, JSON.stringify(state, null, 2), 'utf8');
    console.log('cron:hot 已在后台启动');
    console.log(`  PID:      ${child.pid}`);
    console.log(`  启动参数: ${forward.length ? forward.join(' ') : '（默认）'}`);
    console.log(`  日志:     ${LOG_FILE}`);
    console.log(`  状态:     node cron-hot-daemon.js status`);
    console.log(`  停止:     node cron-hot-daemon.js stop`);
  });

  // 给 spawn 事件一点时间，让启动失败能立即反馈
  const persistent = !forward.includes('--now');
  return new Promise((resolve) => {
    setTimeout(() => {
      if (persistent && !isAlive(child.pid)) {
        removeState();
        console.error('cron:hot 启动后立即退出，最近日志：');
        for (const line of tailLines(LOG_FILE, 10)) console.error(`  ${line}`);
        process.exitCode = 1;
      }
      resolve();
    }, 3000);
  });
}

function stop() {
  const state = readState();
  if (!state?.pid) {
    console.log('cron:hot 未在后台运行（没有 PID 记录）');
    return 0;
  }
  if (!isAlive(state.pid)) {
    removeState();
    console.log(`cron:hot 已不在运行（清理了过期 PID ${state.pid}）`);
    return 0;
  }

  try {
    if (IS_WINDOWS) {
      execSync(`taskkill /PID ${state.pid} /T /F`, { stdio: 'ignore' });
    } else {
      process.kill(state.pid, 'SIGTERM');
    }
    removeState();
    console.log(`cron:hot 已停止（PID=${state.pid}）`);
    return 0;
  } catch (err) {
    console.error(`停止失败：${err.message}`);
    if (!isAlive(state.pid)) removeState();
    return 1;
  }
}

function status() {
  const state = readState();
  if (!state?.pid) {
    console.log('cron:hot：未运行（没有 PID 记录）');
    console.log('启动：node cron-hot-daemon.js start');
    return 0;
  }
  if (!isRunning(state)) {
    console.log(`cron:hot：未运行（PID ${state.pid} 已失效，清理记录）`);
    removeState();
    return 0;
  }
  console.log('cron:hot：运行中');
  console.log(`  PID:       ${state.pid}`);
  console.log(`  启动于:     ${new Date(state.startedAt).toLocaleString('zh-CN', { hour12: false })}`);
  console.log(`  已运行:     ${durationText(state.startedAt)}`);
  console.log(`  启动参数:   ${state.args?.join(' ') || '（默认）'}`);
  console.log(`  日志文件:   ${LOG_FILE}`);
  const tail = tailLines(LOG_FILE, 3);
  if (tail.length) {
    console.log('  最近日志:');
    for (const line of tail) console.log(`    ${line}`);
  }
  return 0;
}

function logs() {
  if (!fs.existsSync(LOG_FILE)) {
    console.log(`日志文件还不存在：${LOG_FILE}`);
    return 0;
  }

  const follow = rest.includes('-f') || rest.includes('--follow');
  const lines = tailLines(LOG_FILE, follow ? 30 : 120);
  if (!lines.length) {
    console.log('日志为空');
  } else {
    console.log(lines.join('\n'));
  }
  if (!follow) return 0;

  console.log('\n--- 持续跟踪中，Ctrl+C 退出 ---');
  let offset = fs.statSync(LOG_FILE).size;
  setInterval(() => {
    let stat;
    try {
      stat = fs.statSync(LOG_FILE);
    } catch {
      return;
    }
    if (stat.size <= offset) return;
    const fd = fs.openSync(LOG_FILE, 'r');
    try {
      const len = stat.size - offset;
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, offset);
      process.stdout.write(buf.toString('utf8'));
      offset = stat.size;
    } finally {
      fs.closeSync(fd);
    }
  }, 1000);
  return new Promise(() => {});
}

function usage() {
  console.log(`用法：node cron-hot-daemon.js <start|stop|restart|status|logs> [参数]

  start [--now|--no-initial|--both|--toutiao]   后台启动常驻定时器
  stop                         停止定时器及其子进程
  restart                      重启
  status                       查看 PID、运行时长和最近日志
  logs [-f]                    查看日志，-f 持续跟踪`);
  return 0;
}

async function main() {
  switch (command) {
    case 'start':
      return start();
    case 'stop':
      return stop();
    case 'restart':
      stop();
      return start();
    case 'status':
      return status();
    case 'logs':
      return logs();
    case 'help':
    case '-h':
    case '--help':
      return usage();
    default:
      console.error(`未知命令：${command}`);
      return usage() || 1;
  }
}

Promise.resolve(await main()).then((code) => {
  if (typeof code === 'number') process.exitCode = code;
});
