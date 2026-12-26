# ⚡ 前沿分析 · 每日财经早报

按 [前沿分析.md](前沿分析.md) 的栏目，每天自动抓取全球市场数据，生成年轻化排版的早报页面，并投递到百家号（默认存草稿，人工确认后再发）。

- A股：指数、涨停/跌停、机构/散户资金、大盘 KDJ、板块资金
- 美股：三大指数、七大巨头（股价 / 今日 / 近一周）、QQQ/SPY 资金、纳指与标普 KDJ
- 币圈：总市值、市值前 10、恐慌贪婪指数
- 期货：金、银、铜、铝、原油、碳酸锂，较前一日涨跌
- 外汇：人民币兑 8 种主要货币
- 宏观：中美要闻（东方财富、新浪 7×24 / 滚动、中新网财经、界面新闻，自动分类）
- 热点速递：每 1.15 小时抓取中外公开来源，从战争/石油/能源/黄金/A股/美股/量子/加密/期货/经济等主线中选出**最热的一条**，封面使用「热点事件 + 时间」，正文只围绕这一条写「事情是什么 / 会产生哪些影响 / 后续还应该关注哪些方面」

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
| `npm start` | `node src/server.js` | 启动控制台 + 每日 07:30 文字版定时 | 服务器常驻 |
| `npm run login` | `node scripts/login-baijiahao.js` | 扫码登录百家号，保存登录态 | 首次、登录失效 |
| `npm run generate` | `node scripts/run-once.js` | 抓数据，生成预览页/文字版/封面/数据 | 先看当天效果 |
| `npm run images` | `node scripts/make-images.js` | 把早报渲染成 8 张长图 | 发长图版前 |
| `npm run publish` | `node scripts/publish-once.js` | 发布文字版，受 `PUBLISH_MODE` 控制 | 发文字版 |
| `npm run publish:images` | `node scripts/publish-images.js` | 上传长图并直接发布 | 发长图版 |
| `npm run us:build` | `node scripts/make-us-images.js` | 抓美股+宏观，生成美股封面和长图 | 预览美股 |
| `npm run us:publish` | `node scripts/publish-us-images.js` | 发布美股图片版 | 发布美股 |
| `npm run hot:build` | `node scripts/hot-build.js` | 抓热点，生成封面和 3–4 张长图，不发布 | 预览热点 |
| `npm run hot:publish` | `node scripts/hot-publish.js` | 发布最近一次热点到百家号 | 手动补发 |
| `npm run hot:run` | `node scripts/hot-topic.js` | 按关键词生成 + 校验 + 必要时 agent + 发布 | 立即发一条 |
| `npm run hot:run:toutiao` | `node scripts/hot-topic.js --toutiao` | 按关键词生成，只发今日头条 | 头条分发 |
| `npm run hot:run:all` | `node scripts/hot-topic.js --both` | 按关键词生成，同时发百家号和今日头条 | 双平台分发 |
| `npm run hot:draft` | `node scripts/hot-topic.js --draft` | 生成并保存到百家号草稿 | 先审稿 |
| `npm run hot:agent` | `node scripts/hot-agent-topic.js` | 用预置专题生成并发布 | 分析型专题 |
| `npm run hot:agent:toutiao -- --topic=<专题>` | `node scripts/hot-agent-toutiao.js` | 生成 agent 专题并只发今日头条 | 头条分发 |
| `npm run hot:quantum` | `node scripts/hot-topic.js --format=format-2 --keyword=抗量子加密对加密货币的影响` | 抗量子/加密货币固定入口 | 固定主题 |
| `npm run hot:quantum:draft` | `node scripts/hot-agent-topic.js --topic=抗量子加密对加密货币的影响 --draft` | 生成并存草稿 | 先审稿 |
| `npm run hot:quantum:toutiao` | `node scripts/hot-agent-toutiao.js --topic=抗量子加密对加密货币的影响` | 只生成并发布到今日头条 | 头条分发 |
| `npm run cron:hot` | `node scripts/cron-hot.js` | 常驻，每天 5:00 开始，每 150±20 分钟生成并发布（0-5 点不发送），并在固定时间生成行情分析 | 热点定时 |
| `npm run cron:hot:all` | `node scripts/cron-hot.js --both` | 常驻，每轮同时发布百家号和今日头条 | 双平台定时 |
| `npm run cron:hot:toutiao` | `node scripts/cron-hot.js --toutiao` | 常驻，只发布到今日头条 | 单平台定时 |
| `npm run cron:hot:all:bg` | `node cron-hot-daemon.js start --both` | 后台常驻，双平台发布 | 长期双平台 |
| `npm run cron:hot:toutiao:bg` | `node cron-hot-daemon.js start --toutiao` | 后台常驻，只发今日头条 | 长期单平台 |
| `npm run toutiao:login` | `node scripts/login-toutiao.js` | 登录今日头条 | 首次/登录失效 |
| `npm run toutiao:hot` | `node scripts/publish-toutiao.js --hot` | 把最近热点发到今日头条 | 热点分发 |
| `npm run fix:existing -- <文章ID>` | `node scripts/fix-existing.js` | 修改已发布文章并重新发布 | 修文 |

### 常用流程

**首次使用**

```bash
npm install
npx playwright install chromium
npm run login
npm run generate
```

**每天发早报**

```bash
npm run generate
npm run images
npm run publish:images
```

