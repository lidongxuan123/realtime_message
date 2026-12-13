    "login": "node scripts/login-baijiahao.js", // 百家号登录
    "hot:build": "node scripts/hot-build.js",  // 热点只打包
    "hot:publish": "node scripts/hot-publish.js", // 热点只发布
    "hot:run": "node scripts/hot-topic.js",  // 打包+发布到百家号
    "hot:run:toutiao": "node scripts/hot-topic.js --toutiao",  // 打包+发布到头条
    "hot:run:all": "node scripts/hot-topic.js --both", // 打包和发布到头条和百家号
    "hot:draft": "node scripts/hot-topic.js --draft",  // 百家号存草稿
    "hot:agent": "node scripts/hot-agent-topic.js",  // 智能体生成+发布百家号


    "hot:agent:toutiao": "node scripts/hot-agent-toutiao.js",// 智能体生成+发布头条
    "hot:quantum": "node scripts/hot-topic.js --format=format-2 --keyword=抗量子加密对加密货币的影响",
    "hot:quantum:draft": "node scripts/hot-agent-topic.js --topic=抗量子加密对加密货币的影响 --draft",
    "hot:quantum:toutiao": "node scripts/hot-agent-topic.js --topic=抗量子加密对加密货币的影响 --no-publish && node scripts/publish-toutiao.js --hot",
    "cron:hot": "node scripts/cron-hot.js", // 定时器发送百家号
    "cron:hot:bg": "node cron-hot-daemon.js start", // 后台运行百家号
    "cron:hot:stop": "node cron-hot-daemon.js stop", // 后台运行关闭


    "cron:hot:all": "node scripts/cron-hot.js --both", // 定时器发送两个

    "cron:hot:all:bg": "node cron-hot-daemon.js start --both", // 后台运行两个
    "cron:hot:toutiao": "node scripts/cron-hot.js --toutiao", // 定时器只发送头条
    "cron:hot:toutiao:bg": "node cron-hot-daemon.js start --toutiao", // 后台只发送头条
    "cron:hot:status": "node cron-hot-daemon.js status", // 查看后台运行状态
    "cron:hot:logs": "node cron-hot-daemon.js logs", // 查看后台运行日志
    "toutiao:login": "node scripts/login-toutiao.js", // 头条登录
    "toutiao:hot": "node scripts/publish-toutiao.js --hot", // 头条发布和创建
    "fix:existing": "node scripts/fix-existing.js"


    // 参数使用说明
    // --format=format-2
//     npm run hot:run -- --keyword=黄仁勋
    
// # 启动时不立刻跑，等第一个 69 分钟后再执行
// npm run cron:hot -- --no-initial


// npm run hot:agent -- --topic=抗量子加密对加密货币的影响
// npm run hot:agent -- --topic=抗量子加密对加密货币的影响 --draft
// npm run hot:agent -- --topic=抗量子加密对加密货币的影响 --no-publish