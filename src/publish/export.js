import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

export async function saveOutputs(data, { title, article, page, text }) {
  const dir = path.join(config.outputDir, data.dateKey);
  await fs.mkdir(dir, { recursive: true });

  await Promise.all([
    fs.writeFile(path.join(dir, 'data.json'), JSON.stringify(data, null, 2), 'utf8'),
    fs.writeFile(path.join(dir, 'article.html'), article, 'utf8'),
    fs.writeFile(path.join(dir, 'page.html'), page, 'utf8'),
    fs.writeFile(path.join(dir, 'article.txt'), text, 'utf8'),
    fs.writeFile(path.join(dir, 'title.txt'), title, 'utf8'),
  ]);

  await fs.writeFile(
    path.join(config.outputDir, 'latest.json'),
    JSON.stringify({ dateKey: data.dateKey, title, dir, generatedAt: data.generatedAt }, null, 2),
    'utf8'
  );

  return dir;
}

export async function loadLatest() {
  try {
    const txt = await fs.readFile(path.join(config.outputDir, 'latest.json'), 'utf8');
    return JSON.parse(txt);
  } catch {
    return null;
  }
}

export async function loadByDate(dateKey) {
  const dir = path.join(config.outputDir, dateKey);
  try {
    const [title, article, text, raw] = await Promise.all([
      fs.readFile(path.join(dir, 'title.txt'), 'utf8'),
      fs.readFile(path.join(dir, 'article.html'), 'utf8'),
      fs.readFile(path.join(dir, 'article.txt'), 'utf8'),
      fs.readFile(path.join(dir, 'data.json'), 'utf8'),
    ]);
    return { dateKey, dir, title, article, text, data: JSON.parse(raw) };
  } catch {
    return null;
  }
}