**只发文字版**

```bash
npm run login   # 登录失效时
npm run publish
```

**美股图片版**

```bash
npm run us:build
npm run us:publish
```

**热点速递**

```bash
# 生成 + 校验 + 必要时 agent 重生成 + 发布
npm run hot:run -- --keyword=黄仁勋
npm run hot:run -- --format=format-2 --keyword=抗量子加密对加密货币的影响
npm run hot:run -- --keyword=黄仁勋 --draft
```

**今日头条**

```bash
npm run toutiao:login
npm run toutiao:hot
```

**修改已发布文章**

```bash
npm run fix:existing -- 文章ID
```

### 使用注意

- 所有发布命令都需要有效的百家号登录态；登录失效时先 `npm run login`。
- 发布/上传图片会打开有头浏览器，建议在带桌面的 Windows 会话里运行。
- `publish` 受 `PUBLISH_MODE` 控制；`publish:images`、`hot:publish`、`hot:run` 是直接发布。
- `cron:hot` 需要进程常驻；长期运行用 pm2。
- 需要旧版长图定时、视频、手动发布等脚本时，可以直接运行 `node scripts/...`。


## 热点速递（每 1.15 小时）

### 首次执行（按顺序）

```bash
# 1. 安装依赖（已安装可跳过）
npm install
npx playwright install chromium

# 2. 首次使用先扫码登录百家号，登录态保存在 .baijiahao-profile/
npm run login

# 3. 只生成，不发布，先检查封面和长图
npm run hot:build

# 4a. 保存到百家号草稿箱（推荐先审稿，不公开发布）
npm run hot:draft

# 4b. 直接发布最近一次生成的内容到百家号
npm run hot:publish
```

解释：

1. `npm install` + `npx playwright install chromium`：安装项目依赖和 Playwright 浏览器，首次部署或换机器时执行。
2. `npm run login`：打开有头浏览器扫码登录百家号，登录态写入 `.baijiahao-profile/`；之后发布、定时任务都复用这份登录态。登录失效时重新执行一次即可。
3. `npm run hot:build`：只抓取热点和行情，选出最热的一条，生成 `output/hot-日期-时分秒/` 下的 `cover.png`、3–4 张长图和 `data.json`，**不会发到百家号**。适合先检查封面事件、排版和分析内容。
4. `npm run hot:draft`：生成后上传 3–4 张长图、设置封面，并点击「存草稿」保存到百家号草稿箱，**不会公开发布**；适合先审稿。`npm run hot:publish` 则是读取 `output/latest-hot.json` 指向的最新生成结果，上传图片、设置封面并直接发布；发布成功后会写入 `output/hot-published.json`，用于下一轮去重。

### 常驻定时（每天 5:00 开始，每 150±20 分钟自动发布，0:00-5:00 不发送）

```bash
# 启动定时器：默认启动即跑一轮，之后每轮间隔 150±20 分钟（0-5 点不发送，顺延到 5 点）
npm run cron:hot

# 同时发布到百家号和今日头条
npm run cron:hot:all

# 只发布到今日头条
npm run cron:hot:toutiao

# 只跑一轮，跑完退出（适合手动补发 / 测试）
npm run cron:hot -- --now

# 启动时不立刻跑，等第一个间隔后再执行
npm run cron:hot -- --no-initial

# 查看当前间隔、时区、是否发布
npm run cron:hot -- --check

# 只生成不发布（调试推荐）
HOT_PUBLISH=false npm run cron:hot -- --now
```

解释：

- `npm run cron:hot`：进程常驻，内部依次调用 `scripts/hot-build.js` 和 `scripts/hot-publish.js`；每轮完成后等待「150 分钟 + 随机(-20~20) 分钟」进入下一轮，避免任务重叠；0:00-5:00 不发送，落在该时段的任务顺延到 5:00（即每天第一轮在 5 点）。同时按固定时间生成并发布行情分析：05:00 美股收市复盘、09:50 A股早盘、11:30 A股午盘、15:10 A股收盘、22:40 美股开盘；热点轮次会自动避开这些时间点前后 30 分钟（可用 REPORT_AVOID_MINUTES 调整）。终端关闭进程就停止，长期运行请用 pm2。
- `npm run cron:hot:all`：同上，但每轮在百家号之后继续发布到今日头条；头条默认带 `--no-wait`，不等待人工确认。任一平台失败不会阻塞另一个平台，本轮最终会以失败状态记录。
- `npm run cron:hot:toutiao`：只发今日头条，不走百家号；失败重试、换热点和 agent 兜底只针对头条。后台常驻用 `npm run cron:hot:toutiao:bg`。
- **失败自动换热点重试**：一轮内生成失败、内容校验不通过或发布失败时，不直接等下个周期，而是重新抓取热点、换一条新事件再生成并补发；只重发失败的平台（百家号已成功就只补头条），失败过的事件不会在本轮重复选中。默认最多尝试 3 次、每次间隔 30 秒，可用 `HOT_RETRY_ATTEMPTS` / `HOT_RETRY_DELAY_SECONDS` 调整（设 `HOT_RETRY_ATTEMPTS=1` 即关闭）。手工执行的 `hot:run` 使用同一套重试参数。
- **agent 专题兜底**：主线重试全部失败后，从失败事件的标题里提取关键字（如公司名、主题词；`hot:run --keyword` 时优先用关键词），调用 `hot-agent-topic.js` 生成专题并补发，最多再试 `HOT_AGENT_ATTEMPTS` 次（默认 3，设 0 关闭）；无论成败都回到下一轮定时任务，不阻塞调度。关键词内容校验不通过（已阻止发布）的情况不做兜底。
- `-- --now`：立即执行一轮，完成后退出，不会进入循环。发布失败时退出码为非 0，便于外部脚本判断。
- `-- --no-initial`：启动后不立即跑，适合在指定时间窗口前预热进程。
- `-- --check`：只打印 `intervalMinutes`、`timezone`、`publish`、`publishTargets`、`toutiaoNoWait` 等配置，不抓数据、不发布。
- `HOT_PUBLISH=false`：只生成封面和长图，跳过百家号发布，适合先观察内容质量。
- **定时行情分析**：常驻进程除热点速递外，还会按北京时间固定时间生成分析文章并发布：`05:00` 美股收市复盘（`us-close`）、`09:50` A股早盘（`a-early`）、`11:30` A股午盘（`a-noon`）、`15:10` A股收盘（`a-close`）、`22:40` 美股开盘（`us-open`）。提示词与要求见 `src/reports/presets.js`（对应 报告01.md），每篇都包含个人分析和明日预判；遇到周末/法定节假日休市时，该时间点自动改为发布一篇热点速递（`REPORT_HOLIDAY_FALLBACK=false` 可关闭）。可手动执行：`node scripts/scheduled-report.js --type=us-close --no-publish`（只生成不发布），或 `node scripts/cron-hot.js --report=a-close --no-publish`。`REPORT_ENABLED=false` 可关闭定时分析。

