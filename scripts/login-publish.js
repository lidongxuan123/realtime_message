import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { config } from '../src/config.js';
import { loadLatest } from '../src/publish/export.js';
import { publishToBaijiahao, waitForSavedDraft } from '../src/publish/baijiahao.js';

const EDITOR_URL = 'https://baijiahao.baidu.com/builder/rc/edit?type=news&is_from_cms=1';

// 整个流程共用一个浏览器会话：扫码登录后直接发布，避免关闭重开导致登录态失效
const context = await chromium.launchPersistentContext(config.profileDir, {
  headless: false,
  viewport: { width: 1440, height: 960 },
  locale: 'zh-CN',
  timezoneId: 'Asia/Shanghai',
  args: ['--disable-blink-features=AutomationControlled'],
});

const page = context.pages()[0] || (await context.newPage());
await page.goto(EDITOR_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });

console.log('');
console.log('====================================================');
console.log(' 如果显示登录页，请用百家号 App 扫码');
console.log(' 登录成功后本窗口会自动继续发布，无需再操作');
console.log(' 最多等待 5 分钟');
console.log('====================================================');
console.log('');

const deadline = Date.now() + 5 * 60 * 1000;
let loggedIn = false;

while (Date.now() < deadline) {
  await page.waitForTimeout(2000);
  try {
    if (/login|passport|signin|sso/i.test(page.url())) continue;
    const visible = await page
      .locator('#bjhNewsTitle [contenteditable="true"]')
      .first()
      .isVisible()
      .catch(() => false);
    if (visible) {
      loggedIn = true;
      break;
    }
  } catch {
    /* 页面跳转中 */
  }
}

if (!loggedIn) {
  console.error('登录超时：5 分钟内未检测到编辑器');
  await context.close().catch(() => {});
  process.exit(1);
}

console.log('登录成功，开始自动发布…');

const latest = await loadLatest();
if (!latest) {
  console.error('还没有生成早报，请先运行：npm run generate');
  await context.close().catch(() => {});
  process.exit(1);
}

const [html, text] = await Promise.all([
  fs.readFile(path.join(latest.dir, 'article.html'), 'utf8'),
  fs.readFile(path.join(latest.dir, 'article.txt'), 'utf8'),
]);

const coverPath = path.join(latest.dir, 'cover.png');
let cover = null;
try {
  await fs.access(coverPath);
  cover = coverPath;
} catch {
  /* 没有封面就跳过 */
}

let result = await publishToBaijiahao({
  title: latest.title,
  html,
  text,
  mode: config.publishMode,
  coverPath: cover,
  context,
  page,
});

// 自动保存被风控拦截时，保持浏览器打开，让用户手动点保存
if (!result.ok) {
  console.log('');
  console.log('自动保存未生效，浏览器保持打开。');
  console.log('请在浏览器里手动点击「存草稿」或「发布」，最多等待 5 分钟…');
  const saved = await waitForSavedDraft(page, latest.title, 5 * 60 * 1000);
  result = { ...result, ok: saved, action: saved ? 'manual-saved' : 'manual-timeout' };
}

console.log(JSON.stringify({ title: latest.title, ...result }, null, 2));

await context.close().catch(() => {});
process.exit(result.ok ? 0 : 1);
