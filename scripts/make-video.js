import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { EdgeTTS } from '@andresaya/edge-tts';
import { loadLatest } from '../src/publish/export.js';

const require = createRequire(import.meta.url);
const ffmpeg = require('@ffmpeg-installer/ffmpeg');
const FFMPEG = ffmpeg.path;
const ROOT = path.resolve('.');
const VOICE = process.env.TTS_VOICE || 'zh-CN-XiaoxiaoNeural';
const TTS_OPTIONS = {};
if (process.env.TTS_RATE) TTS_OPTIONS.rate = process.env.TTS_RATE;
if (process.env.TTS_PITCH) TTS_OPTIONS.pitch = process.env.TTS_PITCH;
if (process.env.TTS_VOLUME) TTS_OPTIONS.volume = process.env.TTS_VOLUME;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const isNum = (v) => v != null && Number.isFinite(Number(v));
const n = (v, d = 2) => (isNum(v) ? Number(v).toFixed(d) : '—');

function pctW(v) {
  if (!isNum(v)) return '数据暂缺';
  const x = Math.abs(Number(v)) < 0.005 ? 0 : Number(v);
  if (x === 0) return '持平';
  return `${x > 0 ? '上涨' : '下跌'}${Math.abs(x).toFixed(2)}%`;
}

function usdW(v) {
  if (!isNum(v)) return '数据暂缺';
  const x = Number(v);
  if (x >= 1e12) return `${(x / 1e12).toFixed(2)}万亿美元`;
  if (x >= 1e8) return `${(x / 1e8).toFixed(2)}亿美元`;
  return `${(x / 1e4).toFixed(2)}万美元`;
}

