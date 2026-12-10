import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { config } from '../src/config.js';
import { loadLatest } from '../src/publish/export.js';
import { setCover } from '../src/publish/baijiahao.js';

const articleId = process.argv[2] || '1884199188158844942';
const EDIT_URL =
  `https://baijiahao.baidu.com/builder/rc/edit?type=news&is_from_cms=1&article_id=${articleId}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stamp = new Date().toISOString().replace(/[:.]/g, '-');

const latest = await loadLatest();
if (!latest) {
  console.error('还没有生成早报');
  process.exit(1);
}
const coverPath = path.join(latest.dir, 'cover.png');

const context = await chromium.launchPersistentContext(config.profileDir, {
  headless: false,
  viewport: { width: 1440, height: 1000 },
  locale: 'zh-CN',
  timezoneId: 'Asia/Shanghai',
  args: ['--disable-blink-features=AutomationControlled'],
});

const page = context.pages()[0] || (await context.newPage());
await page.goto(EDIT_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });

console.log('打开文章编辑页，如显示登录页请扫码（5 分钟）…');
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

const coverOk = await setCover(page, coverPath, stamp);
console.log('封面设置：', coverOk ? '成功' : '未完成');
await page.screenshot({ path: `output/update-cover-${stamp}.png` });

let publishBtn = page.locator('button[data-testid="publish-btn"]').first();
if (!(await publishBtn.count())) {
  publishBtn = page.getByRole('button', { name: /发布|更新/ }).last();
}
if (!(await publishBtn.count())) {
  console.error('未找到发布按钮');
  await context.close().catch(() => {});
  process.exit(1);
}

await publishBtn.click({ timeout: 15000 }).catch((err) => console.error('发布点击失败', err.message));
await sleep(2000);

const confirm = page
  .locator('.cheetah-modal-wrap button')
  .filter({ hasText: /发布|确定|确认/ })
  .last();
if (await confirm.count()) {
  await confirm.click({ timeout: 8000 }).catch(() => {});
}
await sleep(6000);
await page.screenshot({ path: `output/update-cover-${stamp}-published.png` });

const result = await page
  .evaluate(async () => {
    const res = await fetch(
      '/pcui/article/lists?currentPage=1&pageSize=20&search=&type=&collection=' +
        '&startDate=&endDate=&clearBeforeFetch=true&dynamic=',
      { credentials: 'include' }
    );
    return await res.json();
  })
  .catch(() => null);

const hit = (result?.data?.list || []).find((x) => String(x.title || '').includes('长图版'));
console.log(
  JSON.stringify(
    {
      coverSet: coverOk,
      article: hit
        ? {
            id: hit.article_id,
            status: hit.status,
            feed_id: hit.feed_id,
            nid: hit.nid,
            cover: hit.cover_images,
          }
        : null,
    },
    null,
    2
  )
);

await context.close().catch(() => {});
