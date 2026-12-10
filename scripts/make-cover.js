import fs from 'node:fs/promises';
import path from 'node:path';
import { loadLatest } from '../src/publish/export.js';
import { renderCover } from '../src/render/cover.js';

const latest = await loadLatest();
if (!latest) {
  console.error('还没有生成早报，请先运行：npm run generate');
  process.exit(1);
}

const data = JSON.parse(await fs.readFile(path.join(latest.dir, 'data.json'), 'utf8'));
const out = path.join(latest.dir, 'cover.png');
await renderCover(data, out);
console.log('封面已生成：', out);
