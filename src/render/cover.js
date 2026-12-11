import { chromium } from 'playwright';

/**
 * 生成每日百家号封面（16:9，1200×675）。
 * 内容：日期 + 财经早报 + 品牌与栏目。
 */
export async function renderCover(data, outPath, options = {}) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 900 },
      deviceScaleFactor: 1,
    });
    await page.setContent(coverHtml(data, options), { waitUntil: 'networkidle' });
    await page.screenshot({ path: outPath });
    return outPath;
  } finally {
    await browser.close().catch(() => {});
  }
}

function coverHtml(data, options = {}) {
  const date = escapeHtml(data.displayDate || '');
  const year = String(data.dateKey || '').slice(0, 4);
  const title = escapeHtml(options.title || '财经早报');
  const tag = escapeHtml(options.tag || 'DAILY MARKET BRIEF');
  const sectors = escapeHtml(options.sectors || 'A股 · 美股 · 币圈 · 期货 · 外汇 · 宏观');

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0; width: 1200px; height: 900px; overflow: hidden;
    font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;
  }
  .cover {
    position: relative; width: 1200px; height: 900px; padding: 60px 72px;
    color: #fff; display: flex; flex-direction: column; justify-content: space-between;
    background-color: #080b1c;
    background-image:
      radial-gradient(circle at 90% 8%, rgba(236,72,153,.55), transparent 38%),
      radial-gradient(circle at 4% 102%, rgba(6,182,212,.45), transparent 44%),
      linear-gradient(rgba(124,58,237,.16) 1px, transparent 1px),
      linear-gradient(90deg, rgba(124,58,237,.16) 1px, transparent 1px),
      linear-gradient(135deg, #080b1c 0%, #161a3f 48%, #2b103f 100%);
    background-size: auto, auto, 48px 48px, 48px 48px, auto;
  }
  .top { display: flex; align-items: center; justify-content: space-between; }
  .brand { display: flex; align-items: center; gap: 14px; font-size: 24px; font-weight: 900; letter-spacing: 1px; }
  .mark {
    width: 50px; height: 50px; border-radius: 16px;
    display: flex; align-items: center; justify-content: center; font-size: 27px;
    background: linear-gradient(135deg, #7c3aed, #ec4899);
    box-shadow: 0 0 28px rgba(124,58,237,.8);
  }
  .tag { font-size: 16px; font-weight: 800; letter-spacing: 4px; color: #67e8f9; }
  .mid { }
  .eyebrow { font-size: 20px; font-weight: 700; letter-spacing: 9px; color: #a5b4fc; }
  .date {
    font-size: 116px; font-weight: 900; line-height: 1.02;
    letter-spacing: -2px; margin-top: 12px;
    text-shadow: 0 10px 40px rgba(124,58,237,.35);
  }
  .title {
    font-size: 84px; font-weight: 900; line-height: 1.15;
    letter-spacing: 10px; margin-top: 2px;
    background: linear-gradient(90deg, #ffffff, #c4b5fd 46%, #f9a8d4);
    -webkit-background-clip: text; background-clip: text;
    -webkit-text-fill-color: transparent;
  }
  .bottom { display: flex; align-items: center; justify-content: space-between; }
  .sectors { font-size: 20px; color: #c7d2fe; letter-spacing: 2px; }
  .year { font-size: 16px; color: #818cf8; letter-spacing: 4px; margin-left: 14px; }
  .bar {
    width: 360px; height: 5px; border-radius: 99px;
    background: linear-gradient(90deg, #7c3aed, #06b6d4, #ec4899);
    box-shadow: 0 0 18px rgba(124,58,237,.65);
  }
</style>
</head>
<body>
  <div class="cover">
    <div class="top">
      <div class="brand"><span class="mark">⚡</span><span>前沿分析</span></div>
      <div class="tag">${tag}</div>
    </div>
    <div class="mid">
      <div class="eyebrow">MARKET SNAPSHOT</div>
      <div class="date">${date}</div>
      <div class="title">${title}</div>
    </div>
    <div class="bottom">
      <div class="sectors">${sectors}<span class="year">${year}</span></div>
      <div class="bar"></div>
    </div>
  </div>
</body>
</html>`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}
