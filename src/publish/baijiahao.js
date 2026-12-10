import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from '../config.js';

// 新版图文编辑器必须带 is_from_cms=1，否则页面空白
const EDITOR_URL = 'https://baijiahao.baidu.com/builder/rc/edit?type=news&is_from_cms=1';

const TITLE_SELECTOR = '#bjhNewsTitle [contenteditable="true"]';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 发布到百家号。
 * mode: draft（存草稿，默认）| publish（直接发布）| off
 */
export async function publishToBaijiahao({
  title,
  html,
  text,
  mode = config.publishMode,
  coverPath = null,
  articleId = null,
  context: providedContext = null,
  page: providedPage = null,
}) {
  if (mode === 'off') return { ok: true, mode, skipped: true };

  let chromium;
  if (!providedContext) {
    try {
      ({ chromium } = await import('playwright'));
    } catch {
      throw new Error('未安装 Playwright，请先执行：npm i && npx playwright install chromium');
    }
  }

  await fs.mkdir(config.outputDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');

  let context = providedContext;
  const ownContext = !context;

  if (!context) {
    // 手动模式必须显示浏览器，由用户点保存/发布并处理验证码
    const headless = mode === 'manual' ? false : config.headless;
    context = await chromium.launchPersistentContext(config.profileDir, {
      headless,
      viewport: { width: 1440, height: 960 },
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
      args: ['--disable-blink-features=AutomationControlled'],
    });
  }

  const page = providedPage || context.pages()[0] || (await context.newPage());

  const targetUrl = articleId ? `${EDITOR_URL}&article_id=${articleId}` : EDITOR_URL;

  try {
    const onTarget = articleId
      ? page.url().includes(`article_id=${articleId}`)
      : /\/builder\/rc\/edit/.test(page.url());

    if (!onTarget) {
      await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    }

    if (/passport|login|signin|sso/i.test(page.url())) {
      throw new Error('百家号未登录：请运行 npm run login 或使用 npm run login:publish 扫码登录');
    }

    // 1) 等编辑器渲染（新版页面约 10 秒）
    const titleLocator = page.locator(TITLE_SELECTOR).first();
    await titleLocator.waitFor({ state: 'visible', timeout: 45000 });
    await sleep(1200);

    await titleLocator.click();
    await titleLocator.fill(title);
    await sleep(500);

    // 2) 正文：UEditor 在 iframe 里，优先调用编辑器实例 setContent
    const frame = await findEditableFrame(page);
    if (!frame) throw new Error('未找到正文编辑器（UEditor iframe）');

    const inserted = await frame.evaluate((articleHtml) => {
      const editor = window.editor || window.parent.UE_V2?.instants?.ueditorInstant0;
      if (!editor) return { ok: false, reason: '未找到 UEditor 实例' };
      try {
        if (typeof editor.setContent === 'function') {
          // 编辑已有文章时，先清空旧内容，避免旧表格残留
          editor.setContent('');
          editor.setContent(articleHtml);
        } else {
          editor.execCommand('selectAll');
          editor.execCommand('insertHtml', articleHtml);
        }
        if (typeof editor.fireEvent === 'function') editor.fireEvent('contentchange');
        document.body.dispatchEvent(
          new InputEvent('input', { bubbles: true, inputType: 'insertText' })
        );
        document.body.dispatchEvent(new Event('change', { bubbles: true }));
      } catch (err) {
        return { ok: false, reason: err.message };
      }
      return { ok: true, textLen: (document.body.innerText || '').trim().length };
    }, html);

    if (!inserted.ok) throw new Error(`正文写入失败：${inserted.reason}`);
    if (inserted.textLen < 80) throw new Error('正文写入后内容为空，请检查编辑器结构');

    await sleep(2500);

    // 3) 设置每日封面（日期 + 财经早报）
    let coverResult = false;
    if (coverPath) {
      coverResult = await setCover(page, coverPath, stamp);
      console.log('[cover] 封面设置：', coverResult ? '成功' : '未完成（可在浏览器里手动补）');
    }

    await screenshot(page, `baijiahao-${stamp}-filled.png`);

    // 手动模式：内容已填好，等待用户在浏览器里点保存/发布（可处理验证码）
    if (mode === 'manual') {
      console.log('');
      console.log('====================================================');
      console.log(' 浏览器已打开，标题和正文已自动填好。');
      console.log(' 请在浏览器中点击「存草稿」或「发布」。');
      console.log(' 如出现验证码/滑块，请手动完成。');
      console.log(' 保存成功后脚本会自动检测并关闭浏览器（最多等 10 分钟）。');
      console.log('====================================================');
      console.log('');

      const saved = await waitForSavedDraft(page, title, 10 * 60 * 1000);
      const shot = await screenshot(page, `baijiahao-${stamp}-manual.png`);

      return {
        ok: saved,
        mode,
        action: saved ? 'manual-saved' : 'manual-timeout',
        url: page.url(),
        screenshot: shot,
        textLen: inserted.textLen,
      };
    }

    // 3) 存草稿 / 发布（先清理可能残留的弹窗）
    await settleModals(page, stamp);

    let action = 'none';
    if (mode === 'draft') {
      const draftBtn = page.getByRole('button', { name: /存草稿/ }).first();
      if (!(await draftBtn.count())) throw new Error('未找到“存草稿”按钮');
      try {
        await draftBtn.click({ timeout: 10000 });
      } catch (err) {
        const shot = await screenshot(page, `baijiahao-${stamp}-draft-blocked.png`);
        return {
          ok: false,
          mode,
          action: 'blocked-by-modal',
          error: err.message,
          url: page.url(),
          screenshot: shot,
          textLen: inserted.textLen,
        };
      }
      await sleep(2500);

      const saved = await waitForSavedDraft(page, title, 30000);
      if (!saved) {
        const shot = await screenshot(page, `baijiahao-${stamp}-draft-failed.png`);
        return {
          ok: false,
          mode,
          action: 'draft-not-saved',
          url: page.url(),
          screenshot: shot,
          textLen: inserted.textLen,
        };
      }
      action = 'draft';
    } else if (mode === 'publish') {
      let publishBtn = page.locator('button[data-testid="publish-btn"]').first();
      if (!(await publishBtn.count())) {
        publishBtn = page.getByRole('button', { name: /发布|更新/ }).last();
      }
      if (!(await publishBtn.count())) throw new Error('未找到“发布/更新”按钮');
      try {
        await publishBtn.click({ timeout: 10000 });
      } catch (err) {
        const shot = await screenshot(page, `baijiahao-${stamp}-publish-blocked.png`);
        return {
          ok: false,
          mode,
          action: 'blocked-by-modal',
          error: err.message,
          url: page.url(),
          screenshot: shot,
          textLen: inserted.textLen,
        };
      }
      await sleep(2000);
      // 发布设置弹窗里的确认按钮（若出现）
      await settleModals(page, stamp);
      await clickAny(page, [/确认发布/, /^发布$/, /^确定$/]);
      await sleep(3000);

      const saved = await waitForSavedDraft(page, title, 30000);
      if (!saved) {
        const shot = await screenshot(page, `baijiahao-${stamp}-publish-failed.png`);
        return {
          ok: false,
          mode,
          action: 'publish-not-confirmed',
          url: page.url(),
          screenshot: shot,
          textLen: inserted.textLen,
        };
      }
      action = 'publish';
    }

    const shot = await screenshot(page, `baijiahao-${stamp}-${action}.png`);
    return { ok: true, mode, action, url: page.url(), screenshot: shot, textLen: inserted.textLen };
  } finally {
    if (ownContext) await context.close().catch(() => {});
  }
}

async function findEditableFrame(page) {
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    try {
      const editable = await frame.evaluate(
        () => !!(document.body && document.body.isContentEditable)
      );
      if (editable) return frame;
    } catch {
      /* 跨域 iframe 忽略 */
    }
  }
  return null;
}

