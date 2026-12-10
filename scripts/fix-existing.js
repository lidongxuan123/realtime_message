import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { config } from '../src/config.js';
import { loadLatest } from '../src/publish/export.js';
import { publishToBaijiahao } from '../src/publish/baijiahao.js';

const articleId = process.argv[2] || '1884198137422333596';
const EDIT_URL =
  `https://baijiahao.baidu.com/builder/rc/edit?type=news&is_from_cms=1&article_id=${articleId}`;

const context = await chromium.launchPersistentContext(config.profileDir, {
  headless: false,
  viewport: { width: 1440, height: 960 },
  locale: 'zh-CN',
  timezoneId: 'Asia/Shanghai',
  args: ['--disable-blink-features=AutomationControlled'],
});

const page = context.pages()[0] || (await context.newPage());
await page.goto(EDIT_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });

console.log('');
console.log('正在打开已发布文章的编辑页…');
console.log('如果显示登录页，请扫码（5 分钟内）');
console.log('');

const deadline = Date.now() + 5 * 60 * 1000;
let ready = false;

while (Date.now() < deadline) {
  await page.waitForTimeout(2000);
  if (/login|passport|signin|sso/i.test(page.url())) continue;
  const visible = await page
    .locator('#bjhNewsTitle [contenteditable="true"]')
    .first()
    .isVisible()
    .catch(() => false);
  if (visible) {
    ready = true;
    break;
  }
}

if (!ready) {
  console.error('编辑页未就绪');
  await context.close().catch(() => {});
  process.exit(1);
}

const latest = await loadLatest();
if (!latest) {
  console.error('没有可用的早报数据');
  await context.close().catch(() => {});
  process.exit(1);
}

const [html, text] = await Promise.all([
  fs.readFile(path.join(latest.dir, 'article.html'), 'utf8'),
  fs.readFile(path.join(latest.dir, 'article.txt'), 'utf8'),
]);

// 封面之前已经设置成功，这里不重复上传
const result = await publishToBaijiahao({
  title: latest.title,
  html,
  text,
  mode: 'publish',
  articleId,
  context,
  page,
  coverPath: null,
});

console.log('PUBLISH_RESULT', JSON.stringify(result, null, 2));

// 重新打开编辑页，确认正文已被替换为阅读端安全版
await page.goto(EDIT_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(10000);

let frame = null;
for (const f of page.frames()) {
  if (f === page.mainFrame()) continue;
  const editable = await f.evaluate(() => document.body && document.body.isContentEditable).catch(() => false);
  if (editable) {
    frame = f;
    break;
  }
}

const info = frame
  ? await frame.evaluate(() => {
      const ed = window.editor || window.parent.UE_V2?.instants?.ueditorInstant0;
      const content = ed && ed.getContent ? ed.getContent() : '';
      return {
        len: content.length,
        tables: (content.match(/<table/gi) || []).length,
        glance: content.includes('今日速览'),
        indices: content.includes('上证指数'),
        giants: content.includes('七大巨头'),
      };
    })
  : { error: '未找到正文编辑器' };

console.log('VERIFY', JSON.stringify(info));
await page.screenshot({ path: 'output/fix-existing.png' });

await context.close().catch(() => {});
process.exit(result.ok ? 0 : 1);
