import fs from 'node:fs/promises';
import path from 'node:path';
import { loadLatest } from '../src/publish/export.js';
import { publishToBaijiahao } from '../src/publish/baijiahao.js';

const latest = await loadLatest();
if (!latest) {
  console.error('还没有生成早报，请先运行：npm run generate');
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

const result = await publishToBaijiahao({
  title: latest.title,
  html,
  text,
  mode: 'manual',
  coverPath: cover,
});

console.log(JSON.stringify({ title: latest.title, ...result }, null, 2));
if (!result.ok) process.exitCode = 1;