/** 在编辑器里上传每日封面（日期 + 财经早报） */
export async function setCover(page, coverPath, stamp) {
  try {
    const trigger = await firstTextButton(page, [/选择封面/, /设置封面/, /更换封面/, /上传封面/]);
    if (!trigger) {
      console.log('[cover] 未找到封面入口');
      return false;
    }
    await trigger.click();
    await sleep(1800);
    await screenshot(page, `baijiahao-${stamp}-cover-dialog.png`);

    // 有些弹窗需要先切到「本地上传」
    await clickAny(page, [/本地上传/, /上传图片/, /本地图片/]);
    await sleep(800);

    let fileInput = null;
    const scoped = page.locator(
      '[role="dialog"] input[type="file"], .cheetah-modal input[type="file"], [class*="modal"] input[type="file"]'
    );
    if (await scoped.count()) fileInput = scoped.last();

    if (!fileInput) {
      for (const frame of page.frames()) {
        const inputs = frame.locator('input[type="file"]');
        if (await inputs.count()) {
          fileInput = inputs.last();
          break;
        }
      }
    }

    if (!fileInput) {
      console.log('[cover] 未找到封面上传输入框');
      return false;
    }

    await fileInput.setInputFiles(coverPath);
    await sleep(3500);
    await screenshot(page, `baijiahao-${stamp}-cover-uploaded.png`);

    // 弹窗底部的「确定 (1)」按钮文本带数量，不能用精确匹配
    const confirm = page
      .locator('.cheetah-modal-wrap button')
      .filter({ hasText: /确定|完成|下一步/ })
      .last();
    if (await confirm.count()) {
      await confirm.click({ timeout: 8000 }).catch(() => {});
      await sleep(2500);
    }

    // 可能还有第二层裁剪确认 / 异步弹窗
    await clickAny(page, [/确定\s*\(/, /^完成$/, /^保存$/]);
    await sleep(1500);

    const settled = await settleModals(page, stamp);
    await screenshot(page, `baijiahao-${stamp}-cover-done.png`);
    return settled;
  } catch (err) {
    console.log('[cover] 设置失败：', err.message);
    await screenshot(page, `baijiahao-${stamp}-cover-error.png`);
    return false;
  }
}

async function visibleModal(page) {
  return page
    .evaluate(() =>
      [...document.querySelectorAll('.cheetah-modal-wrap')].some((el) => {
        const rect = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          style.display !== 'none' &&
          style.visibility !== 'hidden'
        );
      })
    )
    .catch(() => false);
}

