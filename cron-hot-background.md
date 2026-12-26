# cron:hot 后台常驻运行说明

本文说明如何让热点定时器（`cron:hot`）在后台长期运行，以及为什么会出现“电脑黑屏后就不发送”的情况。

---

## 1. 先分清三种情况

| 情况 | 进程会怎样 | 处理方式 |
| --- | --- | --- |
| 只是黑屏 / 锁屏 / 关闭显示器 | 进程照常运行，不受影响 | 无需处理，保持用户登录即可 |
| 系统进入睡眠 / 休眠 | 所有进程被挂起，定时器停走 | 关闭睡眠（见第 3 节） |
| 关闭终端 / 注销 / 重启 | `npm run cron:hot` 跟着终端一起退出 | 用后台脚本或计划任务（见第 2、4 节） |

发布用的是**有头 Chrome**（`src/publish/image-article.js` 中 `headless: false`），锁屏时仍能正常渲染和上传；但每轮会弹出浏览器窗口，不要手动关闭它。

---

## 2. 后台常驻脚本（推荐）

项目根目录自带 `cron-hot-daemon.js`，一条命令后台启动，关闭终端、锁屏、黑屏都不影响。

### 2.1 命令

```bash
# 后台启动：默认启动即跑一轮，每天 5:00 开始，间隔 150±20 分钟一轮（0-5 点不发送，只发百家号），并在 05:00/09:50/11:30/15:10/22:40 生成行情分析
node cron-hot-daemon.js start

# 后台启动：每轮同时发百家号和今日头条
node cron-hot-daemon.js start --both

# 后台启动：每轮只发今日头条
node cron-hot-daemon.js start --toutiao

# 启动时不立刻跑，等第一个间隔后再执行
node cron-hot-daemon.js start --no-initial

# 只跑一轮后退出（不常驻）
node cron-hot-daemon.js start --now

# 查看 PID、启动时间、运行时长、最近日志
node cron-hot-daemon.js status

# 查看日志；-f 持续跟踪（Ctrl+C 退出）
node cron-hot-daemon.js logs
node cron-hot-daemon.js logs -f

# 停止定时器及其子进程
node cron-hot-daemon.js stop

# 重启
node cron-hot-daemon.js restart
```

对应的 npm 命令：

```bash
npm run cron:hot:bg       # 后台启动（只发百家号）
npm run cron:hot:all:bg   # 后台启动（同时发百家号和今日头条）
npm run cron:hot:status   # 查看状态
npm run cron:hot:logs     # 查看日志（跟随：npm run cron:hot:logs -- -f）
npm run cron:hot:stop     # 停止
```

### 2.2 文件位置

| 内容 | 路径 |
| --- | --- |
| 后台管理脚本 | `cron-hot-daemon.js`（项目根目录） |
| PID / 启动信息 | `output/cron-hot.daemon.json` |
| 运行输出日志 | `output/cron-hot.out.log` |
| 定时器自身日志 | `output/cron-hot.log` |
| 生成的稿件 | `output/` 下的最新目录 |

`output/` 已在 `.gitignore` 中，不会提交到仓库。

### 2.3 脚本行为说明

- 使用 `detached + unref + windowsHide` 启动，进程脱离终端常驻。
- 重复执行 `start` 不会启动第二个实例，会提示“已在后台运行”。
- `stop` 使用 `taskkill /T /F` 结束整棵进程树，正在跑的 Playwright / Chrome 也会一起结束，不留孤儿进程。
- PID 记录会校验命令行是否为本项目的 `cron-hot.js`，避免系统复用 PID 导致误判。
- 启动后 3 秒内如果进程立即退出，会打印最近日志并以非 0 退出码结束，便于发现配置错误。

---

## 3. 关闭系统睡眠（保留关显示器）

以管理员身份运行 PowerShell：

```powershell
powercfg /change standby-timeout-ac 0
powercfg /change hibernate-timeout-ac 0

# 笔记本使用电池时也关闭
powercfg /change standby-timeout-dc 0
powercfg /change hibernate-timeout-dc 0
```

“关闭显示器”可以保留（例如 10 分钟），屏幕黑掉不影响后台任务。

检查当前设置：

```powershell
powercfg /q SCHEME_CURRENT SUB_SLEEP STANDBYIDLE
```

---

## 4. 开机自启（可选）

后台脚本能扛住关终端和锁屏，但**注销、重启后需要重新启动**。可任选一种方式做自启。

### 方案 A：Windows 计划任务（不依赖额外工具）

任务计划程序 → 创建任务：

- **常规**：选择“只在用户登录时运行”。
  - 不要选“不管用户是否登录都要运行”——那会进入 Session 0，有头 Chrome 起不来。
- **触发器**：登录时。
- **操作**：
  - 程序：`C:\Program Files\nodejs\node.exe`
  - 参数：`cron-hot-daemon.js start`
  - 起始于：`E:\AI项目\实时消息`
- **设置**：勾选“如果任务失败，每 1 分钟重启，最多 3 次”；取消“如果计算机改用电池供电，则停止”。

保持用户登录、锁屏即可，不必注销。

### 方案 B：pm2

```bash
npm i -g pm2
pm2 start scripts/cron-hot.js --name hot-brief
pm2 save
pm2 logs hot-brief
```

Windows 开机自启：

```bash
npm i -g pm2-windows-startup
pm2-startup install
pm2 save
```

---

## 5. 验证与排查

```bash
# 看后台进程是否活着
node cron-hot-daemon.js status

# 看日志最后几行
node cron-hot-daemon.js logs

# 检查配置（间隔、时区、是否发布），不会抓数据也不会发布
node scripts/cron-hot.js --check
```

日志里每轮会出现“开始生成热点速递”“热点速递生成完成”“开始发布百家号”“本轮完成”等记录；如果出现“本轮失败”，按提示排查。

常见问题：

- **没有按预期发布**：先确认系统没有睡眠；再看日志里是否有登录失效提示，必要时重新执行 `npm run login` 扫码。
- **发布窗口被手动关闭**：有头 Chrome 被关闭会导致本轮发布失败，下一轮会重新打开。
- **想先只生成不发布**：把 `.env` 里的 `HOT_PUBLISH` 设为 `false`，后台启动时也会继承该配置。
- **多个实例**：不要同时用 pm2 和后台脚本启动；同一时间只保留一个定时器。

---

## 6. 相关文件

- `scripts/cron-hot.js` — 定时器主逻辑（间隔 150±20 分钟，0:00-5:00 不发送，调用生成与发布）
- `cron-hot-daemon.js` — 后台启动 / 停止 / 状态 / 日志管理
- `scripts/hot-build.js` — 生成封面与长图
- `scripts/hot-publish.js` — 发布到百家号
- `README.md` — 项目总说明
