import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { loadLatest } from '../src/publish/export.js';
import { renderRichArticle } from '../src/render/article.js';

const latest = await loadLatest();
if (!latest) {
  console.error('还没有生成早报，请先运行：npm run generate');
  process.exit(1);
}

const data = JSON.parse(await fs.readFile(path.join(latest.dir, 'data.json'), 'utf8'));
const rich = renderRichArticle(data);
const outDir = path.join(latest.dir, 'images');
await fs.mkdir(outDir, { recursive: true });

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #eef1ff; }
  .article {
    max-width: none !important;
    margin: 0 !important;
    padding: 0 !important;
    border: 0 !important;
    border-radius: 0 !important;
    box-shadow: none !important;
  }
  .sec { padding: 0 12px; }
</style></head>
<body>${rich}</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 720, height: 1200 },
  deviceScaleFactor: 2,
});
await page.setContent(html, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);

const docHeight = await page.evaluate(() => document.documentElement.scrollHeight);
await page.setViewportSize({ width: 720, height: Math.min(docHeight + 20, 16000) });
await page.waitForTimeout(300);

// 头图 + 今日速览合并为一张
const heroBox = await page.locator('#sec-hero').boundingBox();
const glanceBox = await page.locator('#sec-glance').boundingBox();
const top = Math.min(heroBox.y, glanceBox.y);
const bottom = Math.max(heroBox.y + heroBox.height, glanceBox.y + glanceBox.height);
await page.screenshot({
  path: path.join(outDir, '00-header.png'),
  clip: { x: 0, y: top, width: 720, height: bottom - top },
});

const sections = [
  ['01-ashare', '#sec-ashare'],
  ['02-us', '#sec-us'],
  ['03-crypto', '#sec-crypto'],
  ['04-futures', '#sec-futures'],
  ['05-forex', '#sec-forex'],
  ['06-macro', '#sec-macro'],
  ['07-footer', '#sec-footer'],
];

const files = ['00-header.png'];
for (const [name, selector] of sections) {
  const file = path.join(outDir, `${name}.png`);
  await page.locator(selector).screenshot({ path: file });
  files.push(`${name}.png`);
}

const manifest = {
  dateKey: data.dateKey,
  dir: outDir,
  files: files.map((f) => path.join(outDir, f)),
};
await fs.writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

console.log(JSON.stringify(manifest, null, 2));
await browser.close();
