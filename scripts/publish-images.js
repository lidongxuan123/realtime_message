import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { config } from '../src/config.js';
import { loadLatest } from '../src/publish/export.js';
import { setCover } from '../src/publish/baijiahao.js';

const EDITOR_URL = 'https://baijiahao.baidu.com/builder/rc/edit?type=news&is_from_cms=1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const latest = await loadLatest();
if (!latest) {
  console.error('还没有生成早报，请先运行：npm run generate');
  process.exit(1);
}

const data = JSON.parse(await fs.readFile(path.join(latest.dir, 'data.json'), 'utf8'));
const coverPath = path.join(latest.dir, 'cover.png');
const manifestPath = path.join(latest.dir, 'images', 'manifest.json');

// 图片被清理或还没生成时，先自动生成长图
try {
  await fs.access(manifestPath);
} catch {
  console.log('未找到 images/manifest.json，正在自动生成长图…');
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['scripts/make-images.js'], {
      cwd: path.resolve('.'),
      stdio: 'inherit',
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`make-images 退出码 ${code}`));
    });
  }).catch((err) => {
    console.error('自动生成长图失败：', err.message);
    process.exit(1);
  });
}

const manifest = JSON.parse(await fs.readFile(manifestPath, 'utf8'));

const title = `${data.displayDate} 全球市场早报（长图版）｜A股 美股 币圈 期货 外汇`;
const stamp = new Date().toISOString().replace(/[:.]/g, '-');

const context = await chromium.launchPersistentContext(config.profileDir, {
  headless: false,
  viewport: { width: 1440, height: 1000 },
  locale: 'zh-CN',
  timezoneId: 'Asia/Shanghai',
  args: ['--disable-blink-features=AutomationControlled'],
});

const page = context.pages()[0] || (await context.newPage());
await page.goto(EDITOR_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });

console.log('');
console.log('请扫码登录（如果显示登录页），5 分钟内有效…');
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
  console.error('登录/编辑器未就绪');
  await context.close().catch(() => {});
  process.exit(1);
}

const titleLocator = page.locator('#bjhNewsTitle [contenteditable="true"]').first();
await titleLocator.click();
await titleLocator.fill(title);
await sleep(500);

let frame = null;
for (const f of page.frames()) {
  if (f === page.mainFrame()) continue;
  const editable = await f.evaluate(() => document.body && document.body.isContentEditable).catch(() => false);
  if (editable) {
    frame = f;
    break;
  }
}
if (!frame) {
  console.error('未找到正文编辑器');
  await context.close().catch(() => {});
  process.exit(1);
}

const intro =
  `<p>📅 ${data.displayDate} · 前沿分析 · 财经早报（长图版）</p>` +
  '<p>全文以长图呈现，点击图片可查看高清大图。</p>';

await frame.evaluate((html) => {
  const editor = window.editor || window.parent.UE_V2?.instants?.ueditorInstant0;
  editor.setContent(html);
}, intro);
await sleep(800);

const imgCount = async () =>
  frame.evaluate(() => {
    const editor = window.editor || window.parent.UE_V2?.instants?.ueditorInstant0;
    const content = editor && editor.getContent ? editor.getContent() : '';
    return (content.match(/<img/gi) || []).length;
  });

let insertedCount = 0;

for (const file of manifest.files) {
  const before = await imgCount();

  await frame.click('body');
  await page.keyboard.press('Control+End');
  await sleep(300);

  await page.locator('.edui-for-insertimage').first().click();
  await sleep(1000);

  const fileInput = page.locator('input[type="file"][accept="image/*"]').last();
  if (!(await fileInput.count())) {
    console.error('未找到图片上传输入框');
    break;
  }
  await fileInput.setInputFiles(file);

  // 等上传完成
  let uploaded = false;
  for (let i = 0; i < 40; i++) {
    await sleep(500);
    const modalText = await page
      .locator('.cheetah-modal-wrap')
      .last()
      .innerText()
      .catch(() => '');
    if (/上传成功/.test(modalText)) {
      uploaded = true;
      break;
    }
  }

  const confirm = page
    .locator('.cheetah-modal-wrap button')
    .filter({ hasText: /确认/ })
    .last();
  if (await confirm.count()) {
    await confirm.click({ timeout: 8000 }).catch(() => {});
  }
  await sleep(2500);

  // 等弹窗关闭 + 图片数量增加
  for (let i = 0; i < 12; i++) {
    const open = await page
      .evaluate(() =>
        [...document.querySelectorAll('.cheetah-modal-wrap')].some((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        })
      )
      .catch(() => false);
    if (!open) break;
    await sleep(500);
  }

  const count = await imgCount();
  console.log(
    `${path.basename(file)} 上传${uploaded ? '成功' : '超时'}，正文图片数：${count}（之前 ${before}）`
  );
  if (count > before) insertedCount++;
}

// 文末免责声明
await frame.click('body');
await page.keyboard.press('Control+End');
await frame.evaluate(() => {
  const editor = window.editor || window.parent.UE_V2?.instants?.ueditorInstant0;
  editor.execCommand(
    'insertHtml',
    '<p>数据来源：东方财富、新浪财经、CoinLore、Alternative.me 等公开数据。仅供交流参考，不构成投资建议。</p>'
  );
});
await sleep(1000);

await page.screenshot({ path: `output/images-${stamp}-filled.png` });

// 设置封面
const coverOk = await setCover(page, coverPath, stamp);
console.log('封面设置：', coverOk ? '成功' : '未完成');

// 发布
let publishBtn = page.locator('button[data-testid="publish-btn"]').first();
if (!(await publishBtn.count())) {
  publishBtn = page.getByRole('button', { name: /发布|更新/ }).last();
}
if (!(await publishBtn.count())) {
  console.error('未找到发布按钮');
  await context.close().catch(() => {});
  process.exit(1);
}

await publishBtn.click({ timeout: 15000 }).catch((err) => {
  console.error('发布按钮点击失败：', err.message);
});
await sleep(2000);

const confirmPublish = page
  .locator('.cheetah-modal-wrap button')
  .filter({ hasText: /发布|确定|确认/ })
  .last();
if (await confirmPublish.count()) {
  await confirmPublish.click({ timeout: 8000 }).catch(() => {});
}
await sleep(5000);

await page.screenshot({ path: `output/images-${stamp}-published.png` });

// 查询列表，确认新文章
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

console.log('');
console.log('发布结果：');
console.log(
  JSON.stringify(
    {
      title,
      insertedImages: insertedCount,
      cover: coverOk,
      article: hit
        ? { id: hit.article_id, status: hit.status, feed_id: hit.feed_id, title: hit.title }
        : null,
    },
    null,
    2
  )
);

await context.close().catch(() => {});
process.exit(hit ? 0 : 1);
