import { fetchBuffer } from '../lib/http.js';
import { isBoilerplateLine } from '../lib/text-clean.js';

/**
 * 抓取入选事件的原文正文，供 agent 提取背景与前提原因。
 *
 * 只做「短摘录」：把正文清洗成纯文本后交给 event-brief 挑 1–3 句，
 * 不保存全文、不整段转载。失败时静默回退到标题/摘要，不影响发布。
 */

const BLOCK_TAGS = 'script|style|noscript|svg|iframe|form|nav|header|footer|aside|button|template|ul|ol';
const BLOCK_RE = new RegExp(`<(${BLOCK_TAGS})\\b[^>]*>[\\s\\S]*?<\\/\\1>`, 'gi');
const COMMENT_RE = /<!--[\s\S]*?-->/g;

const BOILERPLATE_RE =
  /^(advertisement|sign up|subscribe|read more|share( this)?|follow us|listen to|download|related|recommended|cookie|privacy policy|terms of|all rights reserved|by\s+[a-z].{0,40}$|版权所有|免责声明|责任编辑|编辑[:：]|记者[:：]|扫码|关注|点击|更多|相关阅读|推荐阅读|热门|来源[:：]|原标题|本文来自)/i;

const ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  rsquo: '’',
  lsquo: '‘',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
  copy: '©',
  reg: '®',
  trade: '™',
};

function decodeEntities(text) {
  return String(text || '').replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]+);/gi, (match, entity) => {
    if (entity[0] === '#') {
      const hex = entity[1].toLowerCase() === 'x';
      const code = parseInt(hex ? entity.slice(2) : entity.slice(1), hex ? 16 : 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : match;
    }
    return ENTITIES[entity.toLowerCase()] ?? match;
  });
}

function decodeBuffer(buf) {
  const head = buf.subarray(0, 4096).toString('latin1');
  const match = head.match(/charset\s*=\s*["']?\s*([\w-]+)/i);
  const charset = (match?.[1] || 'utf-8').toLowerCase();

  if (/gb2312|gbk|gb18030/.test(charset)) {
    try {
      return new TextDecoder('gbk').decode(buf);
    } catch {
      // 精简版 Node 可能没有 gbk 解码器，退回 iconv-lite
    }
    return import('iconv-lite')
      .then((mod) => mod.default.decode(buf, 'gbk'))
      .catch(() => new TextDecoder('utf-8').decode(buf));
  }

  return new TextDecoder('utf-8').decode(buf);
}

function stripTags(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, '\n')
      .replace(/<[^>]+>/g, ' ')
  )
    .replace(/ /g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function cleanLine(value) {
  const text = String(value || '')
    .replace(/\s+/g, ' ')
    .replace(/([一-鿿])[ \t]+(?=[一-鿿])/g, '$1')
    .replace(/^(答|问|记者|编辑)\s*[:：]\s*/, '')
    .trim();
  if (text.length < 25 || text.length > 600) return '';
  // 没有标点的长行，基本是导航/人名列表
  if (text.length >= 12 && !/[，。；：、！？,.;:!?]/.test(text)) {
    const cjk = (text.match(/[一-鿿]/g) || []).length;
    if (cjk > 24 || !/\d/.test(text)) return '';
  }
  if (isBoilerplateLine(text)) return '';
  if (BOILERPLATE_RE.test(text)) return '';
  if (!/[一-鿿a-z]/i.test(text)) return '';
  if ((text.match(/\|/g) || []).length >= 3) return '';
  if (/^(home|world|markets|business|tech|politics|opinion)\b/i.test(text)) return '';
  return text;
}

function scopedHtml(html) {
  const article = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  if (article?.[1]) return article[1];
  const main = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  if (main?.[1]) return main[1];
  return html;
}

function extractText(html) {
  const cleaned = String(html || '')
    .replace(COMMENT_RE, ' ')
    .replace(BLOCK_RE, ' ');
  const scoped = scopedHtml(cleaned);

  const paragraphs = [...scoped.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => cleanLine(stripTags(match[1])))
    .filter(Boolean);

  let lines = paragraphs;
  if (lines.length < 2) {
    lines = stripTags(scoped)
      .split(/\n+/)
      .map(cleanLine)
      .filter(Boolean);
  }

  const seen = new Set();
  const out = [];
  for (const line of lines) {
    const key = line.replace(/\s+/g, '').slice(0, 40);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(line);
  }
  return { text: out.join('\n'), paragraphs: out };
}

function isSafeUrl(value) {
  try {
    const url = new URL(String(value || ''));
    if (!/^https?:$/.test(url.protocol)) return false;
    const host = url.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local')) return false;
    if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)) return false;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
    return true;
  } catch {
    return false;
  }
}

export async function fetchArticleBody(url, opts = {}) {
  const { timeout = 10000, maxChars = 8000 } = opts;
  if (!isSafeUrl(url)) return { ok: false, url: String(url || ''), error: '没有可用的原文链接' };

  try {
    const buf = await fetchBuffer(url, {
      timeout,
      retries: 1,
      headers: { Accept: 'text/html,application/xhtml+xml' },
    });
    const html = await decodeBuffer(buf);
    const extracted = extractText(html);
    const text = extracted.text;
    if (text.length < 80) return { ok: false, url, error: '正文过短', length: text.length };
    return {
      ok: true,
      url,
      text: text.slice(0, maxChars),
      paragraphs: extracted.paragraphs.slice(0, 60),
      length: text.length,
    };
  } catch (err) {
    return { ok: false, url, error: err?.message || String(err) };
  }
}
