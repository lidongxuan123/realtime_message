# ⚡ 前沿分析 · 每日财经早报

按 [前沿分析.md](前沿分析.md) 的栏目，每天自动抓取全球市场数据，生成年轻化排版的早报页面，并投递到百家号（默认存草稿，人工确认后再发）。

- A股：指数、涨停/跌停、机构/散户资金、大盘 KDJ、板块资金
- 美股：三大指数、七大巨头（股价 / 今日 / 近一周）、QQQ/SPY 资金、纳指与标普 KDJ
- 币圈：总市值、市值前 10、恐慌贪婪指数
- 期货：金、银、铜、铝、原油、碳酸锂，较前一日涨跌
- 外汇：人民币兑 8 种主要货币
- 宏观：中美要闻（东方财富 + 新浪 7×24，自动分类）

## 快速开始

```bash
# 1. 安装依赖（含 Playwright 浏览器）
npm install
npx playwright install chromium

# 2. 配置（可跳过，代码有默认值）
cp .env.example .env

# 3. 首次登录百家号（只需一次，扫码）
npm run login

# 4. 先生成一份看看
npm run generate

# 5. 启动服务（含每日定时任务）
npm start
```

打开 <http://localhost:3000> 即控制台，`/preview` 查看最新早报页面。

预览页保留完整的科技感样式（深色霓虹顶栏、网格光晕、KDJ 进度条等）；投递百家号的文字版会简化为阅读端安全排版（百家号会删除表格/背景）。想保留预览页效果，请用长图版发布。

生成的文件在 `output/日期/`：

| 文件 | 用途 |
| --- | --- |
| `page.html` | 手机端科技感预览（霓虹顶栏、网格光晕、文字走势图） |
| `article.html` | 百家号阅读端安全版正文（标题/段落/列表，无表格） |
| `article.txt` | 纯文本版，手动复制/发其他平台 |
| `cover.png` | 每日封面（1200×900，4:3，日期 + 财经早报） |
| `images/` | 整页长图版分段图片（8 张） |
| `video/` | 9:16 / 16:9 配音视频 |
| `audio/` | 分段配音 MP3 |
| `data.json` | 原始结构化数据 |
| `output/us-日期/` | 美股图片版（封面、4 张长图、数据、预览页） |

## 命令速查（package.json）

| 命令 | 实际执行 | 作用 | 使用场景 |
| --- | --- | --- | --- |
| `npm start` | `node src/server.js` | 启动控制台 + 每日 07:30 文字版定时 | 服务器常驻、网页预览 |
| `npm run dev` | `node --watch src/server.js` | 开发模式，代码改动自动重启 | 调试代码 |
| `npm run generate` | `node scripts/run-once.js` | 抓数据，生成预览页/文字版/封面/数据 | 先看当天效果 |
| `npm run cover` | `node scripts/make-cover.js` | 只重做当天的 4:3 封面 | 换封面、补封面 |
| `npm run images` | `node scripts/make-images.js` | 把预览页渲染成 8 张长图 | 发长图版前 |
| `npm run video` | `node scripts/make-video.js` | 生成 9:16 / 16:9 配音视频 | 发视频、存档 |
| `npm run publish` | `node scripts/publish-once.js` | 自动发布文字版（受 `PUBLISH_MODE` 控制） | 已登录、发文字版 |
| `npm run publish:manual` | `node scripts/publish-manual.js` | 有头浏览器预填内容，人工点保存 | 自动保存被风控 |
| `npm run publish:images` | `node scripts/publish-images.js` | 上传 8 张长图并直接发布；缺图会自动生成 | 发长图版 |
| `npm run daily:images` | generate → images → publish:images | 一条命令完成长图版全流程 | 每天手动发 |
| `npm run cron:images` | `node scripts/cron-images.js` | 常驻，每天 10:00 / 15:00 发长图版 | 定时自动发 |
| `npm run us:build` | `node scripts/make-us-images.js` | 抓美股+宏观，生成美股封面和 4 张长图 | 预览美股 |
| `npm run us:publish` | `node scripts/publish-us-images.js` | 发布美股图片版 | 发布 |
| `npm run us:images` | us:build + us:publish | 一条命令生成并发布美股图片版 | 每天美股 |
| `npm run cron:us` | `node scripts/cron-us-images.js` | 常驻，每天 07:00 发美股图片版 | 定时美股 |
| `npm run toutiao` | `node scripts/publish-toutiao.js` | 把最近的美股图片版发布到今日头条 | 多平台分发 |
| `npm run toutiao -- --main` | 同上，改用主早报图片版 | 发布主早报 |
| `npm run toutiao:login` | `node scripts/login-toutiao.js` | 单独登录今日头条 | 首次/登录失效 |
| `npm run login` | `node scripts/login-baijiahao.js` | 扫码登录，保存登录态 | 首次、登录失效 |
| `npm run login:publish` | `node scripts/login-publish.js` | 同一会话扫码 + 发布文字版 | 推荐文字版 |
| `npm run fix:existing -- <文章ID>` | `node scripts/fix-existing.js` | 修改已发布文章并重新发布 | 修文、换排版 |

