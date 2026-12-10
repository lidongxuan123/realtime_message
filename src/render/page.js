import { esc } from './helpers.js';
import { renderTitle } from './article.js';

export function renderPage(data, article) {
  const title = renderTitle(data);

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#080b1c">
<meta name="color-scheme" content="light">
<meta name="format-detection" content="telephone=no">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="前沿分析">
<title>${esc(title)}</title>
<style>
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body {
    margin: 0; min-height: 100vh;
    background: #f7f8ff; color: #171730;
    font-family: -apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif;
    -webkit-font-smoothing: antialiased;
    overflow-x: hidden;
  }
  body::before {
    content: "";
    position: fixed; top: 0; left: 0; right: 0; height: 3px; z-index: 10;
    background: linear-gradient(90deg, #7c3aed, #06b6d4, #ec4899);
    box-shadow: 0 0 14px rgba(124, 58, 237, .5);
  }
  .aurora {
    position: fixed; inset: 0; z-index: -2; pointer-events: none;
    background:
      radial-gradient(46vw 42vw at 10% 4%, rgba(124, 58, 237, .30), transparent 62%),
      radial-gradient(42vw 38vw at 94% 12%, rgba(6, 182, 212, .24), transparent 62%),
      radial-gradient(44vw 40vw at 52% 102%, rgba(236, 72, 153, .20), transparent 66%);
  }
  .grid {
    position: fixed; inset: 0; z-index: -1; pointer-events: none; opacity: .5;
    background-image:
      linear-gradient(rgba(124, 58, 237, .075) 1px, transparent 1px),
      linear-gradient(90deg, rgba(124, 58, 237, .075) 1px, transparent 1px);
    background-size: 42px 42px;
    -webkit-mask-image: radial-gradient(ellipse 82% 62% at 50% 0%, #000 30%, transparent 76%);
    mask-image: radial-gradient(ellipse 82% 62% at 50% 0%, #000 30%, transparent 76%);
  }
  .preview-tag {
    max-width: 680px; margin: 0 auto; padding: 16px 16px 8px;
    text-align: center; font-size: 10px; font-weight: 800;
    letter-spacing: 2.5px; color: #7c3aed;
  }
  .preview-tag i {
    display: inline-block; width: 6px; height: 6px; margin-right: 6px;
    border-radius: 50%; background: #06b6d4;
    box-shadow: 0 0 8px #06b6d4;
  }
  .wrap {
    max-width: 680px; margin: 0 auto;
    padding: 4px 12px 54px;
  }
  .footnote {
    max-width: 680px; margin: 0 auto; padding: 0 16px 40px;
    text-align: center; font-size: 10.5px; color: #a8a2bd; line-height: 1.7;
  }
  ::selection { background: #d9ccff; }
  @media (max-width: 420px) {
    .preview-tag { padding-top: 14px; }
    .wrap { padding-left: 8px; padding-right: 8px; }
  }
</style>
</head>
<body>
  <div class="aurora" aria-hidden="true"></div>
  <div class="grid" aria-hidden="true"></div>

  <div class="preview-tag"><i></i>MOBILE PREVIEW · STATIC EDITION</div>

  <main class="wrap">
    ${article}
  </main>

  <div class="footnote">
    本地手机预览页 · 与百家号正文共用同一套静态内联样式<br>
    无脚本、无动画，上传后效果一致
  </div>
</body>
</html>`;
}