后台常驻（推荐）：

```bash
pm2 start scripts/cron-hot.js --name hot-brief
pm2 save
pm2 logs hot-brief        # 查看运行日志
```

不想装 pm2 时，项目根目录自带 `cron-hot-daemon.js`，一条命令后台启动，关闭终端/锁屏都不影响：

```bash
node cron-hot-daemon.js start          # 后台启动，默认启动即跑一轮（只发百家号）
node cron-hot-daemon.js start --both   # 后台启动，同时发百家号和今日头条
node cron-hot-daemon.js start --toutiao # 后台启动，只发今日头条
node cron-hot-daemon.js start --no-initial   # 等第一个间隔再跑
node cron-hot-daemon.js status         # 查看 PID、运行时长、最近日志
node cron-hot-daemon.js logs -f        # 持续跟踪日志
node cron-hot-daemon.js stop           # 停止（连同正在跑的子进程）
node cron-hot-daemon.js restart        # 重启
```

也可以走 npm：`npm run cron:hot:bg`、`npm run cron:hot:all:bg`（双平台）、`npm run cron:hot:toutiao:bg`（只发头条）、`npm run cron:hot:status`、`npm run cron:hot:logs`、`npm run cron:hot:stop`。日志在 `output/cron-hot.out.log`；PID 记录在 `output/cron-hot.daemon.json`。电脑仍需关闭睡眠（保留关显示器），否则定时器会暂停。

完整的后台运行、休眠设置、开机自启和排查说明见 [cron-hot-background.md](cron-hot-background.md)。

### 指定关注词（追单个人物/公司/主题）

```bash
# 只从提到「黄仁勋 / Jensen Huang / 英伟达 / Nvidia」的新闻里选最热的一条
npm run hot:build -- --keyword=黄仁勋
npm run hot:publish
```

也可以用环境变量：

```bash
HOT_FOCUS_KEYWORD=黄仁勋 npm run hot:build
```

指定关注词时会优先精确命中「黄仁勋 / Jensen Huang」的标题，没有才退到英伟达相关新闻；如果完全找不到，会直接报错并提示换关键词。`--keyword` 同样适用于 `hot:draft` 的生成阶段。

### 一键按关键词生成并发布

```bash
# 抗量子 / 加密货币，format-2，生成后直接发布
npm run hot:run -- --keyword=抗量子和加密货币 --format=format-2

# 黄仁勋，使用默认内容结构
npm run hot:run -- --keyword=黄仁勋

# 只存草稿
npm run hot:run -- --keyword=黄仁勋 --draft

# 只发今日头条（不发百家号）
npm run hot:run:toutiao -- --keyword=黄仁勋 --no-wait

# 同时发百家号和今日头条
npm run hot:run:all -- --keyword=黄仁勋 --no-wait
```

`hot:run` 会先按参数生成内容，再调用发布：

- 生成参数：`--keyword`、`--format`、`--article-template`、`--cover-template`
- 发布参数：`--draft`、`--dry-run`、`--article-id`、`--no-wait`
- 分发参数：`--toutiao`（只发头条）、`--both`（同时发百家号和头条）

说明：

- `--no-wait` 会传给今日头条脚本，发布后不等待人工确认。
- `--draft` 只对百家号生效；与 `--both` 同用时，百家号存草稿、今日头条正常发布。
- `--dry-run` 只生成不发布，优先级高于 `--toutiao` / `--both`。
- 内容校验不通过时，会先按 agent 兜底重新生成，再统一分发到目标平台。
- 生成或发布失败时自动换一条新热点重试（默认 3 次、间隔 30 秒），只补发失败的平台；`HOT_RETRY_ATTEMPTS=1` 可关闭。重试用尽后同样会走 agent 专题兜底（`HOT_AGENT_ATTEMPTS`，默认 3）。关键词内容校验不过时换热点无效，仍按原逻辑阻止发布。
- `--both` 依次发布，单个平台失败不会阻塞另一个平台，最后以非 0 退出码提示部分失败。

