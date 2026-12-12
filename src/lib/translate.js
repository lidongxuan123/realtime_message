import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

/**
 * 轻量英译中：MyMemory 公开接口，带本地缓存。
 * 只用于展示层（标题），失败时回退原文，不阻塞主流程。
 */

const CACHE_FILE = path.join(config.outputDir, 'hot-translations.json');
const MAX_CACHE = 1200;
const MAX_LENGTH = 480;

let cachePromise = null;
let dirty = false;

function hasCjk(text) {
  return /[一-鿿]/.test(String(text || ''));
}

async function loadCache() {
  if (!cachePromise) {
    cachePromise = fs
      .readFile(CACHE_FILE, 'utf8')
      .then((txt) => JSON.parse(txt))
      .catch(() => ({}));
  }
  return cachePromise;
}

async function saveCache(cache) {
  if (!dirty) return;
  const keys = Object.keys(cache);
  if (keys.length > MAX_CACHE) {
    for (const key of keys.slice(0, keys.length - MAX_CACHE)) delete cache[key];
  }
  await fs.mkdir(path.dirname(CACHE_FILE), { recursive: true }).catch(() => {});
  await fs.writeFile(CACHE_FILE, JSON.stringify(cache, null, 2), 'utf8').catch(() => {});
  dirty = false;
}

function looksLikeWarning(text) {
  return /MYMEMORY WARNING|QUOTA|INVALID|NO QUERY/i.test(text);
}

/** 修正常见机翻术语，避免标题读起来别扭 */
function polish(text) {
  return String(text || '')
    .replace(/战争降级/g, '冲突缓和')
    .replace(/战争升级/g, '冲突升级')
    .replace(/伊朗战争/g, '伊朗冲突')
    .replace(/政治变动/g, '政治变化')
    .replace(/燃起([^，。]{0,12})希望/g, '令$1预期升温')
    .replace(/\s+/g, ' ')
    .trim();
}

async function callMyMemory(text) {
  const q = String(text || '').slice(0, MAX_LENGTH).trim();
  if (!q) return '';
  const url =
    'https://api.mymemory.translated.net/get?langpair=en|zh-CN&q=' + encodeURIComponent(q);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
    if (!res.ok) return '';
    const json = await res.json();
    const translated = polish(json?.responseData?.translatedText);
    if (!translated || looksLikeWarning(translated)) return '';
    return translated;
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

async function mapLimit(list, limit, fn) {
  const out = new Array(list.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, list.length) }, async () => {
    while (cursor < list.length) {
      const index = cursor++;
      out[index] = await fn(list[index], index);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * 批量翻译英文标题。返回一个 get(text) 函数，可直接取译文（无译文返回原文）。
 * @param {string[]} texts
 * @returns {Promise<(text: string) => string>}
 */
export async function translateTitles(texts) {
  const enabled = process.env.HOT_TRANSLATE !== 'false';
  const cache = await loadCache();

  if (!enabled) {
    return (text) => (hasCjk(text) ? text : text);
  }

  const pending = [
    ...new Set(
      texts
        .map((t) => String(t || '').trim())
        .filter((t) => t && !hasCjk(t) && !cache[t])
        .map((t) => t.slice(0, MAX_LENGTH))
    ),
  ];

  if (pending.length) {
    const results = await mapLimit(pending, 4, async (text) => ({
      text,
      translated: await callMyMemory(text),
    }));
    for (const { text, translated } of results) {
      if (translated) {
        cache[text] = translated;
        dirty = true;
      }
    }
    await saveCache(cache);
  }

  return (text) => {
    const key = String(text || '').trim().slice(0, MAX_LENGTH);
    return cache[key] ? polish(cache[key]) : text;
  };
}
