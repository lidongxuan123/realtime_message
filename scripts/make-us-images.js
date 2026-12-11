import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { collectUS } from '../src/collectors/us.js';
import { collectMacro } from '../src/collectors/macro.js';
import { renderUsArticle, renderUsTitle } from '../src/render/us-article.js';
import { renderCover } from '../src/render/cover.js';
import { displayDate, nowBJ } from '../src/lib/time.js';

const ROOT = path.resolve('.');
const t = nowBJ();
const data = {
  dateKey: t.dateKey,
  displayDate: displayDate(t.dateKey),
  generatedAt: t.iso,
  errors: [],
};

const [us, macro] = await Promise.all([
  collectUS().catch((err) => {
    data.errors.push({ section: 'us', message: err.message });
    return null;
  }),
  collectMacro().catch((err) => {
    data.errors.push({ section: 'macro', message: err.message });
    return null;
  }),
]);

data.us = us;
data.macro = macro;

const dir = path.join(ROOT, 'output', `us-${data.dateKey}`);
const imagesDir = path.join(dir, 'images');
await fs.mkdir(imagesDir, { recursive: true });

const title = renderUsTitle(data);
const article = renderUsArticle(data);

const pageHtml = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<style>
  body { margin: 0; background: #eef1ff; font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif; }
  .wrap { max-width: 720px; margin: 0 auto; padding: 16px; }
</style></head>
<body><div class="wrap">${article}</div></body></html>`;

await Promise.all([
  fs.writeFile(path.join(dir, 'data.json'), JSON.stringify(data, null, 2), 'utf8'),
  fs.writeFile(path.join(dir, 'title.txt'), title, 'utf8'),
  fs.writeFile(path.join(dir, 'article.html'), article, 'utf8'),
  fs.writeFile(path.join(dir, 'page.html'), pageHtml, 'utf8'),
]);

await renderCover(data, path.join(dir, 'cover.png'), {
  title: '美股行情',
  tag: 'US MARKET BRIEF',
  sectors: '纳指 · 标普500 · 道琼斯 · 七巨头 · 宏观',
});

const imageHtml = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><style>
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
  #us-hero, #us-giants, #us-kdj, #us-macro { padding: 0 12px; }
</style></head><body>${article}</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({
  viewport: { width: 720, height: 1200 },
  deviceScaleFactor: 2,
});
await page.setContent(imageHtml, { waitUntil: 'networkidle' });
await page.waitForTimeout(600);

const sections = [
  ['00-header', '#us-hero'],
  ['01-giants', '#us-giants'],
  ['02-kdj', '#us-kdj'],
  ['03-macro', '#us-macro'],
];

const files = [];
for (const [name, selector] of sections) {
  const file = path.join(imagesDir, `${name}.png`);
  await page.locator(selector).screenshot({ path: file });
  files.push(file);
}
await browser.close();

const manifest = {
  dateKey: data.dateKey,
  dir: imagesDir,
  files,
  title,
};
await fs.writeFile(path.join(imagesDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
await fs.writeFile(
  path.join(ROOT, 'output', 'latest-us.json'),
  JSON.stringify({ dateKey: data.dateKey, title, dir, generatedAt: data.generatedAt }, null, 2),
  'utf8'
);

console.log(
  JSON.stringify(
    {
      ok: true,
      title,
      dir,
      cover: path.join(dir, 'cover.png'),
      images: files,
      errors: data.errors,
    },
    null,
    2
  )
);