等价的两步命令：

```bash
npm run hot:build -- --format=format-2 --keyword=抗量子和加密货币
npm run hot:publish
```

### 内容校验与 agent 兜底

`hot:run` / `hot:run` 生成后会先做 agent 审核，审核结果写入 `data.json` 的 `agentReview`：

1. **内容不对则重新生成**
   - 检查事件是否覆盖关键词的两侧，例如「抗量子加密对加密货币的影响」要求同时覆盖「抗量子加密」和「加密货币」。
   - 检查「发生了什么」长度和影响分析是否完整。
   - 已知分析型专题自动改用 agent 生成；其他关键词会去掉关键词重试一次，仍不对则阻止发布。
2. **内容正确时补充**
   - agent 会补充事件背景、前提原因、关键数字、涉及主体、影响主线和后续关注。
   - 背景按事件类型生成（宏观、公司、地缘、政策、量子、加密、商品、行情），并针对通胀、就业、美联储、量子+加密等细分场景给出前提知识；原因只补充原文没有的新解释，不再复述事件本身。
3. **自动插入重要内容**
   - 「背景与原因」和「补充要点」会自动插入「事情是什么」卡片，长图直接可见。
   - format-3 已有独立的「发生的原因」板块，此时卡片内只补背景，避免重复。

### 原文正文补充

`hot-build` 生成时会抓取入选事件的原文链接（`event.url`），清洗正文后只取 1–3 句补充背景与原因：

- 中文正文直接使用；英文正文挑一段约 160–420 字符的关键段落机翻，失败则跳过。
- 正文与事件无关（跳转首页、付费墙、403）或抓不到时，自动回退到标题/摘要 + 类型知识，不影响发布。
- 希望"抓不到正文就换一条热点"时，设置 `HOT_REQUIRE_ARTICLE=true`：选中事件后正文不可用则排除该事件、换下一条，最多尝试 `HOT_ARTICLE_ATTEMPTS` 条（默认 3），仍找不到就按原逻辑回退发布。
- 只做短摘录，不保存、不转载全文；抓取结果记录在 `data.json` 的 `article` 字段（`ok / mode / length / error`）。
- 开关：
  - `HOT_ARTICLE_FETCH=false`：关闭原文抓取
  - `HOT_ARTICLE_TRANSLATE=false`：不翻译英文正文（只对中文源生效）
- 已知抓取不到：新浪财经 7×24（前端渲染）、Nasdaq（403）等，会自动回退。

### 大模型写作（可选）

配置密钥后，`hot-build` 会在生成图片前调用大模型，按「资深财经博主」规范写一篇完整文章：

- 3 个 15–25 字的爆款标题（第一个用作发布标题）、认知反转开篇、五层因果链（起始原因 → 作用机制 → 中间变量 → 行为变化 → 最终结果）、生活化比喻、可执行建议、互动引导；
- 提示词强制"只用资料里的数字"，不允许编造行情和公司数据；
- 生成结果写入本次输出目录的 `ai-article.json` / `ai-article.md`，并存入 `data.json` 的 `aiArticle`；
- 发布时正文使用大模型内容（长图仍作为配图插入），不再被规则引擎的「描述过短」校验拦截；
- 未配置密钥、调用失败或返回格式不合法时，自动回退到规则内容，不影响发布。`HOT_AI_WRITER=false` 可关闭。

使用 Anthropic Messages 兼容接口，默认复用 Claude Code 同款环境变量（`ANTHROPIC_BASE_URL` / `ANTHROPIC_AUTH_TOKEN` / `ANTHROPIC_MODEL`），也可以在 `.env` 单独配置：

```ini
HOT_AI_WRITER=true
HOT_LLM_BASE_URL=https://api.deepseek.com/anthropic
HOT_LLM_MODEL=deepseek-flash
HOT_LLM_API_KEY=            # 留空则读 ANTHROPIC_AUTH_TOKEN / ANTHROPIC_API_KEY
HOT_AI_TITLE=true           # false = 发布标题保留原「时间｜事件」格式
```

> 定时任务（后台进程）不会自动继承终端里的 `ANTHROPIC_*` 变量，长期运行请把 `HOT_LLM_API_KEY` 写进 `.env`。

手工触发 agent 专题：

```bash
npm run hot:agent -- --topic=抗量子加密对加密货币的影响
npm run hot:agent -- --topic=抗量子加密对加密货币的影响 --draft
npm run hot:agent -- --topic=抗量子加密对加密货币的影响 --no-publish
```

抗量子 / 加密货币固定命令：

```bash
# 生成并发布（校验不通过会自动切换 agent 专题）
npm run hot:quantum

# 直接用 agent 专题生成并发布
npm run hot:agent -- --topic=抗量子加密对加密货币的影响

# 存草稿
npm run hot:quantum:draft

# 只生成预览，不发布
npm run hot:agent -- --topic=抗量子加密对加密货币的影响 --no-publish
```

`hot:quantum` 等价于：

```bash
npm run hot:run -- --format=format-2 --keyword=抗量子加密对加密货币的影响
```

