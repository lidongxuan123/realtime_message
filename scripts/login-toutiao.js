import { chromium } from 'playwright';

const PROFILE = '.toutiao-profile';
const PUBLISH_URL =
  'https://mp.toutiao.com/profile_v4/graphic/publish?from=toutiao_pc&is_new_connect=0&is_new_user=0';

console.log('正在打开今日头条创作平台登录页…');

const context = await chromium.launchPersistentContext(PROFILE, {
  headless: false,
  viewport: { width: 1440, height: 760 },
  locale: 'zh-CN',
  timezoneId: 'Asia/Shanghai',
  args: [
    '--disable-blink-features=AutomationControlled',
    '--window-size=1440,790',
    '--window-position=0,0',
  ],
});

const page = context.pages()[0] || (await context.newPage());
await page.goto(PUBLISH_URL, { waitUntil: 'commit', timeout: 90000 }).catch(() => {});

console.log('');
console.log('====================================================');
console.log(' 请在弹出的浏览器里登录今日头条（推荐扫码）');
console.log(' 登录成功后会自动检测并关闭浏览器');
console.log(' 最多等待 5 分钟');
console.log('====================================================');
console.log('');

// 尝试切到扫码登录
await page.waitForTimeout(2500);
try {
  const qrTab = page.getByText('扫码登录', { exact: false }).first();
  if (await qrTab.count()) await qrTab.click({ timeout: 3000 }).catch(() => {});
} catch {
  /* ignore */
}

const deadline = Date.now() + 5 * 60 * 1000;
let ok = false;

while (Date.now() < deadline) {
  await page.waitForTimeout(2000);
  const url = page.url();
  if (!/auth\/page\/login/i.test(url) && /profile_v4/i.test(url)) {
    ok = true;
    break;
  }
}

if (ok) {
  await page.waitForTimeout(4000);
  await page.goto(PUBLISH_URL, { waitUntil: 'commit', timeout: 90000 }).catch(() => {});
  await page.waitForTimeout(6000);

  if (/auth\/page\/login/i.test(page.url())) {
    ok = false;
    console.error('登录态未保存：重载后又回到登录页');
  } else {
    console.log('登录成功，登录态已保存到：', PROFILE);
  }
} else {
  console.error('登录超时：5 分钟内未检测到创作后台');
}

await context.close().catch(() => {});
process.exit(ok ? 0 : 1);
