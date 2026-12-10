import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { config } from './config.js';
import { runDaily, startScheduler } from './scheduler.js';
import { loadLatest } from './publish/export.js';
import { publishToBaijiahao } from './publish/baijiahao.js';

const app = express();
app.use(express.json());

let busy = false;

function guard(req, res, next) {
  if (!config.adminToken) return next();
  const token = req.headers['x-admin-token'] || req.query.token;
  if (token !== config.adminToken) {
    return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  next();
}

app.get('/health', (req, res) => {
  res.json({ ok: true, time: new Date().toISOString(), cron: config.cron, publishMode: config.publishMode });
});

app.get('/api/latest', async (req, res) => {
  const latest = await loadLatest();
  res.json({ ok: true, latest });
});

app.get('/preview', async (req, res) => {
  const latest = await loadLatest();
  if (!latest) return res.status(404).send('还没有生成早报，请先 POST /api/generate');
  try {
    const html = await fs.readFile(path.join(latest.dir, 'page.html'), 'utf8');
    res.type('html').send(html);
  } catch {
    res.status(404).send('预览文件不存在');
  }
});

app.post('/api/generate', guard, async (req, res) => {
  if (busy) return res.status(409).json({ ok: false, error: '任务执行中，请稍候' });
  busy = true;
  try {
    const result = await runDaily({ publish: false });
    res.json(result);
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    busy = false;
  }
});

app.post('/api/publish', guard, async (req, res) => {
  if (busy) return res.status(409).json({ ok: false, error: '任务执行中，请稍候' });
  busy = true;
  try {
    const latest = await loadLatest();
    if (!latest) return res.status(404).json({ ok: false, error: '还没有生成早报，请先生成' });
    const [html, text] = await Promise.all([
      fs.readFile(path.join(latest.dir, 'article.html'), 'utf8'),
      fs.readFile(path.join(latest.dir, 'article.txt'), 'utf8'),
    ]);
    const coverPath = path.join(latest.dir, 'cover.png');
    let cover = null;
    try {
      await fs.access(coverPath);
      cover = coverPath;
    } catch {
      /* 没有封面就跳过 */
    }
    const result = await publishToBaijiahao({
      title: latest.title,
      html,
      text,
      coverPath: cover,
    });
    res.json({ ok: true, latest, publish: result });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  } finally {
    busy = false;
  }
});

app.use('/output', express.static(config.outputDir));

app.get('/', async (req, res) => {
  const latest = await loadLatest();
  const status = latest
    ? `最近生成：${latest.generatedAt || latest.dateKey} · <a href="/preview" target="_blank">查看预览</a>`
    : '还没有生成记录';
  res.type('html').send(`<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>前沿分析 · 早报控制台</title>
<style>
  body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;
    background:linear-gradient(135deg,#faf8ff,#fff1f7 55%,#f0fdfa);min-height:100vh;color:#171730}
  .wrap{max-width:720px;margin:0 auto;padding:48px 20px}
  .hero{background:linear-gradient(135deg,#7c3aed,#a855f7 40%,#ec4899);border-radius:24px;
    padding:28px;color:#fff;box-shadow:0 18px 40px rgba(124,58,237,.28)}
  .hero h1{margin:0 0 6px;font-size:26px}
  .hero p{margin:0;opacity:.9;font-size:13px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:18px 0}
  .card{background:#fff;border:1px solid #efe8ff;border-radius:18px;padding:18px;
    box-shadow:0 10px 24px rgba(124,58,237,.06)}
  .card h3{margin:0 0 6px;font-size:14px;color:#7a7a8e;font-weight:700}
  .card .v{font-size:15px;font-weight:700}
  button{border:0;border-radius:14px;padding:12px 16px;font-size:14px;font-weight:800;cursor:pointer;
    background:linear-gradient(135deg,#7c3aed,#ec4899);color:#fff;margin-right:10px;
    box-shadow:0 8px 18px rgba(124,58,237,.25)}
  button.ghost{background:#fff;color:#7c3aed;border:1px solid #e6d9ff;box-shadow:none}
  pre{background:#171730;color:#d7fbe8;border-radius:14px;padding:16px;font-size:12px;
    line-height:1.6;overflow:auto;max-height:280px}
  a{color:#7c3aed}
  @media(max-width:560px){.grid{grid-template-columns:1fr}}
</style></head>
<body><div class="wrap">
  <div class="hero">
    <h1>⚡ 前沿分析 · 早报控制台</h1>
    <p>每天自动生成全球市场早报，并投递到百家号（默认存草稿）</p>
  </div>
  <div class="grid">
    <div class="card"><h3>定时任务</h3><div class="v">${config.cron}（${config.timezone}）</div></div>
    <div class="card"><h3>发布模式</h3><div class="v">${config.publishMode === 'off' ? '仅生成' : config.publishMode === 'publish' ? '直接发布' : '存草稿'}</div></div>
    <div class="card"><h3>最近一次</h3><div class="v">${status}</div></div>
    <div class="card"><h3>接口</h3><div class="v" style="font-size:12px">POST /api/generate · POST /api/publish</div></div>
  </div>
  <button onclick="run('generate')">立即生成</button>
  <button class="ghost" onclick="run('publish')">发布到百家号</button>
  <button class="ghost" onclick="location.href='/preview'">查看预览</button>
  <pre id="log">等待操作…</pre>
</div>
<script>
async function run(kind){
  const log = document.getElementById('log');
  log.textContent = '执行中，请稍候…（首次发布需要已完成 npm run login）';
  try{
    const res = await fetch('/api/' + kind, { method:'POST' });
    const json = await res.json();
    log.textContent = JSON.stringify(json, null, 2);
    if (json.ok) setTimeout(() => location.reload(), 1500);
  }catch(e){
    log.textContent = '请求失败：' + e.message;
  }
}
</script>
</body></html>`);
});

app.listen(config.port, () => {
  console.log('');
  console.log('⚡ 前沿分析 · 早报服务已启动');
  console.log(`   控制台   http://localhost:${config.port}`);
  console.log(`   健康检查 http://localhost:${config.port}/health`);
  console.log(`   发布模式 ${config.publishMode}`);
  console.log('');
  startScheduler();
});