function short(s, len = 46) {
  return String(s || '')
    .replace(/[【】\n\r]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, len);
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG, args, { cwd: ROOT, windowsHide: true });
    let err = '';
    child.stderr.on('data', (d) => {
      err += d.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg 退出码 ${code}\n${err.slice(-900)}`));
    });
  });
}

function probeDuration(file) {
  return new Promise((resolve) => {
    const child = spawn(FFMPEG, ['-i', file], { cwd: ROOT, windowsHide: true });
    let err = '';
    child.stderr.on('data', (d) => {
      err += d.toString();
    });
    child.on('close', () => {
      const m = err.match(/Duration:\s*(\d+):(\d+):([\d.]+)/);
      resolve(m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + parseFloat(m[3]) : 3);
    });
  });
}

function probeImageSize(file) {
  return new Promise((resolve) => {
    const child = spawn(FFMPEG, ['-i', file], { cwd: ROOT, windowsHide: true });
    let err = '';
    child.stderr.on('data', (d) => {
      err += d.toString();
    });
    child.on('close', () => {
      const m = err.match(/(\d{2,5})x(\d{2,5})/);
      resolve(m ? { width: Number(m[1]), height: Number(m[2]) } : { width: 1200, height: 900 });
    });
  });
}

async function synthesize(text, basePath) {
  const cached = `${basePath}.mp3`;
  try {
    const stat = await fs.stat(cached);
    if (stat.size > 1000) {
      return { file: cached, duration: await probeDuration(cached) };
    }
  } catch {
    /* 没有缓存，重新合成 */
  }

  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const tts = new EdgeTTS();
      await tts.synthesize(text, VOICE, TTS_OPTIONS);
      const file = await tts.toFile(basePath);
      let duration = tts.getDuration();
      if (!duration || duration < 0.5) duration = await probeDuration(file);
      return { file, duration: Number(duration) };
    } catch (err) {
      lastErr = err;
      await sleep(1200 * attempt);
    }
  }
  throw lastErr;
}

function buildScripts(d) {
  const a = d.ashare || {};
  const sh = a.indices?.find((i) => i.name.includes('上证'));
  const sz = a.indices?.find((i) => i.name.includes('深证'));
  const cy = a.indices?.find((i) => i.name.includes('创业板'));
  const kdj = a.kdj?.['上证指数'];

  const us = d.us || {};
  const nas = us.indices?.find((i) => i.name === '纳斯达克');
  const spx = us.indices?.find((i) => i.name === '标普500');
  const dji = us.indices?.find((i) => i.name === '道琼斯');
  const nvda = us.giants?.find((g) => g.symbol === 'NVDA') || us.giants?.[0];
  const tsla = us.giants?.find((g) => g.symbol === 'TSLA') || us.giants?.[1];

  const c = d.crypto || {};
  const btc = c.top10?.find((x) => x.symbol === 'BTC');
  const fear = c.fear;

  const gold = d.futures?.find((f) => f.name.includes('黄金'));
  const silver = d.futures?.find((f) => f.name.includes('白银'));
  const oil = d.futures?.find((f) => f.name.includes('原油'));
  const lithium = d.futures?.find((f) => f.name.includes('碳酸锂'));

  const usd = d.forex?.find((f) => f.name === '美元');
  const eur = d.forex?.find((f) => f.name === '欧元');
  const jpy = d.forex?.find((f) => f.name === '日元');

  const ov = d.macro?.overseas?.[0];
  const dom = d.macro?.domestic?.[0];

  const aParts = [];
  if (sh) aParts.push(`上证指数${n(sh.price)}点，${pctW(sh.pct)}`);
  if (sz) aParts.push(`深证成指${n(sz.price)}点，${pctW(sz.pct)}`);
  if (cy) aParts.push(`创业板指${n(cy.price)}点，${pctW(cy.pct)}`);

  const aText = aParts.length ? `A股方面，${aParts.join('；')}。` : 'A股方面，数据暂缺。';
  const limitText = a.limit ? `涨停${a.limit.ztCount}家，跌停${a.limit.dtCount}家。` : '';
  const kdjText = kdj ? `大盘KDJ处于${kdj.state}，${kdj.trend}。` : '';

  const usParts = [];
  if (nas) usParts.push(`纳斯达克${pctW(nas.pct)}`);
  if (spx) usParts.push(`标普500${pctW(spx.pct)}`);
  if (dji) usParts.push(`道琼斯${pctW(dji.pct)}`);
  const giantsText =
    nvda || tsla
      ? `七大巨头中，${nvda ? `${nvda.name}${pctW(nvda.pct)}` : ''}${
          nvda && tsla ? '，' : ''
        }${tsla ? `${tsla.name}${pctW(tsla.pct)}` : ''}。`
      : '';

  const cryptoText = c.global
    ? `币圈方面，总市值${usdW(c.global.totalMcap)}。${
        btc ? `比特币现价${n(btc.price)}美元，24小时${pctW(btc.pct24)}。` : ''
      }${fear ? `恐慌贪婪指数${fear.value}，${fear.label}。` : ''}`
    : '币圈方面，数据暂缺。';

  const fParts = [];
  if (gold) fParts.push(`黄金${pctW(gold.pct)}`);
  if (silver) fParts.push(`白银${pctW(silver.pct)}`);
  if (oil) fParts.push(`原油${pctW(oil.pct)}`);
  if (lithium) fParts.push(`碳酸锂${pctW(lithium.pct)}`);
  const futuresText = fParts.length ? `期货方面，${fParts.join('，')}。` : '期货方面，数据暂缺。';

  const fxParts = [];
  if (usd) fxParts.push(`一美元兑人民币${n(usd.price, 4)}元，${pctW(usd.pct)}`);
  if (eur) fxParts.push(`一欧元兑人民币${n(eur.price, 4)}元`);
  if (jpy) fxParts.push(`一百日元兑人民币${n(jpy.per100, 2)}元`);
  const forexText = fxParts.length ? `外汇方面，${fxParts.join('；')}。` : '外汇方面，数据暂缺。';

  const macroText = `宏观方面，海外关注：${short(ov?.title) || '暂无重点'}。国内关注：${
    short(dom?.title) || '暂无重点'
  }。`;

  return [
    `今天是${d.displayDate}，欢迎收听前沿分析全球市场早报。快速带你看完A股、美股、币圈、期货、外汇和宏观要点。`,
    aText + limitText + kdjText,
    usParts.length ? `美股方面，${usParts.join('，')}。${giantsText}` : '美股方面，数据暂缺。',
    cryptoText,
    futuresText,
    forexText,
    macroText,
    '以上是今天的市场速览。数据仅供参考，不构成投资建议。投资有风险，入市需谨慎。',
  ];
}

async function renderSegment({ image, audio, duration, width, height, out }) {
  const fadeOut = Math.max(0.6, duration - 0.45).toFixed(2);
  const aFadeOut = Math.max(0.3, duration - 0.4).toFixed(2);
  const dur = duration.toFixed(2);

  const { width: imgW, height: imgH } = await probeImageSize(image);
  const scaledH = imgH * (width / imgW);
  const usePan = scaledH > height + 60;

  let videoFilter;
  if (usePan) {
    // 长图：按宽度铺满，随时间缓慢向下平移
    videoFilter =
      `[0:v]scale=${width}:-2,` +
      `crop=${width}:${height}:0:max(0\\,min((ih-${height})*t/${dur}\\,ih-${height})),` +
      `setsar=1,fade=t=in:st=0:d=0.4,fade=t=out:st=${fadeOut}:d=0.45,format=yuv420p[v]`;
  } else {
    // 短图：模糊背景 + 居中显示
    videoFilter =
      `[0:v]split=2[bg][fg];` +
      `[bg]scale=${width}:${height}:force_original_aspect_ratio=increase,` +
      `crop=${width}:${height},boxblur=24:2[bg2];` +
      `[fg]scale=${width}:${height}:force_original_aspect_ratio=decrease[fg2];` +
      `[bg2][fg2]overlay=(W-w)/2:(H-h)/2,setsar=1,` +
      `fade=t=in:st=0:d=0.4,fade=t=out:st=${fadeOut}:d=0.45,format=yuv420p[v]`;
  }

  const filter =
    `${videoFilter};` +
    `[1:a]apad,atrim=0:${dur},` +
    `afade=t=in:st=0:d=0.2,afade=t=out:st=${aFadeOut}:d=0.4[a]`;

  await runFfmpeg([
    '-y',
    '-loop',
    '1',
    '-framerate',
    '30',
    '-i',
    image,
    '-i',
    audio,
    '-filter_complex',
    filter,
    '-map',
    '[v]',
    '-map',
    '[a]',
    '-t',
    duration.toFixed(2),
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '20',
    '-r',
    '30',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-ar',
    '44100',
    '-ac',
    '2',
    out,
  ]);
}

async function concatSegments(files, out, key) {
  const listPath = path.join(path.dirname(out), `concat-${key}.txt`);
  const list = files
    .map((f) => `file '${f.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`)
    .join('\n');
  await fs.writeFile(listPath, list, 'utf8');

  try {
    await runFfmpeg([
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listPath,
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      out,
    ]);
  } catch {
    await runFfmpeg([
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      listPath,
      '-c:v',
      'libx264',
      '-preset',
      'medium',
      '-crf',
      '20',
      '-c:a',
      'aac',
      '-b:a',
      '128k',
      '-movflags',
      '+faststart',
      out,
    ]);
  }
}

async function main() {
  const latest = await loadLatest();
  if (!latest) {
    console.error('还没有生成早报，请先运行：npm run generate');
    process.exit(1);
  }

  const data = JSON.parse(await fs.readFile(path.join(latest.dir, 'data.json'), 'utf8'));
  const imagesDir = path.join(latest.dir, 'images');
  const manifestPath = path.join(imagesDir, 'manifest.json');

  try {
    await fs.access(manifestPath);
  } catch {
    console.log('未找到长图，正在自动生成…');
    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ['scripts/make-images.js'], {
        cwd: ROOT,
        stdio: 'inherit',
      });
      child.on('error', reject);
      child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`make-images 退出码 ${code}`))));
    });
  }

  const texts = buildScripts(data);
  const imageNames = [
    '00-header.png',
    '01-ashare.png',
    '02-us.png',
    '03-crypto.png',
    '04-futures.png',
    '05-forex.png',
    '06-macro.png',
  ];
  const coverPath = path.join(latest.dir, 'cover.png');

  const audioDir = path.join(latest.dir, 'audio');
  await fs.mkdir(audioDir, { recursive: true });

  const segments = [];
  for (let i = 0; i < texts.length; i++) {
    const image =
      i < imageNames.length ? path.join(imagesDir, imageNames[i]) : coverPath;
    const key = crypto
      .createHash('md5')
      .update(`${VOICE}|${JSON.stringify(TTS_OPTIONS)}|${texts[i]}`)
      .digest('hex')
      .slice(0, 8);
    const base = path.join(audioDir, `${String(i).padStart(2, '0')}-${key}`);
    const { file, duration } = await synthesize(texts[i], base);
    const total = Math.max(2.6, duration + 0.7);
    segments.push({ image, audio: file, duration: total });
    console.log(`配音 ${i + 1}/${texts.length}：${path.basename(file)} ${duration.toFixed(2)}s`);
  }

  const videoDir = path.join(latest.dir, 'video');
  const tmpDir = path.join(latest.dir, 'video-tmp');
  await fs.mkdir(videoDir, { recursive: true });
  await fs.mkdir(tmpDir, { recursive: true });

  const aspects = [
    { key: '9x16', width: 1080, height: 1920 },
    { key: '16x9', width: 1920, height: 1080 },
  ];

  const outputs = [];
  for (const aspect of aspects) {
    const files = [];
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const out = path.join(tmpDir, `${aspect.key}-${String(i).padStart(2, '0')}.mp4`);
      await renderSegment({
        image: seg.image,
        audio: seg.audio,
        duration: seg.duration,
        width: aspect.width,
        height: aspect.height,
        out,
      });
      files.push(out);
      console.log(`${aspect.key} 片段 ${i + 1}/${segments.length}`);
    }

    const finalPath = path.join(videoDir, `video-${aspect.key}.mp4`);
    await concatSegments(files, finalPath, aspect.key);
    outputs.push(finalPath);
    console.log(`输出：${finalPath}`);
  }

  await fs.rm(tmpDir, { recursive: true, force: true });

  console.log('');
  console.log('视频生成完成：');
  for (const file of outputs) console.log(' -', file);
}

await main();
