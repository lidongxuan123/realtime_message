import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import { config } from '../config.js';
import { setCover, waitForSavedDraft } from './baijiahao.js';

const EDITOR_URL = 'https://baijiahao.baidu.com/builder/rc/edit?type=news&is_from_cms=1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function modalVisible(page) {
  return page
    .evaluate(() =>
      [...document.querySelectorAll('.cheetah-modal-wrap')].some((el) => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      })
    )
    .catch(() => false);
}

async function closeVisibleModals(page) {
  for (let i = 0; i < 3; i++) {
    if (!(await modalVisible(page))) return;
    const cancel = page
      .locator('.cheetah-modal-wrap button')
      .filter({ hasText: /取消|关闭|Close/ })
      .last();
    if (await cancel.count()) {
      await cancel.click({ timeout: 3000 }).catch(() => {});
    } else {
      await page.keyboard.press('Escape').catch(() => {});
    }
    await sleep(600);
  }
}

async function findImageInput(page, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const input = page.locator('input[type="file"][accept="image/*"]').last();
    if (await input.count()) return input;
    await sleep(300);
  }
  return null;
}

/**
 * 通用图片文章发布：标题 + 若干张图片 + 封面，直接发布到百家号。
 */
export async function publishImageArticle({
  title,
  images,
  coverPath = null,
  introHtml = '',
  footerHtml = '',
  prefix = 'image',
  mode = 'publish', // publish | draft
  articleId = null, // 传入则编辑并更新已有文章
}) {
  if (!images?.length) throw new Error('没有可上传的图片');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');

  const context = await chromium.launchPersistentContext(config.profileDir, {
    headless: false,
    viewport: { width: 1440, height: 1000 },
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    args: ['--disable-blink-features=AutomationControlled'],
  });

  const page = context.pages()[0] || (await context.newPage());

  try {
    const targetUrl = articleId ? `${EDITOR_URL}&article_id=${articleId}` : EDITOR_URL;
    await page.goto(targetUrl, { waitUntil: 'commit', timeout: 90000 }).catch(async () => {
      await sleep(2000);
      await page.goto(targetUrl, { waitUntil: 'commit', timeout: 90000 });
    });

    console.log('');
    console.log('请扫码登录（如果显示登录页），5 分钟内有效…');
    console.log('');

    const deadline = Date.now() + 5 * 60 * 1000;
    let ready = false;
    while (Date.now() < deadline) {
      await page.waitForTimeout(2000);
      if (/login|passport|signin|sso/i.test(page.url())) continue;
      const visible = await page
        .locator('#bjhNewsTitle [contenteditable="true"]')
        .first()
        .isVisible()
        .catch(() => false);
      if (visible) {
        ready = true;
        break;
      }
    }
    if (!ready) throw new Error('登录/编辑器未就绪');

    const titleLocator = page.locator('#bjhNewsTitle [contenteditable="true"]').first();
    await titleLocator.click();
    await titleLocator.fill(title);
    await sleep(500);

    let frame = null;
    for (const f of page.frames()) {
      if (f === page.mainFrame()) continue;
      const editable = await f.evaluate(() => document.body && document.body.isContentEditable).catch(() => false);
      if (editable) {
        frame = f;
        break;
      }
    }
    if (!frame) throw new Error('未找到正文编辑器');

    await frame.evaluate((html) => {
      const editor = window.editor || window.parent.UE_V2?.instants?.ueditorInstant0;
      editor.setContent(html || '<p><br></p>');
    }, introHtml);
    await sleep(800);

    const imgCount = async () =>
      frame.evaluate(() => {
        const editor = window.editor || window.parent.UE_V2?.instants?.ueditorInstant0;
        const content = editor && editor.getContent ? editor.getContent() : '';
        return (content.match(/<img/gi) || []).length;
      });

    let inserted = 0;

    for (const file of images) {
      const before = await imgCount();

      await frame.click('body');
      await page.keyboard.press('Control+End');
      await sleep(300);

      await closeVisibleModals(page);
      await page.locator('.edui-for-insertimage').first().click();
      await sleep(800);

      let fileInput = await findImageInput(page, 5000);
      if (!fileInput) {
        // 第一次点击可能被残留弹窗吃掉，再点一次
        await closeVisibleModals(page);
        await page.locator('.edui-for-insertimage').first().click().catch(() => {});
        fileInput = await findImageInput(page, 5000);
      }
      if (!fileInput) {
        await page
          .screenshot({ path: `output/${prefix}-${stamp}-upload-input-missing.png` })
          .catch(() => {});
        throw new Error('未找到图片上传输入框');
      }
      await fileInput.setInputFiles(file);

      let uploaded = false;
      for (let i = 0; i < 40; i++) {
        await sleep(500);
        const modalText = await page
          .locator('.cheetah-modal-wrap')
          .last()
          .innerText()
          .catch(() => '');
        if (/上传成功/.test(modalText)) {
          uploaded = true;
          break;
        }
      }

      const confirm = page
        .locator('.cheetah-modal-wrap button')
        .filter({ hasText: /确认/ })
        .last();
      if (await confirm.count()) {
        await confirm.click({ timeout: 8000 }).catch(() => {});
      }
      await sleep(2500);

      for (let i = 0; i < 20; i++) {
        if (!(await modalVisible(page))) break;
        await sleep(500);
      }
      await closeVisibleModals(page);

      const count = await imgCount();
      console.log(
        `${path.basename(file)} 上传${uploaded ? '成功' : '超时'}，正文图片数：${count}（之前 ${before}）`
      );
      if (count > before) inserted++;
    }

    if (footerHtml) {
      await frame.click('body');
      await page.keyboard.press('Control+End');
      await frame.evaluate((html) => {
        const editor = window.editor || window.parent.UE_V2?.instants?.ueditorInstant0;
        editor.execCommand('insertHtml', html);
      }, footerHtml);
      await sleep(800);
    }

    await page.screenshot({ path: `output/${prefix}-${stamp}-filled.png` });

    let coverOk = false;
    if (coverPath) {
      coverOk = await setCover(page, coverPath, stamp);
      console.log('封面设置：', coverOk ? '成功' : '未完成');
    }

    // 存草稿：只保存到百家号草稿箱，不公开发布
    if (mode === 'draft') {
      let draftBtn = page.getByRole('button', { name: /存草稿/ }).first();
      if (!(await draftBtn.count())) {
        draftBtn = page.locator('button', { hasText: /存草稿/ }).last();
      }
      if (!(await draftBtn.count())) throw new Error('未找到“存草稿”按钮');

      await draftBtn.click({ timeout: 15000 }).catch((err) => {
        console.error('存草稿按钮点击失败：', err.message);
      });
      await sleep(2500);

      const confirm = page
        .locator('.cheetah-modal-wrap button')
        .filter({ hasText: /确定|保存/ })
        .last();
      if (await confirm.count()) {
        await confirm.click({ timeout: 8000 }).catch(() => {});
      }
      await sleep(1500);

      const saved = await waitForSavedDraft(page, title, 30000);
      await page.screenshot({ path: `output/${prefix}-${stamp}-draft.png` }).catch(() => {});

      return {
        ok: saved,
        mode,
        action: saved ? 'draft' : 'draft-not-saved',
        title,
        insertedImages: inserted,
        cover: coverOk,
        article: null,
        screenshot: `output/${prefix}-${stamp}-draft.png`,
      };
    }

    let publishBtn = page.locator('button[data-testid="publish-btn"]').first();
    if (!(await publishBtn.count())) {
      publishBtn = page.getByRole('button', { name: /发布|更新/ }).last();
    }
    if (!(await publishBtn.count())) throw new Error('未找到发布按钮');

    await publishBtn.click({ timeout: 15000 }).catch((err) => {
      console.error('发布按钮点击失败：', err.message);
    });
    await sleep(2000);

    const confirmPublish = page
      .locator('.cheetah-modal-wrap button')
      .filter({ hasText: /发布|更新|确定|确认/ })
      .last();
    if (await confirmPublish.count()) {
      await confirmPublish.click({ timeout: 8000 }).catch(() => {});
    }
    await sleep(5000);

    await page.screenshot({ path: `output/${prefix}-${stamp}-published.png` });

    const norm = (s) => String(s || '').replace(/\s+/g, '');
    const key = norm(title).slice(0, 12);

    let hit = null;
    for (let i = 0; i < 12; i++) {
      const result = await page
        .evaluate(async () => {
          const res = await fetch(
            '/pcui/article/lists?currentPage=1&pageSize=20&search=&type=&collection=' +
              '&startDate=&endDate=&clearBeforeFetch=true&dynamic=',
            { credentials: 'include' }
          );
          return await res.json();
        })
        .catch(() => null);

      hit = (result?.data?.list || []).find((x) => norm(x.title).includes(key)) || null;
      if (hit) break;
      await sleep(3000);
    }

    return {
      ok: !!hit,
      title,
      insertedImages: inserted,
      cover: coverOk,
      article: hit
        ? {
            id: hit.article_id,
            status: hit.status,
            nid: hit.nid,
            feed_id: hit.feed_id,
            title: hit.title,
          }
        : null,
      screenshot: `output/${prefix}-${stamp}-published.png`,
    };
  } finally {
    await context.close().catch(() => {});
  }
}
