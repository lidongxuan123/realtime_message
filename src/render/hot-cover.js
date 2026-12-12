import { chromium } from 'playwright';
import { COVER_TEMPLATES, findCoverTemplate } from './hot-templates.js';

const FONT_SANS =
  "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Microsoft YaHei', sans-serif";
const FONT_SERIF = "'Songti SC', 'SimSun', 'Noto Serif SC', serif";

/**
 * 热点速递封面（1200×900）：热点事件 + 北京时间。
 * 支持 10 套模板，按 layout 渲染不同版式，事件标题按长度自动缩放。
 */
export async function renderHotCover(data, outPath, template = COVER_TEMPLATES[0]) {
  const tpl =
    typeof template === 'string' ? findCoverTemplate(template) || COVER_TEMPLATES[0] : template;
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1200, height: 900 },
      deviceScaleFactor: 1,
    });
    await page.setContent(coverHtml(data, tpl), { waitUntil: 'networkidle' });
    await page.screenshot({ path: outPath });
    return outPath;
  } finally {
    await browser.close().catch(() => {});
  }
}

function eventText(data) {
  return String(data.event?.titleZh || data.event?.title || '全球市场热点速递').trim();
}

function fontSizeFor(text, layout) {
  const length = [...text].length;
  const bonus = layout === 'center' || layout === 'glass' ? -4 : 0;
  if (length <= 14) return 98 + bonus;
  if (length <= 22) return 84 + bonus;
  if (length <= 30) return 72 + bonus;
  if (length <= 40) return 64 + bonus;
  return 56 + bonus;
}

