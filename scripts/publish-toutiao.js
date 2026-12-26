import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { findRecentDuplicate, dedupeHours, similarDedupeHours } from '../src/lib/hot-dedupe.js';

const PROFILE = '.toutiao-profile';
const PUBLISH_URL =
  'https://mp.toutiao.com/profile_v4/graphic/publish?from=toutiao_pc&is_new_connect=0&is_new_user=0';
const ROOT = path.resolve('.');
const useMain = process.argv.includes('--main');
const useHot = process.argv.includes('--hot');
const reportArg = process.argv.find((arg) => arg.startsWith('--report='));
const reportPath = reportArg ? reportArg.slice('--report='.length).trim() : '';
const useReport = Boolean(reportPath);
const noWait = process.argv.includes('--no-wait');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadReport() {
  let latest;
  if (useReport) {
    latest = JSON.parse(await fs.readFile(path.resolve(ROOT, reportPath), 'utf8'));
  } else {
    const latestPath = path.join(
      ROOT,
      'output',
      useHot ? 'latest-hot.json' : useMain ? 'latest.json' : 'latest-us.json'
    );
    try {
      latest = JSON.parse(await fs.readFile(latestPath, 'utf8'));
    } catch {
      throw new Error(
        useHot
          ? '还没有热点数据，请先运行 npm run hot:build'
          : useMain
            ? '还没有主早报数据，请先运行 npm run generate'
            : '还没有美股数据，请先运行 npm run us:build'
      );
    }
  }

  const dir = latest.dir;
  const title = (await fs.readFile(path.join(dir, 'title.txt'), 'utf8')).trim();
  const manifest = JSON.parse(
    await fs.readFile(path.join(dir, 'images', 'manifest.json'), 'utf8')
  );
  const data = JSON.parse(await fs.readFile(path.join(dir, 'data.json'), 'utf8'));

  return {
    title,
    images: manifest.files,
    cover: path.join(dir, 'cover.png'),
    data,
    dir,
    latest,
  };
}

async function firstVisible(page, selectors) {
  for (const selector of selectors) {
    const locator = page.locator(selector).first();
    try {
      if ((await locator.count()) && (await locator.isVisible())) return locator;
    } catch {
      /* next */
    }
  }
  return null;
}

async function clickAny(page, patterns) {
  for (const pattern of patterns) {
    const candidates = [
      page.getByRole('button', { name: pattern }),
      page.locator('button', { hasText: pattern }),
      page.getByText(pattern),
    ];
    for (const locator of candidates) {
      const first = locator.last();
      try {
        if ((await first.count()) && (await first.isVisible())) {
          await first.click({ timeout: 5000 });
          return true;
        }
      } catch {
        /* next */
      }
    }
  }
  return false;
}

async function dumpEditor(page) {
  const dump = await page.evaluate(() => {
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
    };
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)];
    };
    return {
      url: location.href,
      title: document.title,
      text: document.body ? document.body.innerText.replace(/\s+/g, ' ').slice(0, 800) : '',
      inputs: [...document.querySelectorAll('input,textarea')].filter(vis).slice(0, 25).map((e) => ({
        tag: e.tagName,
        type: e.type || '',
        ph: e.placeholder || '',
        cls: (e.className || '').toString().slice(0, 100),
        box: box(e),
      })),
      editables: [...document.querySelectorAll('[contenteditable]')].filter(vis).slice(0, 10).map((e) => ({
        tag: e.tagName,
        cls: (e.className || '').toString().slice(0, 100),
        box: box(e),
      })),
      files: [...document.querySelectorAll('input[type=file]')].map((e) => ({
        accept: e.accept,
        multiple: e.multiple,
        cls: (e.className || '').toString().slice(0, 80),
      })),
      buttons: [...document.querySelectorAll('button,a')].filter(vis).map((e) => ({
        t: (e.innerText || '').trim().slice(0, 24),
        cls: (e.className || '').toString().slice(0, 80),
      })).filter((x) => x.t).slice(0, 50),
      iframes: [...document.querySelectorAll('iframe')].map((e) => ({
        src: (e.src || '').slice(0, 120),
        cls: (e.className || '').toString().slice(0, 60),
        box: box(e),
      })),
    };
  });

  await fs.mkdir(path.join(ROOT, 'output'), { recursive: true });
  await fs.writeFile(
    path.join(ROOT, 'output', 'toutiao-editor-dump.json'),
    JSON.stringify(dump, null, 2),
    'utf8'
  );
  return dump;
}

