import fs from 'node:fs/promises';
import path from 'node:path';
import { publishImageArticle } from '../src/publish/image-article.js';

const latestPath = path.resolve('output/latest-us.json');

let latest;
try {
  latest = JSON.parse(await fs.readFile(latestPath, 'utf8'));
} catch {
  console.error('还没有生成美股图片，请先运行：npm run us:build');
  process.exit(1);
}

const title = (await fs.readFile(path.join(latest.dir, 'title.txt'), 'utf8')).trim();
const data = JSON.parse(await fs.readFile(path.join(latest.dir, 'data.json'), 'utf8'));
const manifest = JSON.parse(
  await fs.readFile(path.join(latest.dir, 'images', 'manifest.json'), 'utf8')
);
const coverPath = path.join(latest.dir, 'cover.png');

const introHtml =
  `<p>📅 ${data.displayDate} · 前沿分析 · 美股行情</p>` +
  '<p>隔夜美股与宏观、地缘要闻，长图速览。</p>';

const footerHtml =
  '<p style="color:#999;font-size:12px">' +
  '数据来源：新浪财经、东方财富等公开数据。仅供交流参考，不构成投资建议。</p>';

const result = await publishImageArticle({
  title,
  images: manifest.files,
  coverPath,
  introHtml,
  footerHtml,
  prefix: 'us-publish',
});

console.log(JSON.stringify({ title, ...result }, null, 2));
if (!result.ok) process.exitCode = 1;