发布到今日头条：

```bash
# 生成 agent 专题并发布到头条（不重复发百家号）
npm run hot:quantum:toutiao

# 如果 latest-hot 已经是最新 agent 内容，也可以直接发头条
npm run toutiao:hot
```

通用主题发头条：

```bash
npm run hot:agent -- --topic=<主题> --no-publish
npm run toutiao:hot
```

如果普通发布被内容校验拦截，确认内容后可以用 `npm run hot:publish -- --force` 强制发布。没有预置知识的主题也不会报错：agent 会按主题类型（宏观、公司、地缘、商品、加密、量子）生成通用分析框架，再交给分析与渲染流程。例如：

```bash
npm run hot:agent -- --topic=美联储2027年加息预期
```

当前内置专题：`抗量子加密对加密货币的影响`，agent 专题默认使用 format-1（事情 + 整体影响）。

### 随机模板（10 套正文 + 10 套封面）

每次生成会从 10 套正文模板和 10 套封面模板中随机各选一套，并尽量避开上一次用过的模板；最近使用的模板 ID 记录在 `output/hot-templates.json`。

正文和封面模板 ID 相同：

| ID | 正文风格 | 封面版式 |
| --- | --- | --- |
| `violet-neon` | 紫霓虹，深色科技头图 | 左侧排版，深色渐变 |
| `ocean-blue` | 深海蓝，蓝色科技 | 居中排版 |
| `emerald` | 翡翠绿，左侧色条 | 左侧分栏 |
| `sunset` | 落日橙，纯色大标题 | 橙色渐变 |
| `rose` | 玫瑰粉，浅色头图 | 杂志风 |
| `midnight-gold` | 午夜金，深色头图 | 金色网格 |
| `graphite` | 石墨报刊，衬线字体 | 极简白框 |
| `cream-editorial` | 奶油杂志，衬线字体 | 报刊风 |
| `cyan-tech` | 青色科技，左侧色条 | 玻璃拟态 |
| `amber-finance` | 琥珀财经，浅色头图 | 对角分割 |

指定模板生成（不指定则随机）：

```bash
npm run hot:build -- --article-template=ocean-blue --cover-template=rose
```

也可以用环境变量：

```bash
HOT_ARTICLE_TEMPLATE=graphite HOT_COVER_TEMPLATE=graphite npm run hot:build
```

每套正文模板自带多条导语，生成时随机选一条并避开上一条，避免每次开头的说明文字完全相同。随机模板同样适用于 `hot:draft`、`hot:run` 和 `cron:hot` 的每次生成。

### 内容结构模板（新增 3 套）

除视觉模板外，每次生成还会随机选一套内容结构：

| 格式 ID | 内容 |
| --- | --- |
| `full` | 事情是什么；宏观/全局事件（美联储、CPI/PPI/GDP、战争、关税、原油黄金等）再展开美股/A股影响 + 后续关注，公司回购等个体事件只生成「事情是什么」 |
| `format-1` | 模板1：事情是什么 + 整体影响（不区分美股/A股） |
| `format-2` | 模板2：只写发生了什么 |
| `format-3` | 模板3：发生了什么 + 发生的原因 |

`format-1` 的「发生了什么」会扩展到约 180–280 字，补充事件主体、关键数字、市场反应和背景信息；`format-3` 会优先从标题/摘要里提取「由于 / 因为 / 受……影响 / 原因是……」等因果句，提取不到时用主题映射补充，并标注「推断」。

标题会跟着结构变化：完整版在宏观事件下是「对美股与A股影响」、其它事件是「发生了什么」；模板1「事情与整体影响」、模板2「发生了什么」、模板3「发生了什么、为什么」。

指定内容结构：

```bash
npm run hot:build -- --format=format-1
npm run hot:build -- --format=format-2
npm run hot:build -- --format=format-3
```

也可以用环境变量：

```bash
HOT_FORMAT=format-3 npm run hot:build
```

内容结构和视觉模板各自随机，互不影响；最近使用的结构记录在 `output/hot-templates.json`。

### 发布示例：黄仁勋热点

```bash
# 1. 只从黄仁勋相关新闻里生成一条内容（不发布）
npm run hot:build -- --keyword=黄仁勋

# 2. 检查 output/latest-hot.json 指向的目录，确认封面和 3–4 张长图
#    长图文末会自动带 #股票投资# #实时国际消息#

# 3. 直接发布到百家号
npm run hot:publish

# 4. 如果只想存草稿，把第 3 步换成
npm run hot:publish -- --draft
```

发布成功后终端会打印文章 ID 和状态，同时写入 `output/hot-published.json`；发布正文开头和页脚也会带上 `#股票投资# #实时国际消息#`。

### 发布到今日头条

```bash
# 把 latest-hot.json 指向的最近一条热点发到今日头条
npm run toutiao:hot

# 不等待人工确认，发布后直接结束（适合自动化）
npm run toutiao:hot -- --no-wait

# 一条命令：按关键词生成，只发今日头条
npm run hot:run:toutiao -- --keyword=黄仁勋 --no-wait

# 一条命令：按关键词生成，同时发百家号和今日头条
npm run hot:run:all -- --keyword=黄仁勋 --no-wait
```

今日头条发布的是热点速递的 3–4 张长图，正文会带事件时间、当前模板导语和 `#股票投资# #实时国际消息#`。如果专用封面上传未触发，会使用头条自动封面。