const HOT_PUBLISHED_FILE = path.join(ROOT, 'output', 'hot-published.json');

async function loadHistory() {
  try {
    const list = JSON.parse(await fs.readFile(HOT_PUBLISHED_FILE, 'utf8'));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function reportTitles(report) {
  return [
    report.latest?.eventTitle,
    report.data?.event?.titleZh,
    report.data?.event?.title,
  ].filter(Boolean);
}

// 头条和百家号各自独立去重：同一篇内容可以同时发两个平台，但同一平台不重复发相同/相似热点
async function findHotDuplicate(report) {
  return findRecentDuplicate({
    key: String(report.latest?.eventKey || '').trim(),
    titles: reportTitles(report),
    history: await loadHistory(),
    sameKeyHours: dedupeHours(),
    similarHours: similarDedupeHours(),
    platform: 'toutiao',
    excludeDir: report.dir,
  });
}

async function recordHotPublished(report) {
  const history = await loadHistory();
  if (history.some((entry) => entry?.platform === 'toutiao' && entry?.dir === report.dir)) {
    return;
  }
  history.push({
    key: String(report.latest?.eventKey || '').trim(),
    eventTitle: report.latest?.eventTitle || '',
    sourceTitle: report.data?.event?.title || '',
    title: report.title,
    dir: report.dir,
    platform: 'toutiao',
    publishedAt: new Date().toISOString(),
  });
  await fs.mkdir(path.join(ROOT, 'output'), { recursive: true });
  await fs.writeFile(HOT_PUBLISHED_FILE, JSON.stringify(history.slice(-300), null, 2), 'utf8');
}

async function main() {
  const report = await loadReport();
  console.log('准备发布到今日头条：', report.title);
  console.log('图片数量：', report.images.length);

  if (useHot && !process.argv.includes('--force')) {
    const duplicate = await findHotDuplicate(report);
    if (duplicate) {
      console.log(
        JSON.stringify(
          {
            ok: true,
            skipped: true,
            reason:
              duplicate.reason === 'same'
                ? `${dedupeHours()} 小时内已发布过同一热点`
                : `${similarDedupeHours()} 小时内已发布过相似热点`,
            event: report.latest?.eventTitle || '',
            previous: duplicate.entry,
            dir: report.dir,
          },
          null,
          2
        )
      );
      return;
    }
  }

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
  let pageClosed = false;
  page.on('close', () => {
    pageClosed = true;
  });

  try {
    await page.goto(PUBLISH_URL, { waitUntil: 'commit', timeout: 90000 }).catch(() => {});
    await sleep(3000);

    // 如果出现登录页，等待用户登录
    if (/auth\/page\/login/i.test(page.url())) {
      console.log('');
      console.log('====================================================');
      console.log(' 请在弹出的浏览器里登录今日头条（扫码/短信均可）');
      console.log(' 登录成功后脚本会自动继续填标题、传图、发布');
      console.log(' 最多等待 5 分钟');
      console.log('====================================================');
      console.log('');

      try {
        const qrTab = page.getByText('扫码登录', { exact: false }).first();
        if (await qrTab.count()) await qrTab.click({ timeout: 3000 }).catch(() => {});
      } catch {
        /* ignore */
      }

      const deadline = Date.now() + 5 * 60 * 1000;
      let loggedIn = false;

      while (Date.now() < deadline) {
        if (pageClosed) throw new Error('浏览器窗口被关闭，已取消');
        await sleep(2000);
        try {
          if (/auth\/page\/login/i.test(page.url())) continue;
          const editor = await page
            .locator('textarea[placeholder*="标题"], input[placeholder*="标题"], .ProseMirror, [contenteditable="true"]')
            .first()
            .isVisible()
            .catch(() => false);
          if (editor) {
            loggedIn = true;
            break;
          }
        } catch {
          /* page may be navigating */
        }
      }

      if (!loggedIn) throw new Error('登录超时');
      await sleep(4000);
    }

    await page
      .waitForSelector('textarea[placeholder*="文章标题"]', { state: 'visible', timeout: 45000 })
      .catch(() => {});
    await sleep(2000);

    const dump = await dumpEditor(page);
    console.log('编辑器结构已保存：output/toutiao-editor-dump.json');
    console.log('当前 URL：', dump.url);

    // 1) 标题
    const titleLocator = await firstVisible(page, [
      'textarea[placeholder*="标题"]',
      'input[placeholder*="标题"]',
      '[contenteditable="true"][data-placeholder*="标题"]',
      '.article-title textarea',
      '.article-title [contenteditable="true"]',
      'textarea',
    ]);
    if (titleLocator) {
      await titleLocator.click();
      await titleLocator.fill(report.title).catch(() => {});
      console.log('标题已填写');
    } else {
      console.log('未找到标题输入框，请手动填写');
    }

    // 2) 正文图片：清空旧内容 -> 工具栏图片 -> 本地上传 -> 等上传完成 -> 确定
    const editor = page.locator('.ProseMirror').first();
    if (await editor.count().catch(() => 0)) {
      await editor.evaluate((el) => el.focus());
      await page.keyboard.press('Control+A');
      await page.keyboard.press('Backspace');
      await sleep(1000);

      if (useHot) {
        const lines = [
          `${report.data.event?.time || ''} · 热点速递`,
          report.data.introLead || '',
          '#股票投资# #实时国际消息#',
        ].filter(Boolean);
        for (const line of lines) {
          await page.keyboard.insertText(line);
          await page.keyboard.press('Enter');
        }
        await page.keyboard.press('Enter');
      } else if (useReport) {
        const lines = [
          `${report.data.reportLabel || '行情分析'} · ${report.data.stamp || ''}`,
          report.data.article?.opening || '',
          '#股票投资# #实时国际消息#',
        ].filter(Boolean);
        for (const line of lines) {
          await page.keyboard.insertText(line);
          await page.keyboard.press('Enter');
        }
        await page.keyboard.press('Enter');
      } else {
        const introText = useMain
          ? '今日全球市场要点，长图速览。'
          : '隔夜美股与宏观、地缘要闻，长图速览。';
        await page.keyboard.insertText(introText);
        await page.keyboard.press('Enter');
        await page.keyboard.press('Enter');
      }
      await sleep(600);
      console.log('已清空正文并写入引导语');
    }

    const imageButton = page.locator('.syl-toolbar-tool.image button').first();
    if (await imageButton.count().catch(() => 0)) {
      await imageButton.click({ timeout: 5000 }).catch(() => {});
      await sleep(1200);

      let [chooser] = await Promise.all([
        page.waitForEvent('filechooser', { timeout: 7000 }).catch(() => null),
        page.getByText('本地上传', { exact: true }).last().click({ timeout: 5000 }).catch(() => {}),
      ]);

      if (chooser) {
        await chooser.setFiles(report.images);
        console.log('已选择图片，等待上传完成…');

        for (let i = 0; i < 80; i++) {
          const txt = await page.locator('.upload-handler-drag').last().innerText().catch(() => '');
          const m = txt.match(/已上传\s*(\d+)\s*张/);
          if (m && Number(m[1]) >= report.images.length) break;
          await sleep(500);
        }

        const ok = page.locator('.upload-handler-drag button').filter({ hasText: /确定/ }).last();
        if (await ok.count()) {
          await ok.click({ timeout: 8000 }).catch(() => {});
          console.log('已确认插入图片');
        }
        await sleep(4000);
      } else {
        console.log('图片上传未触发文件选择，请手动上传：');
        for (const file of report.images) console.log(' -', file);
      }
    }

    // 3) 封面：头条会自动用正文图做封面；尝试替换成专用 4:3 封面
    const coverArea = page.locator('.article-cover').first();
    if (await coverArea.count().catch(() => 0)) {
      await coverArea.scrollIntoViewIfNeeded().catch(() => {});
      const replace = page.getByText(/编辑替换/).first();
      if (await replace.count().catch(() => 0)) {
        await replace.click({ timeout: 5000 }).catch(() => {});
        await sleep(1500);

        let [coverChooser] = await Promise.all([
          page.waitForEvent('filechooser', { timeout: 6000 }).catch(() => null),
          page.getByText('本地上传', { exact: true }).last().click({ timeout: 5000 }).catch(() => {}),
        ]);

        if (!coverChooser) {
          const inputs = page.locator('input[type=file][accept*="image"]');
          if (await inputs.count().catch(() => 0)) {
            await inputs.last().setInputFiles(report.cover).catch(() => {});
            await sleep(5000);
            const ok = page.locator('.upload-handler-drag button').filter({ hasText: /确定/ }).last();
            if (await ok.count()) await ok.click({ timeout: 8000 }).catch(() => {});
            await sleep(3000);
            console.log('已尝试替换专用封面');
          } else {
            console.log('封面上传未触发文件选择，将使用头条自动封面');
          }
        } else {
          await coverChooser.setFiles(report.cover);
          await sleep(5000);
          const ok = page.locator('.upload-handler-drag button').filter({ hasText: /确定/ }).last();
          if (await ok.count()) await ok.click({ timeout: 8000 }).catch(() => {});
          await sleep(3000);
          console.log('已尝试替换专用封面');
        }
      } else {
        console.log('未找到封面编辑入口，将使用头条自动封面');
      }
    }

    // 4) 发布：固定底栏可能在视口外，直接用 DOM 点击
    page.on('dialog', async (d) => {
      await d.accept().catch(() => {});
    });

    const newPages = [];
    context.on('page', (pg) => {
      newPages.push(pg);
      pg.on('dialog', async (d) => {
        await d.accept().catch(() => {});
      });
    });

    const clickResult = await page
      .evaluate(() => {
        const btn = document.querySelector('button.publish-btn.publish-btn-last');
        if (!btn) return 'not-found';
        btn.scrollIntoView({ block: 'center' });
        btn.click();
        return (btn.innerText || '').trim();
      })
      .catch((err) => `error: ${err.message}`);
    console.log('发布按钮 DOM 点击：', clickResult);
    await sleep(4000);

    let target = page;
    if (newPages.length) {
      target = newPages[newPages.length - 1];
      await target.waitForLoadState('domcontentloaded').catch(() => {});
      await sleep(2500);
    }

    const afterText = await target
      .evaluate(() => (document.body ? document.body.innerText.replace(/\s+/g, ' ').slice(0, 700) : ''))
      .catch(() => '');
    console.log('发布后页面内容：', afterText);

    const confirmResult = await target
      .evaluate(() => {
        const buttons = [...document.querySelectorAll('button')].filter((b) => {
          const r = b.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && /发布|确定|确认/.test(b.innerText || '');
        });
        if (!buttons.length) return null;
        const btn = buttons[buttons.length - 1];
        btn.click();
        return (btn.innerText || '').trim();
      })
      .catch(() => null);
    console.log('确认按钮点击：', confirmResult);
    await sleep(6000);

    await page.screenshot({ path: path.join(ROOT, 'output', 'toutiao-publish.png') });

    const pageText = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')).catch(() => '');
    const success = /发布成功|审核中|已发布/.test(pageText);

    // 记录头条发布历史，供后续轮次判断相同/相似热点
    if (success && useHot) {
      await recordHotPublished(report).catch((err) =>
        console.warn('记录头条发布历史失败：', err.message)
      );
    }

    if (!success && !noWait) {
      console.log('');
      console.log('自动发布可能未完成。请在浏览器中检查内容/封面，确认后点击发布。');
      console.log('窗口将保持打开 10 分钟，发布成功后会自动结束。');

      const deadline = Date.now() + 10 * 60 * 1000;
      while (Date.now() < deadline) {
        if (pageClosed) break;
        await sleep(5000);
        const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ')).catch(() => '');
        if (/发布成功|审核中|已发布/.test(text)) break;
      }
    } else if (!success) {
      console.log('未检测到发布成功提示，请查看截图 output/toutiao-publish.png 确认。');
    }

    console.log('今日头条发布流程结束');
  } catch (err) {
    console.error('今日头条发布失败：', err.message);
    process.exitCode = 1;
  } finally {
    await context.close().catch(() => {});
  }
}

await main();
