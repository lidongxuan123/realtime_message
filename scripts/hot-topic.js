import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * 组合命令：按关键词生成热点内容，然后发布（或存草稿）。
 *
 * npm run hot:topic -- --keyword=抗量子和加密货币 --format=format-2
 * npm run hot:topic -- --keyword=黄仁勋 --draft
 *
 * 生成参数：--keyword、--format、--article-template、--cover-template
 * 发布参数：--draft、--dry-run、--no-wait、--article-id
 */

const ROOT = path.resolve('.');
const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(`
用法：
  npm run hot:topic -- --keyword=<关键词> [--format=format-1|format-2|format-3|full]
                        [--article-template=<ID>] [--cover-template=<ID>]
                        [--draft | --dry-run]

示例：
  npm run hot:topic -- --keyword=抗量子和加密货币 --format=format-2
  npm run hot:topic -- --keyword=黄仁勋
  npm run hot:topic -- --keyword=黄仁勋 --draft
`);
  process.exit(0);
}

const PUBLISH_FLAGS = new Set(['--draft', '--dry-run', '--no-wait', '--force']);

function splitArgs(argv) {
  const build = [];
  const publish = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (PUBLISH_FLAGS.has(arg)) {
      publish.push(arg);
      continue;
    }

    if (arg === '--article-id') {
      publish.push(arg, argv[++i]);
      continue;
    }

    if (arg.startsWith('--article-id=')) {
      publish.push(arg);
      continue;
    }

    // 其余参数（keyword / format / template）都交给 build
    build.push(arg);
  }

  return { build, publish };
}

const { build, publish } = splitArgs(args);

const AGENT_TOPIC_MAP = {
  抗量子加密对加密货币的影响: '抗量子加密对加密货币的影响',
  抗量子和加密货币: '抗量子加密对加密货币的影响',
  量子加密和加密货币: '抗量子加密对加密货币的影响',
  抗量子加密: '抗量子加密对加密货币的影响',
  量子加密: '抗量子加密对加密货币的影响',
};

const SIDE_ALIASES = {
  抗量子加密: ['抗量子加密', '抗量子', '后量子', '量子', 'quantum', 'post-quantum'],
  抗量子: ['抗量子', '后量子', '量子', 'quantum', 'post-quantum'],
  量子加密: ['量子加密', '量子', 'quantum'],
  量子: ['量子', 'quantum'],
  加密货币: ['加密货币', '加密', '比特币', '数字货币', 'crypto', 'bitcoin', 'blockchain'],
  加密: ['加密', '加密货币', '比特币', 'crypto', 'bitcoin', 'blockchain'],
  比特币: ['比特币', 'bitcoin', 'btc', '加密货币', 'crypto'],
  黄仁勋: ['黄仁勋', 'jensen huang', '英伟达', 'nvidia'],
  英伟达: ['英伟达', 'nvidia', '黄仁勋', 'jensen huang'],
};

function getKeyword(buildArgs) {
  const inline = buildArgs.find((arg) => arg.startsWith('--keyword='));
  if (inline) return inline.slice('--keyword='.length).trim();
  const index = buildArgs.indexOf('--keyword');
  return index >= 0 ? String(buildArgs[index + 1] || '').trim() : '';
}

function keywordSides(keyword) {
  return String(keyword || '')
    .split(/对|和|的影响|影响/)
    .map((side) => side.trim())
    .filter((side) => side.length >= 2);
}

function termsFor(side) {
  return SIDE_ALIASES[side] || [side];
}

async function checkLatest(keyword) {
  if (!keyword) return { ok: true, missing: [], sides: [] };

  const latest = JSON.parse(
    await fs.readFile(path.join(ROOT, 'output', 'latest-hot.json'), 'utf8')
  );
  const data = JSON.parse(await fs.readFile(path.join(latest.dir, 'data.json'), 'utf8'));

  if (data.agentReview) {
    return {
      ok: data.agentReview.ok !== false,
      missing: data.agentReview.missing || [],
      issues: data.agentReview.issues || [],
      sides: keywordSides(keyword),
    };
  }

  const event = data.event || {};
  const text = `${event.title || ''} ${event.titleZh || ''} ${event.summary || ''} ${
    event.summaryZh || ''
  }`.toLowerCase();

  const sides = keywordSides(keyword);
  const missing = sides.filter(
    (side) => !termsFor(side).some((term) => text.includes(term.toLowerCase()))
  );
  return { ok: missing.length === 0, missing, sides };
}

function agentTopicFor(keyword) {
  if (AGENT_TOPIC_MAP[keyword]) return AGENT_TOPIC_MAP[keyword];
  if (/抗量子|量子/.test(keyword) && /加密|加密货币|crypto/i.test(keyword)) {
    return '抗量子加密对加密货币的影响';
  }
  return '';
}

function withoutKeyword(buildArgs) {
  const out = [];
  for (let i = 0; i < buildArgs.length; i++) {
    const arg = buildArgs[i];
    if (arg === '--keyword') {
      i++;
      continue;
    }
    if (arg.startsWith('--keyword=')) continue;
    out.push(arg);
  }
  return out;
}

function agentArgsFor(topic, publishArgs) {
  const agentArgs = [`--topic=${topic}`, '--format=format-1'];
  if (publishArgs.includes('--draft')) agentArgs.push('--draft');
  if (publishArgs.includes('--dry-run')) agentArgs.push('--no-publish');
  return agentArgs;
}

async function runAgent(topic, publishArgs) {
  console.log(`[hot:topic] 改用 agent 生成专题：${topic}（包含影响分析，自动使用 format-1）`);
  await runStep('scripts/hot-agent-topic.js', agentArgsFor(topic, publishArgs));
  console.log('[hot:topic] 完成（agent 专题）');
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
  const keyword = getKeyword(build);

  console.log(
    `[hot:topic] 生成参数：${build.length ? build.join(' ') : '(默认：自动选最热一条)'}`
  );

  const agentTopic = agentTopicFor(keyword);
  let buildFailed = false;
  try {
    await runStep('scripts/hot-build.js', build);
  } catch (err) {
    buildFailed = true;
    console.warn(`[hot:topic] 生成失败：${err.message}`);
  }

  if (buildFailed) {
    if (agentTopic) {
      await runAgent(agentTopic, publish);
      return;
    }
    throw new Error('生成失败，且没有可用的 agent 预置专题');
  }

  const check = await checkLatest(keyword);
  if (keyword && !check.ok) {
    const reason = check.issues?.length
      ? check.issues.join('；')
      : `生成内容没有覆盖「${check.missing.join('、') || keyword}」`;
    console.warn(`[hot:topic] 内容校验未通过：${reason}`);

    if (agentTopic) {
      await runAgent(agentTopic, publish);
      return;
    }

    console.log('[hot:topic] 没有 agent 预置专题，尝试去掉关键词重新生成一次…');
    await runStep('scripts/hot-build.js', withoutKeyword(build));
    const retry = await checkLatest(keyword);
    if (!retry.ok) {
      throw new Error(
        `重新生成后内容仍与关键词不匹配（${(retry.issues || retry.missing || []).join(
          '；'
        )}），已阻止发布；可换关键词或使用 npm run hot:agent -- --topic=...`
      );
    }
    console.log('[hot:topic] 重新生成通过校验，继续发布');
  }

  console.log(
    `[hot:topic] 发布参数：${publish.length ? publish.join(' ') : '(直接发布到百家号)'}`
  );
  await runStep('scripts/hot-publish.js', publish);

  console.log('[hot:topic] 完成');
}

main().catch((err) => {
  console.error('[hot:topic] 失败：', err.message);
  process.exit(1);
});