function coverHtml(data, tpl) {
  const event = eventText(data);
  const time = escapeHtml(data.event?.time || data.stamp || '');
  const topics = (data.event?.topics || [])
    .slice(0, 4)
    .map((t) => `<span class="chip">${escapeHtml(t.emoji)} ${escapeHtml(t.label)}</span>`)
    .join('');

  const usDir = escapeHtml(data.impact?.us?.direction || '待观察');
  const cnDir = escapeHtml(data.impact?.cn?.direction || '待观察');
  const usTone = data.impact?.us?.tone || 'flat';
  const cnTone = data.impact?.cn?.tone || 'flat';

  const light = ['magazine', 'minimal', 'newspaper', 'diagonal'].includes(tpl.layout);
  const upColor = light ? '#dc2626' : '#fb7185';
  const downColor = light ? '#047857' : '#34d399';
  const toneColor = (tone) => (tone === 'up' ? upColor : tone === 'down' ? downColor : tpl.accent);

  const fontFamily = tpl.font === 'serif' ? FONT_SERIF : FONT_SANS;

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; }
  html, body {
    margin: 0; width: 1200px; height: 900px; overflow: hidden;
    font-family: ${fontFamily};
  }
  .cover {
    position: relative; width: 1200px; height: 900px; padding: 58px 70px 54px;
    color: var(--ink);
    display: flex; flex-direction: column; justify-content: space-between;
    background: ${tpl.bg};
    overflow: hidden;
  }
  .top { display: flex; align-items: center; justify-content: space-between; position: relative; z-index: 2; }
  .brand { display: flex; align-items: center; gap: 14px; font-size: 26px; font-weight: 900; letter-spacing: 1px; }
  .mark {
    width: 54px; height: 54px; border-radius: 18px;
    display: flex; align-items: center; justify-content: center; font-size: 30px;
    background: linear-gradient(135deg, var(--accent), var(--accent2));
    box-shadow: 0 0 28px color-mix(in srgb, var(--accent) 65%, transparent);
  }
  .tag { font-size: 17px; font-weight: 800; letter-spacing: 4px; color: var(--accent); }
  .mid { position: relative; z-index: 2; flex: 1; display: flex; flex-direction: column; justify-content: center; padding: 18px 0; }
  .eyebrow { font-size: 21px; font-weight: 800; letter-spacing: 7px; color: var(--accent); margin-bottom: 14px; }
  .event {
    font-weight: 900; line-height: 1.28; letter-spacing: 1px; color: var(--ink);
    display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden;
    text-wrap: balance;
    text-shadow: 0 12px 44px color-mix(in srgb, var(--accent) 30%, transparent);
  }
  .timebar { display: flex; align-items: center; gap: 16px; margin-top: 26px; }
  .clock {
    display: inline-flex; align-items: center; gap: 10px;
    padding: 10px 20px; border-radius: 16px;
    background: var(--clock-bg); border: 1px solid var(--clock-border);
    font-size: 38px; font-weight: 900; color: var(--clock-ink); letter-spacing: 2px;
  }
  .clock small { font-size: 14px; font-weight: 700; letter-spacing: 2px; color: var(--accent); }
  .chips { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 18px; }
  .chip {
    padding: 9px 18px; border-radius: 999px; font-size: 19px; font-weight: 800;
    color: var(--ink); background: var(--chip-bg); border: 1px solid var(--chip-border);
  }
  .bottom { position: relative; z-index: 2; display: flex; align-items: flex-end; justify-content: space-between; gap: 20px; }
  .impact { font-size: 22px; color: var(--sub); letter-spacing: 1px; }
  .impact b { font-size: 24px; }
  .impact .sep { color: var(--sub); opacity: .55; margin: 0 10px; }
  .note { font-size: 16px; color: var(--sub); margin-top: 8px; letter-spacing: 1px; }
  .bar-wrap { text-align: right; }
  .bar {
    width: 330px; height: 5px; border-radius: 99px;
    background: var(--bar);
    box-shadow: 0 0 18px color-mix(in srgb, var(--accent) 60%, transparent);
  }
  .year { font-size: 16px; color: var(--sub); letter-spacing: 4px; margin-top: 10px; }

  /* ---------- 版式差异 ---------- */
  .layout-center .mid { text-align: center; align-items: center; }
  .layout-center .timebar, .layout-center .chips, .layout-center .bottom { justify-content: center; }
  .layout-center .bar-wrap { text-align: center; }

  .layout-split::before {
    content: ''; position: absolute; left: 0; top: 0; width: 34%; height: 100%;
    background: var(--accent); opacity: .14;
  }
  .layout-split .mid { padding-left: 44px; }
  .layout-split .bottom { padding-left: 44px; }

  .layout-bold::after {
    content: ''; position: absolute; right: -160px; top: -160px;
    width: 620px; height: 620px; border-radius: 50%;
    background: rgba(255,255,255,.12);
  }

  .layout-magazine .top { border-bottom: 2px solid var(--accent); padding-bottom: 16px; }
  .layout-magazine .event { font-weight: 800; letter-spacing: 2px; }
  .layout-magazine .eyebrow { letter-spacing: 4px; }

  .layout-minimal { box-shadow: inset 0 0 0 18px #ffffff; }
  .layout-minimal .event { font-weight: 800; letter-spacing: 2px; }
  .layout-minimal .mark { box-shadow: none; }

  .layout-grid .mid { border-left: 5px solid var(--accent); padding-left: 28px; }
  .layout-grid .bottom { border-top: 1px solid var(--chip-border); padding-top: 18px; }

  .layout-glass .mid {
    background: rgba(255,255,255,.08);
    border: 1px solid rgba(255,255,255,.18);
    border-radius: 28px;
    padding: 30px 34px;
    backdrop-filter: blur(10px);
  }
  .layout-glass .bottom { padding-top: 10px; }

  .layout-diagonal .mid { width: 64%; }
  .layout-diagonal .event { font-weight: 800; }

  .layout-newspaper .top { border-bottom: 4px double var(--ink); padding-bottom: 18px; }
  .layout-newspaper .event { font-weight: 800; letter-spacing: 2px; }
  .layout-newspaper .bottom { border-top: 2px solid var(--ink); padding-top: 16px; }
  .layout-newspaper .chip { border-radius: 4px; }
</style>
</head>
<body>
  <div class="cover layout-${tpl.layout}" style="
    --ink:${tpl.ink};
    --sub:${tpl.sub};
    --accent:${tpl.accent};
    --accent2:${tpl.accent2};
    --chip-bg:${tpl.chipBg};
    --chip-border:${tpl.chipBorder};
    --clock-bg:${tpl.clockBg};
    --clock-border:${tpl.clockBorder};
    --clock-ink:${tpl.clockInk};
    --bar:${tpl.bar};
  ">
    <div class="top">
      <div class="brand"><span class="mark">⚡</span><span>前沿分析</span></div>
      <div class="tag">HOT EVENT · 热点速递</div>
    </div>

    <div class="mid">
      <div class="eyebrow">BREAKING NEWS</div>
      <div class="event" style="font-size:${fontSizeFor(event, tpl.layout)}px">${escapeHtml(event)}</div>
      <div class="timebar">
        <div class="clock">🕒 ${time}<small>北京时间</small></div>
      </div>
      <div class="chips">${topics}</div>
    </div>

    <div class="bottom">
      <div>
        <div class="impact">
          对美股 <b style="color:${toneColor(usTone)}">${usDir}</b>
          <span class="sep">|</span>
          对A股 <b style="color:${toneColor(cnTone)}">${cnDir}</b>
        </div>
        <div class="note">当前只是个人分析，不构成投资建议</div>
      </div>
      <div class="bar-wrap">
        <div class="bar"></div>
        <div class="year">美股 · A股 · 经济 · 战争 · 石油 · 黄金 · 期货</div>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}
