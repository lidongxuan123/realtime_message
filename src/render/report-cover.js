import { chromium } from 'playwright';
import { esc } from './helpers.js';

/**
 * 定时行情分析封面（1200×900）：报告类型 + 日期时间 + 文章主标题。
 */
export async function renderReportCover(data, outPath) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 900 },
      deviceScaleFactor: 1,
    });
    await page.setContent(coverHtml(data), { waitUntil: 'networkidle' });
    await page.screenshot({ path: outPath });
    return outPath;
  } finally {
    await browser.close().catch(() => {});
  }
}

function fontSizeFor(text) {
  const length = [...text].length;
  if (length <= 18) return 76;
  if (length <= 28) return 66;
  if (length <= 40) return 56;
  if (length <= 56) return 46;
  return 40;
}

function coverHtml(data) {
  const isUS = data.market === 'us';
  const accent = isUS ? '#60a5fa' : '#f87171';
  const accent2 = isUS ? '#22d3ee' : '#fbbf24';
  const bg = isUS
    ? 'radial-gradient(circle at 88% 10%,rgba(37,99,235,.55),transparent 42%),radial-gradient(circle at 4% 100%,rgba(6,182,212,.35),transparent 45%),linear-gradient(135deg,#060b1f 0%,#0d1f4a 52%,#16327a 100%)'
    : 'radial-gradient(circle at 88% 10%,rgba(220,38,38,.55),transparent 42%),radial-gradient(circle at 4% 100%,rgba(245,158,11,.35),transparent 45%),linear-gradient(135deg,#1a0505 0%,#3d0d0d 52%,#7a1616 100%)';
  const rawTitle = data.title || data.article?.titles?.[0] || data.reportLabel;
  const rawLines = String(rawTitle).split('\n');
  const titleHead = data.titleHead || (rawLines.length > 1 ? rawLines[0] : '');
  const titleBody = data.titleBody || (rawLines.length > 1 ? rawLines.slice(1).join(' ') : rawTitle);
  const chips = isUS
    ? ['道指', '纳指', '标普500', '七姐妹']
    : ['沪指', '深成指', '创业板指', '板块资金'];

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; width: 1200px; height: 900px; overflow: hidden; font-family: -apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif; }
  .cover {
    width: 1200px; height: 900px; padding: 56px 70px 50px; color: #fff;
    display: flex; flex-direction: column; justify-content: space-between;
    background: ${bg}; position: relative; overflow: hidden;
  }
  .top { display: flex; align-items: center; justify-content: space-between; }
  .brand { display: flex; align-items: center; gap: 14px; font-size: 26px; font-weight: 900; letter-spacing: 1px; }
  .mark { width: 54px; height: 54px; border-radius: 18px; display: flex; align-items: center; justify-content: center; font-size: 28px; background: linear-gradient(135deg,${accent},${accent2}); }
  .tag { font-size: 20px; font-weight: 800; letter-spacing: 4px; color: ${accent}; }
  .mid { flex: 1; display: flex; flex-direction: column; justify-content: center; }
  .eyebrow { font-size: 22px; font-weight: 800; letter-spacing: 6px; color: ${accent}; margin-bottom: 16px; }
  .title-head { font-size: 42px; font-weight: 900; line-height: 1.3; letter-spacing: 1px; color: ${accent}; margin-bottom: 10px; }
  .title { font-size: ${fontSizeFor(titleBody)}px; font-weight: 900; line-height: 1.32; letter-spacing: 1px; text-shadow: 0 12px 44px rgba(0,0,0,.35); display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
  .timebar { display: flex; align-items: center; gap: 14px; margin-top: 28px; }
  .clock { display: inline-flex; align-items: center; gap: 10px; padding: 10px 20px; border-radius: 16px; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.22); font-size: 34px; font-weight: 900; letter-spacing: 1px; }
  .chips { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 20px; }
  .chip { padding: 9px 18px; border-radius: 999px; font-size: 18px; font-weight: 800; background: rgba(255,255,255,.12); border: 1px solid rgba(255,255,255,.24); }
  .bottom { display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; }
  .note { font-size: 17px; color: rgba(255,255,255,.72); letter-spacing: 1px; }
  .note b { color: #fff; }
  .bar { width: 320px; height: 5px; border-radius: 99px; background: linear-gradient(90deg,${accent},${accent2}); }
</style>
</head>
<body>
  <div class="cover">
    <div class="top">
      <div class="brand"><span class="mark">📈</span><span>前沿分析</span></div>
      <div class="tag">${esc(data.reportLabel || '行情分析')}</div>
    </div>
    <div class="mid">
      <div class="eyebrow">${isUS ? 'US STOCKS · 美股行情' : 'A-SHARES · A股行情'}</div>
      ${titleHead ? `<div class="title-head">${esc(titleHead)}</div>` : ''}
      <div class="title">${esc(titleBody)}</div>
      <div class="timebar">
        <div class="clock">🕒 ${esc(data.stamp || data.dateKey)}<span style="font-size:14px;font-weight:700;letter-spacing:2px">北京时间</span></div>
      </div>
      <div class="chips">${chips.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</div>
    </div>
    <div class="bottom">
      <div class="note"><b>个人分析 · 明日预判</b><br>当前只是个人分析，不构成投资建议</div>
      <div class="bar"></div>
    </div>
  </div>
</body>
</html>`;
}