### 怎么选命令

**首次使用**

```bash
npm install
npx playwright install chromium
cp .env.example .env
npm run login
npm run generate
```

**每天手动发长图版（推荐，完整保留科技感）**

```bash
npm run daily:images
```

等价于：抓数据 → 生成 8 张长图 → 上传图片 → 设置封面 → 发布「（长图版）」文章。

**每天定时发长图版**

```bash
npm run cron:images
```

常驻运行后每天 **10:00、15:00** 自动执行长图版流程；日志在 `output/cron-images.log`。需要长期常驻可用：

```bash
pm2 start scripts/cron-images.js --name zaobao-images
pm2 save
```

**只发文字版**

```bash
npm run login:publish        # 推荐：扫码 + 发布一条命令完成
# 或已有登录态时
npm run publish
```

文字版更利于搜索收录，但百家号会简化样式；`PUBLISH_MODE=draft` 时存草稿，`publish` 时直接发布。

**先看效果 / 只换封面**

```bash
npm run generate      # 生成预览页和文字版
npm start             # 浏览器打开 http://localhost:3000/preview
npm run cover         # 只重新生成 4:3 封面
```

**修改已发布文章**

```bash
npm run fix:existing -- 1884199188158844942
```

需要先在「内容管理」或作品链接里找到文章 ID；脚本会打开编辑页，用最新正文替换后重新发布。

### 使用注意

- 所有发布命令都需要**有效的百家号登录态**；登录失效时先 `npm run login`。
- 发布/上传图片会打开**有头浏览器**，建议在带桌面的 Windows 会话里运行。
- `publish` / `login:publish` 受 `.env` 的 `PUBLISH_MODE` 控制；`publish:images` 是**直接发布**，不走草稿模式。
- `cron:images` 需要进程常驻；终端关掉任务就停了，长期运行用 pm2 或 Windows 任务计划。
- `npm start` 的 07:30 文字版定时与 `cron:images` 的 10:00/15:00 长图定时互不影响；只想要长图时，把 `.env` 的 `CRON_ENABLED` 设为 `false`。

## 定时与发布

`.env` 关键项：

```ini
PORT=3000
TZ=Asia/Shanghai
CRON_SCHEDULE=30 7 * * *      # 每天 07:30
CRON_ENABLED=true
PUBLISH_MODE=draft            # draft 存草稿 | publish 直接发 | off 只生成
HEADLESS=true                 # 登录后保持 true
TTS_VOICE=zh-CN-XiaoxiaoNeural  # 视频配音音色
```

`npm start` 后每天到点会：抓数据 → 生成页面 → 按 `PUBLISH_MODE` 投递百家号。

首次上线建议先用 `draft` 跑几天，确认排版和内容无误后再考虑 `publish`。

