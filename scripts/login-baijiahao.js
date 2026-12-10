import { chromium } from 'playwright';
import { config } from '../src/config.js';

const EDITOR_URL = 'https://baijiahao.baidu.com/builder/rc/edit?type=news&is_from_cms=1';

console.log('正在打开百家号登录页（有头模式）…');

const context = await chromium.launchPersistentContext(config.profileDir, {
  headless: false,
  viewport: { width: 1280, height: 880 },
  locale: 'zh-CN',
  timezoneId: 'Asia/Shanghai',
  args: ['--disable-blink-features=AutomationControlled'],
});

const page = context.pages()[0] || (await context.newPage());
await page.goto(EDITOR_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });

console.log('');
console.log('====================================================');
console.log(' 请在弹出的浏览器里用百家号 App 扫码登录');
console.log(' 登录成功并进入图文编辑器后，脚本会自动检测并关闭');
console.log(' 最多等待 5 分钟');
console.log('====================================================');
console.log('');

const deadline = Date.now() + 5 * 60 * 1000;
let ok = false;

while (Date.now() < deadline) {
  await page.waitForTimeout(2000);
  try {
    if (/login|passport|signin|sso/i.test(page.url())) continue;
    const visible = await page
      .locator('#bjhNewsTitle [contenteditable="true"]')
      .first()
      .isVisible()
      .catch(() => false);
    if (visible) {
      ok = true;
      break;
    }
  } catch {
    /* 页面跳转中，继续等 */
  }
}

if (ok) {
  console.log('登录成功，登录态已保存：', config.profileDir);
} else {
  console.error('登录超时：5 分钟内未检测到编辑器，请重试 npm run login');
}

await context.close().catch(() => {});
process.exit(ok ? 0 : 1);
