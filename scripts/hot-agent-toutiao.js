import { spawn } from 'node:child_process';
import path from 'node:path';

/**
 * agent 专题 → 今日头条 一条命令：
 * 1. 生成 agent 专题内容（不发百家号）
 * 2. 把 latest-hot.json 指向的内容发布到今日头条
 *
 * npm run hot:agent:toutiao -- --topic=抗量子加密对加密货币的影响
 * npm run hot:agent:toutiao -- --topic=抗量子加密对加密货币的影响 --no-wait
 */

const ROOT = path.resolve('.');
const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(`
用法：
  npm run hot:agent:toutiao -- --topic=<专题> [--format=format-1] [--no-wait]

示例：
  npm run hot:agent:toutiao -- --topic=抗量子加密对加密货币的影响
  npm run hot:agent:toutiao -- --topic=抗量子加密对加密货币的影响 --no-wait
`);
  process.exit(0);
}

const topicIndex = args.indexOf('--topic');
const topic =
  (args.find((arg) => arg.startsWith('--topic=')) || '').slice('--topic='.length).trim() ||
  (topicIndex >= 0 ? String(args[topicIndex + 1] || '').trim() : '');

if (!topic) {
  console.error('[hot:agent:toutiao] 请用 --topic=... 指定专题');
  process.exit(1);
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

async function main() {
  const agentArgs = args
    .filter((arg) => arg !== '--no-wait')
    .filter((arg) => arg !== '--no-publish')
    .filter((arg) => arg !== '--draft');
  if (!agentArgs.includes('--no-publish')) agentArgs.push('--no-publish');

  console.log(`[hot:agent:toutiao] 生成专题：${topic}`);
  await runStep('scripts/hot-agent-topic.js', agentArgs);

  const toutiaoArgs = ['--hot'];
  if (args.includes('--no-wait')) toutiaoArgs.push('--no-wait');
  if (args.includes('--force')) toutiaoArgs.push('--force');

  console.log('[hot:agent:toutiao] 发布到今日头条');
  await runStep('scripts/publish-toutiao.js', toutiaoArgs);

  console.log('[hot:agent:toutiao] 完成');
}

main().catch((err) => {
  console.error('[hot:agent:toutiao] 失败：', err.message);
  process.exit(1);
});