### 命令说明

| 命令 | 实际执行 | 解释 | 使用场景 |
| --- | --- | --- | --- |
| `npm run hot:build` | `node scripts/hot-build.js` | 生成热点内容，不发布 | 预览 |
| `npm run hot:publish` | `node scripts/hot-publish.js` | 发布最新生成内容到百家号 | 手动补发 |
| `npm run hot:run` | `node scripts/hot-topic.js` | 生成 + 校验 + agent 补充/重生成 + 发布 | 立即发一条 |
| `npm run hot:run:toutiao` | `node scripts/hot-topic.js --toutiao` | 生成 + 校验，只发今日头条 | 头条分发 |
| `npm run hot:run:all` | `node scripts/hot-topic.js --both` | 生成 + 校验，同时发百家号和今日头条 | 双平台分发 |
| `npm run hot:draft` | `node scripts/hot-topic.js --draft` | 生成并存草稿 | 先审稿 |
| `npm run hot:agent` | `node scripts/hot-agent-topic.js` | 用预置专题生成并发布 | 分析型专题 |
| `npm run hot:agent:toutiao -- --topic=<专题>` | `node scripts/hot-agent-toutiao.js` | 生成 agent 专题并只发今日头条 | 头条分发 |
| `npm run hot:quantum` | `node scripts/hot-topic.js --format=format-2 --keyword=抗量子加密对加密货币的影响` | 固定主题生成并发布 | 抗量子/加密货币 |
| `npm run hot:quantum:draft` | `node scripts/hot-agent-topic.js --topic=... --draft` | 固定主题存草稿 | 先审稿 |
| `npm run hot:quantum:toutiao` | agent 生成 + `publish-toutiao.js --hot` | 固定主题发今日头条 | 头条分发 |
| `npm run cron:hot` | `node scripts/cron-hot.js` | 常驻，每天 5:00 开始每 150±20 分钟自动生成并发布（0-5 点不发送），并生成定时行情分析 | 长期运营 |
| `npm run cron:hot:all` | `node scripts/cron-hot.js --both` | 常驻，每轮同时发布百家号和今日头条 | 双平台运营 |
| `npm run cron:hot:toutiao` | `node scripts/cron-hot.js --toutiao` | 常驻，只发布今日头条 | 单平台运营 |
| `npm run cron:hot:toutiao:bg` | `node cron-hot-daemon.js start --toutiao` | 后台常驻，只发今日头条 | 长期单平台 |
| `npm run cron:hot -- --now` | 同上，跑一轮后退出 | 立即执行一次 | 测试 |
| `npm run cron:hot -- --check` | 同上，只打印配置 | 查看间隔和发布开关 | 排查配置 |

### 流程与输出

- **数据源**：国内东方财富（3 个快讯源）、新浪财经 7×24、新浪财经滚动、中新网财经、界面新闻；海外 CNBC（Top / Markets / Economy / World / Oil / Asia / Tech / Politics）、MarketWatch、WSJ Markets / World、Nasdaq、OilPrice、NPR Business、Seeking Alpha、FXStreet、Mining.com、Fortune、Politico Economy，以及美联储、欧洲央行、日本央行、美国能源信息署（EIA）、美国证监会（SEC）等官方公开源；加密 Cointelegraph、Decrypt、The Block、Blockworks；量子 The Quantum Insider、Quantum Computing Report；科技 TechCrunch、Ars Technica、The Verge。同一事件被中外来源同时报道时会合并去重。
- **选事件**：先按来源权重、时效、关键词、涨跌词综合打分，再优先从命中「经济、美股、A股、战争、石油、能源、黄金、量子、加密、期货、中东局势、巴以冲突、台海/南海、中美关系、半导体、OPEC+、页岩油、天然气、央行购金、去美元化、北向资金、注册制、中概股、点阵图、缩表、财报季、量子比特、比特币ETF、DeFi、RWA、股指期货、存款准备金率、财政政策、新质生产力、光伏/储能/氢能」等主线的新闻里挑**最热的一条**；同一事件默认 24 小时内不重复发布或存草稿（`HOT_DEDUPE_HOURS`），相同或相似主题（不同来源、不同措辞报道同一件事）默认至少间隔 8 小时（`HOT_SIMILAR_DEDUPE_HOURS`），已用过则自动顺延到下一条未使用的热点；只生成、不发布时，同一事件默认 6 小时内也不会重复选中（`HOT_GENERATED_DEDUPE_HOURS`），避免反复预览到同一条。
- **热点词汇**：每个板块都扩充了细分词，例如战争下的中东局势/红海航运/台海/军工产业链，石油下的 OPEC+/页岩油/战略储备，黄金下的央行购金/实际利率/金银比，A股下的板块轮动/沪深港通/注册制，美股下的 FAANG/AI概念股/点阵图/期权市场，量子下的量子比特/量子纠错/后量子密码，加密下的减半/DeFi/RWA/NFT，期货下的股指期货/套期保值/基差，经济下的存款准备金率/公开市场操作/新质生产力。过于宽泛的词（如「硬件」「软件」「算法」「政策」「交易量」）不单独收录，改用「量子硬件」「量子算法」这类限定词，避免误判。
- **正文结构**：只写这一条热点，固定三部分——**事情是什么**（根据事件类型自动生成：公司/人物、宏观数据、地缘局势、政策监管、大宗商品、市场行情，分别展示事件经过、涉及主体、关键数字、市场反应等字段）、**会产生哪些影响**（对美股、对A股分别给出利好板块/利空板块及传导逻辑、推演逻辑；只保留与事件相关的原油/黄金价格）、**后续还应该关注哪些方面**（验证清单与分析置信度）。长图文末和百家号发布正文会固定带上 `#股票投资# #实时国际消息#` 话题。
- **封面**：热点事件标题 + 北京时间 + 对美股/A股方向（1200×900），英文事件自动翻译成中文；10 套封面版式每次随机选择。
- **正文样式**：10 套正文模板（配色、头图、栏目标题、卡片圆角、字体）每次随机选择，尽量不连续使用同一套。
- **分析**：规则引擎识别主题（美联储、通胀、地缘冲突、原油供给、黄金、科技财报、A股政策、关税、汇率、大宗商品等），输出对美股和 A股的利多/利空判断、利好与利空板块的传导逻辑、推演逻辑和验证清单；指数涨跌等与事件无关的行情不再堆砌。分析不依赖大模型 API，属于结构化推演，不构成投资建议。
- **输出目录**：`output/hot-日期-时分秒/`
  - `cover.png`：封面（热点事件 + 时间）
  - `images/`：3–4 张长图（头图、事情是什么、影响/原因、页脚，按内容模板）
  - `data.json`：原始结构化数据（事件、分类、行情、分析）
  - `page.html`：手机端预览页