## 接口

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/health` | 健康检查 |
| GET | `/preview` | 最新早报预览 |
| GET | `/api/latest` | 最新一次生成信息 |
| POST | `/api/generate` | 立即抓取并生成（不发布） |
| POST | `/api/publish` | 把最新一期投递到百家号 |

如需给接口加口令，在 `.env` 设置 `ADMIN_TOKEN`，请求时带 `X-Admin-Token` 头或 `?token=`。

## 百家号说明（重要）

百家号没有面向个人作者的公开投稿 API，本项目使用 Playwright 复用你本机扫码后的登录态，在图文编辑器里自动填标题、贴正文、点“存草稿”。

- 登录态保存在 `.baijiahao-profile/`，**不要提交到 Git**。
- 百家号页面结构可能调整；若报“未找到标题/编辑器”，脚本会把截图存到 `output/baijiahao-*.png`，按截图核对选择器即可。
- 平台可能弹验证码或风控提示；自动化发布存在账号风险，建议只用 **存草稿**，人工在百家号 App 检查后再发布。
- 正文使用内联样式，大部分排版会保留；若某些圆角/渐变被编辑器过滤，不影响文字与数据。
- 百家号阅读端会删除 table、背景图、flex 等布局样式，所以 `article.html` 采用「标题 + 段落 + 列表 + 文字块图表」的阅读端安全版；`page.html` 保留科技感富样式，仅用于本地预览。
- 发布后如果内容缺失/错乱，通常是用了富样式正文；请确认发布用的是 `article.html`（本项目已默认如此）。
- 走势图和 KDJ 进度条使用 Unicode 文字块（▁▂▃ / ██░░）而不是空 div，因为百家号编辑器会剥离空 div 的高度和背景，文字块能完整保留。

### 每日封面

每次 `npm run generate` 会自动生成 `output/日期/cover.png`：**1200×900（4:3）**，内容为**日期 + 财经早报**，带科技感渐变背景。4:3 与百家号封面裁剪框一致，文字不会被左右裁掉。

发布时脚本会自动尝试上传并设置为封面；如果百家号改版导致选择器失效，可以在浏览器里手动点「选择封面」，选择这个 `cover.png`。

单独重新生成封面：

```bash
npm run cover
```

### 整页长图版发布（保留科技感推荐）

百家号阅读端会删除富样式，想让发布后的文章保持和预览页一样的科技感，可以把内容渲染成长图再上传：

```bash
npm run images          # 生成 8 张分段长图到 output/日期/images/
npm run publish:images  # 逐张上传到百家号图床并发布「（长图版）」文章
```

一条命令完成「生成 + 长图 + 发布」：

```bash
npm run daily:images
```

长图版正文由图片组成，封面仍是 `cover.png`；文字版 `article.html` 仍会保留，方便搜索收录或手动复制。

如果 `images/manifest.json` 不存在（图片被清理或还没生成），`publish:images` 会自动先执行一次 `images` 再发布。

### 视频生成（9:16 + 16:9，带配音）

```bash
npm run video
```

会为每个板块生成一段 Edge TTS 配音，并用长图合成两条视频：

| 文件 | 规格 |
| --- | --- |
| `output/日期/video/video-9x16.mp4` | 1080×1920 竖屏 |
| `output/日期/video/video-16x9.mp4` | 1920×1080 横屏 |

- 配音默认 `zh-CN-XiaoxiaoNeural`，可在 `.env` 用 `TTS_VOICE` 更换
- 长图会自动「按宽度铺满 + 缓慢下移」，短图用模糊背景居中，保证文字可读
- 如果 `images/` 不存在会自动先生成
- 需要网络访问 Edge TTS；ffmpeg 由 `@ffmpeg-installer/ffmpeg` 提供
- 视频目前只生成到本地；百家号视频发布是独立入口，暂未自动适配

#### 可选音色（Edge TTS 中文）

| 音色 ID | 性别 | 特点 | 适合 |
| --- | --- | --- | --- |
| `zh-CN-XiaoxiaoNeural` | 女 | 温暖自然（默认） | 通用早报 |
| `zh-CN-XiaoyiNeural` | 女 | 活泼 | 轻松风格 |
| `zh-CN-YunxiNeural` | 男 | 阳光、年轻 | 年轻财经 |
| `zh-CN-YunjianNeural` | 男 | 有激情 | 气势口播 |
| `zh-CN-YunyangNeural` | 男 | 专业、可靠 | 新闻播报 |
| `zh-CN-YunxiaNeural` | 男 | 偏可爱 | 科普、轻松 |
| `zh-CN-liaoning-XiaobeiNeural` | 女 | 东北话、幽默 | 方言趣味 |
| `zh-CN-shaanxi-XiaoniNeural` | 女 | 陕西话、明亮 | 方言趣味 |
| `zh-HK-HiuGaaiNeural` | 女 | 粤语 | 香港受众 |
| `zh-HK-HiuMaanNeural` | 女 | 粤语 | 香港受众 |
| `zh-HK-WanLungNeural` | 男 | 粤语 | 香港受众 |
| `zh-TW-HsiaoChenNeural` | 女 | 台湾国语 | 台湾受众 |
| `zh-TW-HsiaoYuNeural` | 女 | 台湾国语 | 台湾受众 |
| `zh-TW-YunJheNeural` | 男 | 台湾国语 | 台湾受众 |

`.env` 示例：

```ini
TTS_VOICE=zh-CN-YunyangNeural
TTS_RATE=+5%          # 可选：语速
TTS_PITCH=+0Hz        # 可选：音调
TTS_VOLUME=+0%        # 可选：音量
```

改完重新执行 `npm run video`。脚本会按「音色 + 参数 + 文案」重新生成配音，不会复用旧音色缓存。

### 美股行情图片版（每天 07:00）

```bash
npm run us:images
```

- 内容：三大指数、七大巨头、QQQ/SPY 资金、指数 KDJ、美国宏观 + 地缘/战争要闻
- 封面：日期 + 美股行情（4:3）
- 输出：`output/us-日期/`（`cover.png`、`images/`、`data.json`、`page.html`）
- 单独生成 / 发布：`npm run us:build` / `npm run us:publish`
- 定时：`npm run cron:us`，每天 **07:00**（Asia/Shanghai），日志 `output/cron-us-images.log`
- 同样需要有效登录态和有头浏览器

### 发布到今日头条（自动填充 + 发布）

```bash
npm run toutiao
```

- 默认发布最近生成的美股图片版；`npm run toutiao -- --main` 发布主早报图片版
- 自动流程：填标题 → 写引导语 → 上传 4 张长图 → 自动选封面 → 点「预览并发布」→「确认发布」
- 首次/登录失效会打开头条登录页，扫码后自动继续
- 登录态保存在 `.toutiao-profile/`，已加入 `.gitignore`
- 头条没有公开投稿 API；若编辑器改版导致自动步骤失败，窗口会保持打开，可手动补充后发布
- 发布后在「创作 → 文章」查看状态（审核中 / 已发布）

### 每天 10:00 / 15:00 自动发布长图版

```bash
npm run cron:images
```

常驻运行后，按 `Asia/Shanghai` 每天 **10:00、15:00** 自动执行：

1. 抓取最新数据并生成文字版/封面
2. 渲染 8 张长图
3. 调用 `publish:images` 上传图片并发布到百家号

日志：`output/cron-images.log`

单独检查定时表达式 / 立即执行一次：

```bash
npm run cron:images -- --check
npm run cron:images -- --now
```

注意：

- 发布时会打开**有头浏览器**，建议在带桌面的 Windows 机器上运行；纯 Linux 服务器需要虚拟显示（如 xvfb）。
- 百家号登录态失效时脚本会等待扫码 5 分钟，无人值守会超时，需要先 `npm run login`。
- 该任务与 `npm start` 里 07:30 的文字版定时互不影响；不需要文字版定时可把 `.env` 的 `CRON_ENABLED` 设为 `false`。
- 需要常驻可用 pm2：`pm2 start scripts/cron-images.js --name zaobao-images`。

### 同会话扫码 + 自动发布

百家号在关闭浏览器后登录态可能很快失效，推荐用一条命令完成扫码和发布：

```bash
npm run login:publish
```

它会打开有头浏览器，扫码后自动填标题/正文/封面并发布，全程不关闭会话。

### 修改已发布文章

```bash
npm run fix:existing -- <article_id>
```

`article_id` 可在「内容管理」列表接口或作品链接中找到。脚本会打开该文章的编辑页，替换为最新正文后重新发布。

### 自动保存被风控拦截时的半自动发布（推荐）

百家号新版编辑器会对自动化保存/发布做风控，实测脚本点击「存草稿」「发布」可能静默无响应。此时用半自动流程：

```bash
npm run publish:manual
```

脚本会打开有头浏览器、自动填好标题和正文，你只需要在浏览器里点「存草稿」或「发布」，遇到验证码/滑块手动完成。脚本会轮询作品列表，确认保存成功后自动关闭。

如果日常定时任务使用 `PUBLISH_MODE=manual`，服务器需要有图形界面（或远程桌面）来完成这一步。
- 百家号通常要求封面图。存草稿后可在编辑器里补一张封面（把 `page.html` 顶部截图即可），再点发布。
- 同一份内容建议不要在多平台同时秒发，避免被判定为搬运。

## 数据源与容错

| 板块 | 主数据源 | 兜底 |
| --- | --- | --- |
| A股指数 / 外汇 / 期货 | 新浪财经 `hq.sinajs.cn` | — |
| 涨停跌停 / 资金流 / 板块资金 / KDJ | 东方财富 push2 | 板块用新浪行业数据兜底 |
| 美股指数 / 七巨头 / 日K | 新浪美股 | — |
| 纳指 / 标普资金 | 东方财富 QQQ、SPY 主力资金（ETF 代理） | 显示“暂缺” |
| 币圈 | CoinLore + Alternative.me | — |
| 宏观 | 东方财富 7×24 + 新浪 7×24 | 单源失败不影响另一源 |

任一板块失败只会显示“暂缺”，不会中断整份早报；接口返回的 `errors` 字段会列出失败项。

> 说明：指数本身没有“主力资金”口径，纳指/标普用 QQQ、SPY 的 ETF 资金流作为代理；币圈“资金流向”用 24h 成交额衡量活跃度。

## 部署建议

```bash
# 服务器常驻
npm i -g pm2
pm2 start src/server.js --name zaobao
pm2 save && pm2 startup
```

首次扫码登录需要在有图形界面的机器上执行 `npm run login`，然后把生成的 `.baijiahao-profile/` 目录一起拷到服务器（或直接在服务器上开 VNC 登录一次）。

## 目录结构

```
src/
  collectors/      六大板块数据采集
  lib/             请求、KDJ、时间工具
  render/          article（百家号正文）/ page（预览页）/ text（纯文本）
  publish/         baijiahao 自动投稿、文件导出
  collect.js       并发采集 + 单板块容错
  scheduler.js     定时任务
  server.js        Express 控制台与接口
scripts/           login / generate / publish 单次命令
```

## 常见问题

**发布时报“百家号未登录”**：先运行 `npm run login` 扫码；登录浏览器用完要关闭，避免占用 `.baijiahao-profile`。

**生成很慢或某板块暂缺**：数据源偶发限流，`Request` 已带重试；可调大 `.env` 里的 `REQUEST_TIMEOUT` / `REQUEST_RETRIES`（代码默认 15s / 2 次）。

**定时没触发**：确认 `CRON_ENABLED=true`、服务器时区为 `Asia/Shanghai`，且进程一直存活。

**想改文案/配色**：改 `src/render/article.js` 与 `src/render/helpers.js`；标题在 `renderTitle()`。