/** 点击弹窗里的确定/完成/发布，直到弹窗关闭 */
async function settleModals(page, stamp, attempts = 4) {
  for (let i = 0; i < attempts; i++) {
    if (!(await visibleModal(page))) return true;
    await screenshot(page, `baijiahao-${stamp}-modal-${i}.png`);

    const modal = page.locator('.cheetah-modal-wrap').last();
    const confirm = modal
      .locator('button')
      .filter({ hasText: /确定|完成|发布|下一步|确认|保存|我知道了/ })
      .last();

    let clicked = false;
    if (await confirm.count()) {
      clicked = await confirm
        .click({ timeout: 6000 })
        .then(() => true)
        .catch(() => false);
    }

    if (!clicked) {
      const close = modal
        .locator('button[aria-label="Close"], button[class*="close"]')
        .last();
      if (await close.count()) {
        clicked = await close
          .click({ timeout: 4000 })
          .then(() => true)
          .catch(() => false);
      }
    }

    if (!clicked) return false;
    await sleep(2000);
  }

  return !(await visibleModal(page));
}

async function firstTextButton(page, patterns) {
  for (const pattern of patterns) {
    const candidates = [
      page.getByText(pattern),
      page.locator('button', { hasText: pattern }),
      page.getByRole('button', { name: pattern }),
    ];

    for (const locator of candidates) {
      const count = await locator.count().catch(() => 0);
      // 从后往前找，优先点最内层的文字节点
      for (let i = count - 1; i >= 0; i--) {
        const el = locator.nth(i);
        try {
          if (await el.isVisible()) return el;
        } catch {
          /* 继续尝试 */
        }
      }
    }
  }
  return null;
}

async function screenshot(page, name) {
  const file = path.join(config.outputDir, name);
  await page.screenshot({ path: file }).catch(() => {});
  return file;
}

/** 手动模式下轮询草稿/作品列表，确认用户是否已保存成功 */
export async function waitForSavedDraft(page, title, timeoutMs) {
  const start = Date.now();
  const key = String(title).replace(/\s+/g, '').slice(0, 10);

  while (Date.now() - start < timeoutMs) {
    await sleep(5000);
    try {
      const json = await page.evaluate(async () => {
        const res = await fetch(
          '/pcui/article/lists?currentPage=1&pageSize=20&search=&type=&collection=' +
            '&startDate=&endDate=&clearBeforeFetch=true&dynamic=',
          { credentials: 'include' }
        );
        return await res.json();
      });
      const list = json?.data?.list || [];
      if (list.some((item) => String(item.title || '').replace(/\s+/g, '').includes(key))) {
        return true;
      }
    } catch {
      /* 页面可能在跳转，继续等待 */
    }
  }
  return false;
}

async function clickAny(page, patterns) {
  for (const pattern of patterns) {
    const candidates = [
      page.getByRole('button', { name: pattern }),
      page.locator('button', { hasText: pattern }),
      page.getByText(pattern),
    ];
    for (const locator of candidates) {
      const first = locator.first();
      try {
        if ((await first.count()) && (await first.isVisible())) {
          await first.click({ timeout: 5000 });
          return true;
        }
      } catch {
        /* 继续尝试 */
      }
    }
  }
  return false;
}