- **状态文件**：`output/latest-hot.json` 指向最新一次生成；`output/hot-published.json` 记录已发布事件；`output/hot-drafted.json` 记录已存草稿事件（下一轮会自动避开）；`output/cron-hot.log` 为定时器日志。

### `.env` 配置

```ini
HOT_INTERVAL_MINUTES=150  # 基准间隔（分钟）
HOT_INTERVAL_JITTER_MINUTES=20  # 随机偏移 ±20 分钟，实际间隔 76~116 分钟
HOT_RUN_ON_START=true     # 启动时先跑一轮
HOT_PUBLISH=true          # false = 只生成不发布
HOT_RETRY_ATTEMPTS=3      # 失败后换新热点重试的最多尝试次数（含首次）
HOT_RETRY_DELAY_SECONDS=30  # 每次重试前等待秒数
HOT_AGENT_ATTEMPTS=3      # 主线失败后 agent 专题兜底次数
HOT_DEDUPE_HOURS=24       # 已发布/草稿事件的去重窗口（精确同一事件）
HOT_SIMILAR_DEDUPE_HOURS=8  # 相同/相似热点至少间隔多少小时（默认 8）
HOT_GENERATED_DEDUPE_HOURS=6  # 只生成不发布时的去重窗口
HOT_TOUTIAO_NO_WAIT=true  # 定时发头条时不等待人工确认
HOT_TRANSLATE=true        # 英文标题自动翻译，失败回退原文
HOT_ARTICLE_FETCH=true    # 抓原文正文补充背景
HOT_REQUIRE_ARTICLE=false # true = 抓不到正文就换一条热点
HOT_ARTICLE_ATTEMPTS=3    # 换热点找正文最多尝试几条
HOT_AI_WRITER=true        # 大模型写作（有密钥即启用，失败回退规则内容）
HOT_LLM_MODEL=deepseek-flash  # 模型名；密钥见 HOT_LLM_API_KEY / ANTHROPIC_AUTH_TOKEN
HOT_AI_TITLE=true         # 用大模型第一个标题作为发布标题
HOT_KEEP_DIRS=72          # 保留最近多少个热点输出目录
```

> `cron:hot` 使用长图版**直接发布**（不走 `PUBLISH_MODE` 草稿模式）。首次使用请先 `npm run login` 完成百家号扫码登录；发布频率较高时建议先用 `HOT_PUBLISH=false` 观察内容质量。`cron:hot:all` 还需要先 `npm run toutiao:login`；头条默认不等待人工确认（把 `HOT_TOUTIAO_NO_WAIT` 设为 `false` 可改为等待）。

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
node scripts/make-cover.js
```

### 整页长图版发布（保留科技感推荐）

百家号阅读端会删除富样式，想让发布后的文章保持和预览页一样的科技感，可以把内容渲染成长图再上传：

```bash
npm run images          # 生成 8 张分段长图到 output/日期/images/
npm run publish:images  # 逐张上传到百家号图床并发布「（长图版）」文章
```

一条命令完成「生成 + 长图 + 发布」：

```bash
npm run generate && npm run images && npm run publish:images
```

长图版正文由图片组成，封面仍是 `cover.png`；文字版 `article.html` 仍会保留，方便搜索收录或手动复制。

如果 `images/manifest.json` 不存在（图片被清理或还没生成），`publish:images` 会自动先执行一次 `images` 再发布。

### 视频生成（9:16 + 16:9，带配音）

```bash
node scripts/make-video.js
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

改完重新执行 `node scripts/make-video.js`。脚本会按「音色 + 参数 + 文案」重新生成配音，不会复用旧音色缓存。

### 美股行情图片版（每天 07:00）

```bash
npm run us:build && npm run us:publish
```

- 内容：三大指数、七大巨头、QQQ/SPY 资金、指数 KDJ、美国宏观 + 地缘/战争要闻
- 封面：日期 + 美股行情（4:3）
- 输出：`output/us-日期/`（`cover.png`、`images/`、`data.json`、`page.html`）
- 单独生成 / 发布：`npm run us:build` / `npm run us:publish`
- 定时：`node scripts/cron-us-images.js`，每天 **07:00**（Asia/Shanghai），日志 `output/cron-us-images.log`
- 同样需要有效登录态和有头浏览器

### 发布到今日头条（自动填充 + 发布）

```bash
# 最近一条热点
npm run toutiao:hot

# agent 专题：先生成，再只发头条
npm run hot:agent:toutiao -- --topic=抗量子加密对加密货币的影响

# 美股图片版 / 主早报图片版（直接调用脚本）
node scripts/publish-toutiao.js
node scripts/publish-toutiao.js --main
```

- `toutiao:hot` 发布 `latest-hot.json` 指向的最近热点
- `hot:agent:toutiao` 先生成 agent 专题（不发百家号），再发今日头条
- 自动流程：填标题 → 写引导语 → 上传 3–4 张长图 → 自动选封面 → 点「预览并发布」→「确认发布」
- 首次/登录失效会打开头条登录页，扫码后自动继续；也可先 `npm run toutiao:login`
- 登录态保存在 `.toutiao-profile/`，已加入 `.gitignore`
- 头条没有公开投稿 API；若编辑器改版导致自动步骤失败，窗口会保持打开，可手动补充后发布
- 发布后在「创作 → 文章」查看状态（审核中 / 已发布）

### 每天 10:00 / 15:00 自动发布长图版

```bash
node scripts/cron-images.js
```

常驻运行后，按 `Asia/Shanghai` 每天 **10:00、15:00** 自动执行：

1. 抓取最新数据并生成文字版/封面
2. 渲染 8 张长图
3. 调用 `publish:images` 上传图片并发布到百家号

日志：`output/cron-images.log`

单独检查定时表达式 / 立即执行一次：

```bash
node scripts/cron-images.js -- --check
node scripts/cron-images.js -- --now
```

注意：

- 发布时会打开**有头浏览器**，建议在带桌面的 Windows 机器上运行；纯 Linux 服务器需要虚拟显示（如 xvfb）。
- 百家号登录态失效时脚本会等待扫码 5 分钟，无人值守会超时，需要先 `npm run login`。
- 该任务与 `npm start` 里 07:30 的文字版定时互不影响；不需要文字版定时可把 `.env` 的 `CRON_ENABLED` 设为 `false`。
- 需要常驻可用 pm2：`pm2 start scripts/cron-images.js --name zaobao-images`。

### 同会话扫码 + 自动发布

百家号在关闭浏览器后登录态可能很快失效，推荐用一条命令完成扫码和发布：

```bash
npm run login && npm run publish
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
node scripts/publish-manual.js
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
| 宏观 | 东方财富快讯 + 新浪 7×24 / 滚动 + 中新网财经 + 界面新闻 | 单源失败不影响其他源 |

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
  collectors/      六大板块数据采集 + hotnews（中外热点 RSS / 7×24）
  analysis/        impact 热点事件对美股/A股的影响推演
  lib/             请求、KDJ、时间、翻译工具
  render/          article（百家号正文）/ page（预览页）/ text（纯文本）/ hot-*（热点正文、封面、10 套模板）
  publish/         baijiahao 自动投稿、图片文章、文件导出
  collect.js       并发采集 + 单板块容错
  scheduler.js     每日早报定时任务
  server.js        Express 控制台与接口
scripts/           login / generate / publish / hot-build / hot-publish / cron-hot
```

## 常见问题

**发布时报“百家号未登录”**：先运行 `npm run login` 扫码；登录浏览器用完要关闭，避免占用 `.baijiahao-profile`。

**生成很慢或某板块暂缺**：数据源偶发限流，`Request` 已带重试；可调大 `.env` 里的 `REQUEST_TIMEOUT` / `REQUEST_RETRIES`（代码默认 15s / 2 次）。

**定时没触发**：确认 `CRON_ENABLED=true`、服务器时区为 `Asia/Shanghai`，且进程一直存活。

**热点速递多久发一次 / 会不会重复**：`npm run cron:hot` 默认间隔 = 150 分钟基准 + 随机(-20~20) 分钟（130~170 分钟），0:00-5:00 不发送（自动顺延到 5:00）；同一事件默认 24 小时内不重复发布，相同或相似热点默认至少间隔 8 小时，若已发过会自动选下一条未使用的热点。只运行 `hot:build` 或 `HOT_PUBLISH=false` 预览时，过去 6 小时生成过的事件也会跳过，不会每次都是同一条。可用 `HOT_INTERVAL_MINUTES`、`HOT_INTERVAL_JITTER_MINUTES`、`HOT_DEDUPE_HOURS`、`HOT_SIMILAR_DEDUPE_HOURS`、`HOT_GENERATED_DEDUPE_HOURS` 调整。

**热点速递只想生成不想发**：把 `.env` 的 `HOT_PUBLISH` 设为 `false`，或运行 `npm run hot:build`；`npm run cron:hot -- --now` 可立即跑一轮。

**想改文案/配色**：改 `src/render/article.js` 与 `src/render/helpers.js`；标题在 `renderTitle()`。
