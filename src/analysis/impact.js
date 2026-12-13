/**
 * 热点事件影响分析（规则引擎）
 *
 * 不依赖大模型 API：用「主题识别 + 方向权重 + 板块映射」生成对美股 / A股的影响判断，
 * 再叠加实时行情做交叉验证。结论是结构化推演，不构成投资建议。
 */

const THEMES = [
  // ---------- 美联储 / 利率 ----------
  {
    id: 'fed-ease',
    label: '美联储转向宽松',
    re: /(?=.*(?:美联储|联储|鲍威尔|\bfed\b|federal reserve|powell))(?=.*(?:降息|鸽派|暂停加息|宽松|\bcut\b|dovish|\bpause\b))/i,
    exclude: /降息预期(?:降温|回落|下降|减弱)|降息概率(?:下降|回落)|cut expectations (?:fade|fall|diminish)/i,
    us: {
      score: 1.2,
      up: ['纳斯达克科技', '成长股', '黄金', '美债'],
      down: ['银行'],
      points: [
        '利率下行预期压低估值分母，纳指与长久期成长股（软件、半导体）弹性最大。',
        '美元与美债收益率同步走弱时，黄金和高股息资产受益，银行净息差承压。',
      ],
    },
    cn: {
      score: 0.9,
      up: ['券商', '科技成长', '外资重仓', '黄金'],
      down: ['出口链'],
      points: [
        '中美利差收窄缓解人民币压力，外资风险偏好回升，利好北向资金偏好的核心资产。',
        '流动性预期改善时，券商与科技成长通常率先反应，黄金股跟随金价走强。',
      ],
    },
    watch: ['美债收益率与美元指数是否同步回落', '北向资金是否连续净流入'],
  },
  {
    id: 'fed-tight',
    label: '美联储偏鹰 / 加息',
    re: /(?=.*(?:美联储|联储|鲍威尔|\bfed\b|federal reserve|powell))(?=.*(?:加息|鹰派|不降息|收紧|higher for longer|rate hike|hawkish|tighten))/i,
    exclude: /加息预期(?:降温|回落|下降)|rate hike expectations (?:fade|fall)/i,
    us: {
      score: -1.2,
      up: ['银行', '美元', '价值股'],
      down: ['纳斯达克科技', '成长股', '黄金', '美债'],
      points: [
        '利率更高更久压制高估值资产，纳指与成长股首当其冲。',
        '美元走强、美债收益率上行，黄金和新兴市场承压，银行与价值风格相对抗跌。',
      ],
    },
    cn: {
      score: -0.9,
      up: ['银行', '高股息'],
      down: ['成长股', '外资重仓', '黄金'],
      points: [
        '人民币汇率与外资流入承压，成长股估值受海外利率约束。',
        '高股息、银行等防御方向相对占优，但难对冲整体风险偏好回落。',
      ],
    },
    watch: ['人民币汇率中间价与离岸价差', '外资重仓股成交是否放大'],
  },
  {
    id: 'core-inflation',
    label: '核心通胀顽固',
    re: /(?=.*(?:核心CPI|核心通胀|\bcore (?:CPI|inflation)\b))(?=.*(?:升温|反弹|顽固|超预期|sticky|\brebound\b|\brise\b|\bhot\b|above))/i,
    us: {
      score: -1.0,
      up: ['资源', '高股息'],
      down: ['成长股', '美债', '黄金'],
      points: [
        '整体CPI可能受能源价格拖累回落，但核心通胀更反映内生压力，市场会推迟对美联储转向的定价。',
        '美债收益率上行压制成长股估值，黄金与实际利率反向承压；资源与高股息相对抗跌。',
      ],
    },
    cn: {
      score: -0.6,
      up: ['资源', '高股息'],
      down: ['成长股', '外资重仓'],
      points: [
        '海外利率 higher for longer 压缩成长股估值，外资风险偏好下降。',
        '资源与高股息相对抗跌，但需警惕输入型通胀对中下游制造业的挤压。',
      ],
    },
    watch: ['核心CPI环比与超级核心服务通胀', '美联储官员对核心通胀的表态'],
  },
  {
    id: 'inflation-pass-through',
    label: '通胀传导压力',
    re: /(?=.*(?:能源价格|能源|油价|原油|\boil\b|energy))(?=.*(?:核心通胀|通胀|inflation))(?=.*(?:过热|放大|增强|压力|升温|加剧|overheat|amplif|pass.?through|stronger))/i,
    us: {
      score: -0.9,
      up: ['能源', '资源'],
      down: ['成长股', '美债', '黄金'],
      points: [
        '经济过热会放大能源价格向核心通胀的传导，市场担心美联储更难转向宽松。',
        '美债收益率上行压制成长股估值；能源与资源相对受益。',
      ],
    },
    cn: {
      score: -0.5,
      up: ['资源', '高股息'],
      down: ['成长股', '外资重仓'],
      points: [
        '海外通胀传导压力推迟降息预期，成长股估值受约束。',
        '资源与高股息相对抗跌，但需警惕输入型通胀对中下游制造的挤压。',
      ],
    },
    watch: ['核心通胀传导系数与美联储表态', '能源价格与经济增长的边际变化'],
  },
  {
    id: 'inflation-hot',
    label: '美国通胀升温',
    re: /(?=.*(?:CPI|PPI|通胀|inflation))(?=.*(?:超预期|高于预期|反弹|升温|顽固|accelerat|\bhot\b|above|sticky|rebound|rise))/i,
    exclude: /核心CPI|核心通胀|\bcore (?:CPI|inflation)\b/i,
    us: {
      score: -0.9,
      up: ['能源', '资源'],
      down: ['成长股', '美债', '黄金'],
      points: [
        '通胀超预期推迟降息时点，美债收益率上行直接压制成长股估值。',
        '若通胀由能源驱动，能源与资源板块反而受益，但会挤压消费与航空利润。',
      ],
    },
    cn: {
      score: -0.5,
      up: ['资源', '高股息'],
      down: ['成长股', '外资重仓'],
      points: [
        '海外利率上行压缩国内成长股估值空间，外资风险偏好下降。',
        '资源与高股息相对抗跌，但需警惕输入型通胀对中下游制造业的挤压。',
      ],
    },
    watch: ['美联储官员后续讲话', '美债 10 年期收益率是否突破前高'],
  },
  {
    id: 'inflation-cool',
    label: '美国通胀降温',
    re: /(?=.*(?:CPI|PPI|通胀|inflation))(?=.*(?:低于预期|回落|降温|放缓|cool|below|ease|slow|decline))/i,
    exclude: /经济过热|传导效应|放大.*(?:通胀|传导)|核心通胀.*(?:升温|压力|顽固)/i,
    us: {
      score: 0.9,
      up: ['成长股', '纳斯达克科技', '美债', '黄金'],
      down: ['美元'],
      points: [
        '通胀降温强化降息预期，美债收益率回落利好成长股与黄金。',
        '美元走弱通常带动风险资产普涨，但需确认不是需求走弱导致的被动降温。',
      ],
    },
    cn: {
      score: 0.5,
      up: ['成长股', '外资重仓', '黄金'],
      down: [],
      points: [
        '海外流动性预期改善，外资偏好回升，成长与核心资产受益。',
        '人民币压力缓解，为国内政策留出更多空间。',
      ],
    },
    watch: ['降息预期概率变化（利率期货）', '人民币汇率是否企稳'],
  },

  // ---------- 地缘 / 战争 ----------
  {
    id: 'war-escalation',
    label: '地缘冲突升级',
    re: /战争|冲突|空袭|导弹|无人机|袭击|军事行动|升级|入侵|轰炸|封锁|escalat|\bwars?\b|\bconflicts?\b|airstrike|missile|invasion|bombing|blockade/i,
    us: {
      score: -0.9,
      up: ['能源', '军工', '黄金', '美元'],
      down: ['航空', '旅游', '消费', '高估值成长'],
      points: [
        '地缘风险抬升触发避险交易：资金流向美元、美债与黄金，风险资产波动放大。',
        '能源与军工受益于供应担忧和国防开支预期，航空、旅游与可选消费承压。',
      ],
    },
    cn: {
      score: -0.7,
      up: ['军工', '黄金', '石油石化'],
      down: ['航空', '出行链', '出口链'],
      points: [
        'A股风险偏好短线受抑，资金更倾向军工、黄金、石油等防御与资源方向。',
        '若冲突推高油价，航空、化工、交运成本压力上升，出口链情绪也会受拖累。',
      ],
    },
    watch: ['原油与黄金的避险溢价能否持续', '冲突是否波及主要产油区或航运通道'],
  },
  {
    id: 'war-deescalation',
    label: '局势缓和 / 停火',
    re: /停火|和谈|谈判|休战|缓和|ceasefire|peace talk|truce|de.?escalat/i,
    us: {
      score: 0.8,
      up: ['航空', '旅游', '消费', '成长股'],
      down: ['军工', '能源', '黄金'],
      points: [
        '风险溢价回落，资金从军工、能源与黄金回流风险资产，航空与消费弹性较大。',
        '若油价同步回落，通胀预期降温还会强化降息交易。',
      ],
    },
    cn: {
      score: 0.6,
      up: ['航空', '消费', '出口链', '成长股'],
      down: ['军工', '黄金', '石油石化'],
      points: [
        '外部不确定性下降，A股风险偏好修复，前期受避险压制的成长与消费更受益。',
        '油价回落利好航空、化工与交运，军工与黄金则面临资金分流。',
      ],
    },
    watch: ['停火协议是否具备约束力', '油价回落幅度与持续性'],
  },

  {
    id: 'defense-spending',
    label: '国防开支 / 军工',
    re: /(?=.*(?:国防预算|军费|军工产业链|军工|军贸|军民融合|国防开支|军事援助|武器出口|防空系统|战斗机|航母|导弹))(?=.*(?:增加|上调|增长|追加|订单|采购|批准|通过|扩大|创新高|预算|出口|交付|演习|部署))/i,
    us: {
      score: 0.3,
      up: ['军工', '国防', '航空航天', '船舶'],
      down: ['黄金', '消费'],
      points: [
        '国防预算与订单增加直接改善军工企业收入和在手订单，航空航天、船舶与导弹产业链受益。',
        '地缘风险上升时军工相对受益，但避险资金也可能同时推升黄金。',
      ],
    },
    cn: {
      score: 0.4,
      up: ['国防军工', '航空航天', '船舶', '军工电子'],
      down: [],
      points: [
        '军费与装备采购预期升温，A股军工板块的订单和估值弹性较大。',
        '军民融合与军贸出口是中长期增量，短期仍要看订单落地和交付节奏。',
      ],
    },
    watch: ['国防预算与装备采购落地', '订单、交付与军贸出口进展'],
  },

  // ---------- 石油 ----------
  {
    id: 'oil-price-down',
    label: '油价回落',
    re: /(?=.*(?:原油|石油|油价|\bcrude\b|\boil\b|\bbrent\b|\bwti\b))(?=.*(?:收跌|下跌|大跌|重挫|跌幅|\bdecline\b|\bfall\b|\bdrop\b|\bslump\b|\bplunge\b|\btumble\b))/i,
    us: {
      score: -0.1,
      up: ['航空', '化工', '消费', '运输'],
      down: ['能源', '油服'],
      points: [
        '油价回落降低航空、化工和运输成本，消费也可能受益于汽油价格下降。',
        '能源与油服盈利预期下修，但低油价有助于通胀降温。',
      ],
    },
    cn: {
      score: 0.2,
      up: ['航空', '化工', '交运', '消费'],
      down: ['石油石化', '油服'],
      points: [
        '成本端改善利好航空、化工、物流与下游消费。',
        '石油石化盈利承压，但油价回落对国内通胀和政策空间偏友好。',
      ],
    },
    watch: ['油价下跌的持续性与供需驱动', '航空、化工成本端改善幅度'],
  },
  {
    id: 'oil-price-up',
    label: '油价上涨',
    re: /(?=.*(?:原油|石油|油价|\bcrude\b|\boil\b|\bbrent\b|\bwti\b))(?=.*(?:收涨|上涨|大涨|飙升|涨幅|\brise\b|\bsurge\b|\bsoar\b|\bjump\b|\bclimb\b))/i,
    us: {
      score: -0.2,
      up: ['能源', '油服', '煤炭'],
      down: ['航空', '化工', '运输', '消费'],
      points: [
        '油价上涨增厚能源与油服利润，但会推升通胀预期并挤压航空、化工和消费。',
        '若油价持续高位，美债收益率和降息预期可能受到扰动。',
      ],
    },
    cn: {
      score: -0.1,
      up: ['石油石化', '油服', '煤炭'],
      down: ['航空', '化工', '交运'],
      points: [
        'A股石油石化、油服直接受益于油价和资本开支预期。',
        '航空、化工、物流成本上升，中下游制造业利润受挤压。',
      ],
    },
    watch: ['OPEC+ 产量表态', '油价对通胀和航空化工成本的影响'],
  },
  {
    id: 'oil-tight',
    label: '原油供给收紧',
    re: /(?=.*(?:原油|石油|油价|\bcrude\b|\boil\b|\bopec\b|\bbrent\b|\bwti\b|energy))(?=.*(?:减产|供应中断|禁运|停产|库存下降|霍尔木兹|红海|\bcut\b|disruption|embargo|outage|\bdraw\b|attack))/i,
    us: {
      score: -0.4,
      up: ['能源', '油服', '煤炭'],
      down: ['航空', '化工', '运输', '消费'],
      points: [
        '油价上行直接增厚能源与油服利润，但推升通胀预期，压缩降息空间。',
        '航空、化工、运输等成本敏感行业承压，消费也可能受到汽油价格挤压。',
      ],
    },
    cn: {
      score: -0.3,
      up: ['石油石化', '油服', '煤炭'],
      down: ['航空', '化工', '交运'],
      points: [
        'A股石油石化、油服直接受益于油价与资本开支预期。',
        '航空、化工、物流成本上升，若油价持续高位，中下游制造业利润受挤压。',
      ],
    },
    watch: ['OPEC+ 后续产量表态', '美国原油库存与页岩油增产节奏'],
  },
  {
    id: 'oil-glut',
    label: '原油供给宽松',
    re: /(?=.*(?:原油|石油|油价|\bcrude\b|\boil\b|opec|brent|wti|energy))(?=.*(?:增产|供应过剩|库存增加|需求疲弱|释放储备|increase|glut|oversupply|build|weak demand|release))/i,
    us: {
      score: 0.3,
      up: ['航空', '化工', '消费', '运输'],
      down: ['能源', '油服'],
      points: [
        '油价回落降低运输与制造成本，航空、化工和消费利润率改善。',
        '能源与油服盈利预期下修，但低油价有助于整体通胀降温。',
      ],
    },
    cn: {
      score: 0.3,
      up: ['航空', '化工', '交运', '消费'],
      down: ['石油石化'],
      points: [
        '成本端改善利好航空、化工、物流与下游消费。',
        '石油石化盈利承压，但油价回落对国内通胀与政策空间偏友好。',
      ],
    },
    watch: ['OPEC+ 是否调整减产协议', '全球制造业与航空煤油需求'],
  },

  {
    id: 'new-energy',
    label: '新能源 / 储能',
    re: /(?=.*(?:新能源|光伏|风电|储能|氢能|锂电|电网|核电|碳中和|碳交易|清洁能源|可再生能源|ESG))(?=.*(?:政策|装机|招标|中标|产能|扩产|订单|投资|需求|价格|出口|补贴|反倾销|关税|突破|规划|目标|增长|下降|过剩|内卷|并网|消纳|商业化))/i,
    us: {
      score: 0.2,
      up: ['储能', '光伏', '电网设备', '新能源车'],
      down: ['煤炭', '传统能源'],
      points: [
        '新能源装机、储能招标与电网投资，是相关企业订单和盈利的直接驱动。',
        '利率与补贴政策会影响高估值新能源资产的折现和需求预期。',
      ],
    },
    cn: {
      score: 0.4,
      up: ['储能', '光伏', '风电', '电网设备', '锂电'],
      down: ['煤炭', '传统能源'],
      points: [
        'A股新能源板块对装机、招标和产业链价格高度敏感，政策与订单是主要催化。',
        '供给过剩或价格战会压制盈利，需区分出货量增长和单瓦盈利。',
      ],
    },
    watch: ['装机与招标数据', '产业链价格与产能出清', '海外关税、补贴与并网消纳'],
  },

  // ---------- 黄金 ----------
  {
    id: 'gold-rally',
    label: '黄金走强 / 避险升温',
    re: /(?=.*(?:黄金|金价|白银|\bgold\b|bullion|silver))(?=.*(?:新高|上涨|大涨|突破|飙升|record|surge|soar|rally|\brise|jump))/i,
    us: {
      score: -0.2,
      up: ['黄金矿', '白银', '防御'],
      down: ['高估值成长'],
      points: [
        '金价走强多对应实际利率下行或避险需求上升，金矿股盈利弹性大于金价本身。',
        '若由避险驱动，风险资产整体波动会加大，成长股相对承压。',
      ],
    },
    cn: {
      score: -0.1,
      up: ['黄金股', '有色'],
      down: ['高估值成长'],
      points: [
        'A股黄金与有色板块直接受益于金价，但需区分避险驱动还是流动性驱动。',
        '若金价上涨来自risk-off，题材成长股的风险偏好反而会被压制。',
      ],
    },
    watch: ['实际利率与美元指数', '黄金 ETF 持仓变化'],
  },
  {
    id: 'gold-selloff',
    label: '黄金回落',
    re: /(?=.*(?:黄金|金价|白银|\bgold\b|bullion|\bsilver\b))(?=.*(?:下跌|大跌|回落|走弱|跳水|新低|\bfall\b|\bdrop\b|\bslump\b|\bplunge\b|\bdecline\b|\blow\b))/i,
    us: {
      score: 0.2,
      up: ['成长股', '消费'],
      down: ['黄金矿', '白银'],
      points: [
        '金价回落往往对应实际利率上行或避险需求下降，金矿股盈利预期下修。',
        '若回落由风险偏好回升驱动，成长与消费板块相对受益。',
      ],
    },
    cn: {
      score: 0.1,
      up: ['成长股', '消费'],
      down: ['黄金股', '有色'],
      points: [
        '黄金股短线承压，资金可能回流成长与消费。',
        '若金价下跌伴随美元走强，需留意外资流向与人民币压力。',
      ],
    },
    watch: ['美元指数与实际利率', '黄金股成交量是否放大'],
  },

  {
    id: 'gold-demand',
    label: '央行购金 / 去美元化',
    re: /(?=.*(?:央行购金|增持黄金|黄金储备|央行储备|去美元化|储备多元化))(?=.*(?:增加|增持|上升|创新高|购买|储备|多元化|制裁|冻结))/i,
    us: {
      score: 0.2,
      up: ['黄金', '金矿'],
      down: ['美元'],
      points: [
        '央行持续购金与储备多元化，为黄金提供中长期需求支撑。',
        '去美元化叙事会削弱美元资产配置需求，但短期仍受实际利率影响。',
      ],
    },
    cn: {
      score: 0.2,
      up: ['黄金', '黄金股'],
      down: [],
      points: [
        '央行购金和避险需求提升黄金板块关注度，金价弹性向黄金股传导。',
        'A股黄金股还受金价、产量和成本共同影响，需区分金价上涨与盈利兑现。',
      ],
    },
    watch: ['全球央行购金数据', '美元指数与实际利率', '地缘风险与储备多元化'],
  },

  // ---------- 加密资产 / 量子 ----------
  {
    id: 'crypto-rally',
    label: '加密资产走强',
    re: /(?=.*(?:比特币|以太坊|加密货币|数字货币|\bbitcoin\b|\bethereum\b|\bcrypto\b|blockchain))(?=.*(?:上涨|大涨|飙升|新高|突破|反弹|\brally\b|\bsurge\b|\bsoar\b|record high|\bjump\b|\bclimb\b))/i,
    us: {
      score: 0.4,
      up: ['加密交易所', '矿业', '区块链', '算力'],
      down: ['黄金', '高股息'],
      points: [
        '加密资产走强提升风险偏好，交易所、矿业和算力方向弹性较大。',
        '资金从防御方向分流，黄金与高股息可能相对跑输。',
      ],
    },
    cn: {
      score: 0.2,
      up: ['数字货币', '区块链', '算力', '网络安全'],
      down: ['黄金', '高股息'],
      points: [
        '海外加密资产情绪回暖，A股数字货币、区块链和算力概念容易联动。',
        '风险偏好回升时，黄金与高股息可能阶段性跑输。',
      ],
    },
    watch: ['比特币ETF资金流与成交量', '监管政策与链上数据'],
  },
  {
    id: 'crypto-selloff',
    label: '加密资产走弱',
    re: /(?=.*(?:比特币|以太坊|加密货币|数字货币|\bbitcoin\b|\bethereum\b|\bcrypto\b|blockchain))(?=.*(?:下跌|大跌|暴跌|新低|跳水|回落|\bselloff\b|\bsell-off\b|\bplunge\b|\bcrash\b|\bslump\b|\bdrop\b))/i,
    us: {
      score: -0.4,
      up: ['黄金', '高股息'],
      down: ['加密交易所', '矿业', '区块链', '算力'],
      points: [
        '加密资产走弱压制风险偏好，交易所、矿业和算力方向承压。',
        '资金回流防御，黄金与高股息相对抗跌。',
      ],
    },
    cn: {
      score: -0.2,
      up: ['黄金', '高股息'],
      down: ['数字货币', '区块链', '算力', '网络安全'],
      points: [
        'A股数字货币与区块链概念容易受海外加密情绪拖累。',
        '黄金与高股息相对抗跌，但难对冲成长方向的调整。',
      ],
    },
    watch: ['比特币能否守住关键支撑', '监管与ETF资金流变化'],
  },
  {
    id: 'quantum-crypto',
    label: '量子加密 / 量子安全',
    re: /(?=.*(?:量子|quantum))(?=.*(?:加密|密码|安全|security|encryption|cryptography|区块链|bitcoin|crypto))/i,
    us: {
      score: 0.3,
      up: ['量子计算', '网络安全', '加密技术'],
      down: ['传统加密'],
      points: [
        '量子计算对传统加密体系构成长期挑战，量子安全与后量子密码方向受益。',
        '传统加密与部分区块链安全叙事可能承压，但短期影响偏主题。',
      ],
    },
    cn: {
      score: 0.3,
      up: ['量子科技', '网络安全', '密码安全'],
      down: [],
      points: [
        '量子加密与后量子密码主题容易获得资金关注，网络安全与密码安全方向受益。',
        'A股相关标的偏主题投资，需关注政策与订单落地。',
      ],
    },
    watch: ['后量子密码标准与政策进展', '量子计算商业化进度'],
  },

  // ---------- 美股 ----------
  {
    id: 'us-tech-beat',
    label: '美股科技财报超预期',
    re: /(?=.*(?:英伟达|苹果|微软|特斯拉|亚马逊|谷歌|\bmeta\b|\bnvidia\b|\bapple\b|\bmicrosoft\b|\btesla\b|\bamazon\b|\bgoogle\b|科技股|财报|\bearnings\b|\bguidance\b|半导体|\bchips?\b))(?=.*(?:超预期|好于预期|上调|创新高|大涨|\bbeat\b|\bstrong\b|\braise\b|\brecord\b|\bsurge\b|\bsoar\b))/i,
    us: {
      score: 1.1,
      up: ['半导体', 'AI算力', '科技巨头', '纳斯达克'],
      down: [],
      points: [
        '科技巨头业绩与指引超预期，直接抬升纳指与AI算力链盈利预期。',
        '若资本开支指引同步上调，半导体、服务器、电力等上游环节受益更明显。',
      ],
    },
    cn: {
      score: 0.5,
      up: ['AI算力', '光模块', '半导体', '消费电子'],
      down: [],
      points: [
        '美股科技财报是A股AI算力链的情绪锚，光模块、服务器、液冷、PCB 容易联动。',
        '若业绩由AI需求驱动，国内算力基础设施与半导体设备方向更受益。',
      ],
    },
    watch: ['后续指引与资本开支', 'A股算力链能否放量跟涨'],
  },
  {
    id: 'us-tech-rally',
    label: '美股科技股走强',
    re: /(?=.*(?:英伟达|苹果|微软|特斯拉|亚马逊|谷歌|\bmeta\b|\bnvidia\b|\bapple\b|\bmicrosoft\b|\btesla\b|\bamazon\b|\bgoogle\b|科技股|半导体|\bchips?\b))(?=.*(?:飙升|大涨|暴涨|反弹|走高|\bsurge\b|\bsoar\b|\brally\b|\bjump\b|\bclimb\b|\brebound\b))/i,
    us: {
      score: 0.7,
      up: ['科技巨头', '半导体', '纳斯达克', 'AI算力'],
      down: ['黄金', '高股息'],
      points: [
        '科技股走强提升风险偏好，纳指与半导体链弹性较大。',
        '资金从防御方向回流成长，黄金与高股息可能相对跑输。',
      ],
    },
    cn: {
      score: 0.4,
      up: ['AI算力', '半导体', '光模块', '消费电子'],
      down: ['黄金', '高股息'],
      points: [
        '美股科技情绪回暖，A股算力链与消费电子容易联动。',
        '风险偏好回升时，黄金与高股息可能阶段性跑输。',
      ],
    },
    watch: ['科技股上涨能否扩散到中小盘', 'A股算力链的跟涨力度'],
  },
  {
    id: 'us-tech-miss',
    label: '美股科技财报不及预期',
    re: /(?=.*(?:英伟达|苹果|微软|特斯拉|亚马逊|谷歌|\bmeta\b|\bnvidia\b|\bapple\b|\bmicrosoft\b|\btesla\b|\bamazon\b|\bgoogle\b|科技股|财报|\bearnings\b|\bguidance\b|半导体|\bchips?\b))(?=.*(?:不及预期|低于预期|下调|大跌|暴跌|市值蒸发|蒸发|下滑|走低|危机|审查|\bmiss\b|\bweak\b|\bcut\b|\bslump\b|\bplunge\b|\btumble\b|\bwarn\b|\blost\b|\bloses\b|\bshed\b|\berased\b|\bdeepens\b|\bscru\w*\b|\bcrisis\b|\bfall\b|\bfalls\b|\bdrop\b))/i,
    us: {
      score: -1.1,
      up: ['黄金', '高股息', '防御'],
      down: ['半导体', 'AI算力', '科技巨头', '纳斯达克'],
      points: [
        '业绩或指引不及预期会直接杀估值，纳指与半导体链波动放大。',
        '若资本开支下修，上游算力、设备与电力配套的订单预期也会被下修。',
        '风险偏好回落时，黄金与高股息等防御方向可能承接部分避险资金。',
      ],
    },
    cn: {
      score: -0.5,
      up: ['黄金', '高股息'],
      down: ['AI算力', '光模块', '半导体', '消费电子'],
      points: [
        'A股AI算力链与消费电子容易受美股科技情绪拖累，高估值方向承压。',
        '若下跌来自需求担忧，国内出口链与半导体设备同样需要谨慎。',
        '黄金与高股息可能承接部分避险资金，但难对冲成长方向的调整。',
      ],
    },
    watch: ['纳指能否守住关键均线', 'A股算力链低开后的承接力度'],
  },
  {
    id: 'ai-capex',
    label: 'AI / 算力资本开支扩张',
    re: /(?=.*(?:\bAI\b|人工智能|算力|数据中心|资本开支|\bcapex\b|\bdata center\b|\bdata centres?\b|artificial intelligence))(?=.*(?:扩张|上调|增加|投资|建设|\bboost\b|\braise\b|\bexpand\b|\binvest\b|\bbuild\b|\bplans?\b))/i,
    us: {
      score: 0.7,
      up: ['AI算力', '半导体', '电力', '服务器'],
      down: [],
      points: [
        'AI资本开支扩张强化算力链景气度，半导体、服务器与电力配套受益。',
        '需关注投资回报周期与估值透支风险，利好更偏向订单能见度高的环节。',
      ],
    },
    cn: {
      score: 0.6,
      up: ['光模块', '服务器', '液冷', '电力设备'],
      down: [],
      points: [
        '海外云厂商资本开支是A股算力链的核心驱动，光模块、液冷、服务器弹性较大。',
        '电力设备与铜等上游材料也会间接受益于数据中心建设。',
      ],
    },
    watch: ['云厂商资本开支指引', '算力链订单与排产数据'],
  },

  // ---------- A股 / 中国政策 ----------
  {
    id: 'cn-policy-ease',
    label: '中国稳增长 / 政策宽松',
    re: /降准|证监会|国务院|政治局|平准基金|汇金|国家队|印花税|资本市场|稳增长|一揽子|刺激政策|中国央行|人民银行|LPR|专项债|活跃资本市场|支持股市/i,
    us: {
      score: 0.2,
      up: ['中概股', '大宗商品', '跨国企业'],
      down: [],
      points: [
        '中国政策宽松改善全球需求预期，中概与大宗商品风险偏好边际回升。',
        '对美股的直接映射有限，更多体现在跨国企业中国收入预期与大宗商品价格。',
      ],
    },
    cn: {
      score: 1.3,
      up: ['券商', '地产链', '消费', '基建'],
      down: [],
      points: [
        '政策宽松直接改善流动性与风险偏好，券商、地产链、消费与基建是最直接受益方向。',
        '若伴随增量资金入场，两市成交额放大是行情持续性的关键验证。',
      ],
    },
    watch: ['政策落地细则与资金规模', '两市成交额能否持续放大'],
  },
  {
    id: 'cn-policy-tight',
    label: '监管收紧 / 风险处置',
    re: /监管处罚|立案调查|退市|严监管|限制减持|IPO收紧|风险处置|债务违约|房地产风险|城投风险/i,
    us: {
      score: -0.2,
      up: [],
      down: ['中概股'],
      points: [
        '监管与信用风险抬升会压制中概股风险偏好，对美股的直接传导有限。',
        '若风险跨市场扩散，全球资金可能阶段性降低新兴市场敞口。',
      ],
    },
    cn: {
      score: -0.8,
      up: ['高股息'],
      down: ['券商', '中小盘', '题材股'],
      points: [
        '监管收紧与风险处置压制风险偏好，中小盘和题材股波动加大。',
        '资金更倾向高股息与防御方向，券商情绪也会受到拖累。',
      ],
    },
    watch: ['风险处置范围是否扩大', '两市跌停家数与成交额'],
  },
  {
    id: 'cn-data-strong',
    label: '中国经济数据强劲',
    re: /(?=.*(?:中国|国内|社融|M2|PMI|工业增加值|零售|出口|进口|GDP))(?=.*(?:超预期|回升|改善|强劲|扩张|好于预期|\bbeat\b|\bstrong\b|\brebound\b|\bexpand\b|\bimprove\b))/i,
    us: {
      score: 0.2,
      up: ['大宗商品', '跨国企业', '中概股'],
      down: [],
      points: [
        '中国需求预期改善利好大宗商品与跨国企业收入，但对美股指数影响偏间接。',
        '若数据推动人民币走强，外资对中国资产的配置意愿会提升。',
      ],
    },
    cn: {
      score: 0.7,
      up: ['周期', '消费', '银行', '有色'],
      down: [],
      points: [
        '经济数据超预期改善盈利预期，周期、消费与银行受益于基本面修复。',
        '若社融与PMI同步改善，市场风格可能从防御转向顺周期。',
      ],
    },
    watch: ['后续数据能否连续验证', '顺周期板块成交占比'],
  },
  {
    id: 'cn-data-weak',
    label: '中国经济数据疲弱',
    re: /(?=.*(?:中国|国内|社融|M2|PMI|工业增加值|零售|出口|进口|GDP))(?=.*(?:不及预期|回落|放缓|疲弱|收缩|低于预期|\bmiss\b|\bweak\b|\bslow\b|\bcontract\b|\bdecline\b))/i,
    us: {
      score: -0.2,
      up: [],
      down: ['大宗商品', '跨国企业', '中概股'],
      points: [
        '中国需求走弱压制大宗商品与跨国企业盈利预期，中概股情绪承压。',
        '对美股指数影响偏结构性，更多体现在资源与工业品。',
      ],
    },
    cn: {
      score: -0.6,
      up: ['基建', '地产链'],
      down: ['周期', '消费', '银行'],
      points: [
        '数据疲弱压制顺周期盈利预期，市场转向政策博弈，基建与地产链可能有主题机会。',
        '若政策预期升温，指数下行空间有限，但风格切换会加快。',
      ],
    },
    watch: ['稳增长政策是否加码', '顺周期与防御风格的相对强弱'],
  },

  // ---------- 关税 / 贸易 / 芯片 ----------
  {
    id: 'tariff',
    label: '关税 / 贸易摩擦',
    re: /关税|贸易战|贸易摩擦|出口管制|实体清单|制裁|反倾销|tariff|trade war|export control|entity list|sanction|anti.?dumping/i,
    us: {
      score: -0.5,
      up: ['本土制造', '军工'],
      down: ['跨国供应链', '零售', '科技硬件'],
      points: [
        '关税与出口管制抬升供应链成本，跨国企业与硬件板块承压。',
        '本土制造与国防方向可能获得政策倾斜，但难以对冲整体风险偏好回落。',
      ],
    },
    cn: {
      score: -0.8,
      up: ['国产替代', '内需', '农业'],
      down: ['出口链', '消费电子', '航运'],
      points: [
        '出口链与消费电子承压，国产替代、自主可控与内需方向获得资金关注。',
        '若摩擦升级，市场会交易「安全溢价」，半导体设备、信创、军工相对占优。',
      ],
    },
    watch: ['关税清单与生效时间', '国产替代方向成交是否持续放大'],
  },
  {
    id: 'chip-control',
    label: '半导体出口管制',
    re: /(?=.*(?:半导体|芯片|光刻|晶圆|chip|semiconductor|lithograph))(?=.*(?:管制|限制|禁令|制裁|断供|export control|restrict|ban|sanction|cut off))/i,
    us: {
      score: -0.4,
      up: ['美国本土半导体', '军工'],
      down: ['对华收入占比高的芯片股'],
      points: [
        '对华限制收紧会下修相关芯片公司的收入预期，但本土制造与设备可能获政策支持。',
        '板块内部分化加大，需看具体公司的中国收入占比。',
      ],
    },
    cn: {
      score: -0.5,
      up: ['国产替代', '半导体设备', '材料'],
      down: ['消费电子', '依赖进口的芯片设计'],
      points: [
        '管制的直接冲击在短期，中期反而强化国产替代与设备材料的订单逻辑。',
        '依赖进口高端芯片的下游（消费电子、汽车电子）面临成本和供应风险。',
      ],
    },
    watch: ['管制细则与豁免范围', '国产设备订单与验证进度'],
  },

  // ---------- 大宗 / 汇率 / 美债 ----------
  {
    id: 'commodity-rally',
    label: '大宗商品走强',
    re: /(?=.*(?:铜|铝|锂|铁矿石|螺纹钢|焦煤|天然气|大宗商品|commodit|copper|aluminum|lithium|iron ore|natural gas|rebar))(?=.*(?:上涨|走强|新高|反弹|飙升|突破|rise|surge|rally|record|climb|jump))/i,
    us: {
      score: 0.2,
      up: ['资源', '能源', '材料'],
      down: ['下游制造', '消费'],
      points: [
        '资源品价格上涨利好能源与材料，但会推升下游制造成本。',
        '若由供给扰动驱动，价格弹性大但持续性取决于需求端。',
      ],
    },
    cn: {
      score: 0.3,
      up: ['有色', '煤炭', '钢铁'],
      down: ['下游制造', '家电'],
      points: [
        '有色、煤炭、钢铁等资源板块直接受益于商品价格。',
        '中下游制造与家电承受成本压力，利润弹性取决于能否顺利提价。',
      ],
    },
    watch: ['商品库存与下游开工率', '资源股与商品价格的背离'],
  },
  {
    id: 'commodity-slump',
    label: '大宗商品走弱',
    re: /(?=.*(?:铜|铝|锂|铁矿石|螺纹钢|焦煤|天然气|大宗商品|commodit|copper|aluminum|lithium|iron ore|natural gas|rebar))(?=.*(?:下跌|走弱|新低|回落|跳水|fall|drop|slump|plunge|decline|low))/i,
    us: {
      score: -0.1,
      up: ['下游制造', '消费'],
      down: ['资源', '能源', '材料'],
      points: [
        '商品价格回落缓解下游成本压力，但资源与材料板块盈利预期下修。',
        '若由需求走弱驱动，周期股会同时承受价格与需求的双重压力。',
      ],
    },
    cn: {
      score: 0.1,
      up: ['下游制造', '家电', '交运'],
      down: ['有色', '煤炭', '钢铁'],
      points: [
        '中下游制造与家电受益于成本回落，资源板块则面临价格下修。',
        '需区分供给过剩还是需求走弱：前者利好下游，后者会拖累整体周期。',
      ],
    },
    watch: ['商品库存与下游开工率', '需求端是否出现企稳信号'],
  },
  {
    id: 'dollar-strong',
    label: '美元走强',
    re: /(?=.*(?:美元指数|美元汇率|\bdollar index\b))(?=.*(?:走强|上涨|上升|突破|新高|strong|rise|surge|high))|人民币(?:贬值|走弱|下跌)/i,
    us: {
      score: -0.1,
      up: ['美元资产'],
      down: ['跨国企业', '黄金', '新兴市场'],
      points: [
        '美元走强压低跨国企业海外收入折算，黄金与新兴市场承压。',
        '对美股指数影响有限，但会强化「美国例外」与资金回流。',
      ],
    },
    cn: {
      score: -0.4,
      up: ['出口链'],
      down: ['外资重仓', '黄金', '人民币资产'],
      points: [
        '人民币承压时外资流入放缓，核心资产与黄金股承压，出口链相对受益。',
        '若美元升值过快，需关注央行稳汇率工具与北向资金流向。',
      ],
    },
    watch: ['人民币中间价与离岸价差', '北向资金净流向'],
  },
  {
    id: 'dollar-weak',
    label: '美元走弱',
    re: /(?=.*(?:美元指数|美元汇率|\bdollar index\b))(?=.*(?:走弱|下跌|回落|新低|weak|fall|drop|decline|low))|人民币(?:升值|走强|上涨)/i,
    us: {
      score: 0.2,
      up: ['跨国企业', '黄金', '新兴市场'],
      down: [],
      points: [
        '美元走弱利好跨国企业海外收入折算，黄金与新兴市场风险偏好回升。',
        '若由降息预期驱动，成长股与黄金会形成共振。',
      ],
    },
    cn: {
      score: 0.4,
      up: ['人民币资产', '外资重仓', '黄金'],
      down: ['出口链'],
      points: [
        '人民币资产吸引力上升，外资流入改善，核心资产与黄金受益。',
        '出口链面临汇率折算压力，但影响通常小于风险偏好的正面作用。',
      ],
    },
    watch: ['人民币是否升破关键关口', '外资是否连续净买入'],
  },
  {
    id: 'yield-up',
    label: '美债收益率上行',
    re: /(?=.*(?:美债|国债收益率|债券收益率|treasury|bond yield|yields?))(?=.*(?:上行|飙升|突破|新高|rise|surge|jump|high|selloff|sell-off))/i,
    us: {
      score: -0.6,
      up: ['银行', '价值股'],
      down: ['成长股', '地产', '黄金'],
      points: [
        '长端利率上行直接压缩成长股估值，地产与黄金同样承压。',
        '银行与价值风格相对受益，但若利率上行过快，金融条件收紧会拖累整体。',
      ],
    },
    cn: {
      score: -0.4,
      up: ['银行', '高股息'],
      down: ['成长股', '外资重仓'],
      points: [
        '海外无风险利率上行压缩成长股估值空间，外资偏好下降。',
        '银行与高股息相对抗跌，但需警惕全球风险资产共振回落。',
      ],
    },
    watch: ['10 年期美债收益率关键点位', '中美利差与人民币汇率'],
  },
  {
    id: 'bank-stress',
    label: '银行 / 流动性风险',
    re: /银行危机|挤兑|流动性危机|信贷紧缩|bank(?:ing)? (?:crisis|stress)|credit crunch|liquidity crisis|bank run/i,
    us: {
      score: -1.1,
      up: ['黄金', '美债', '防御'],
      down: ['银行', '周期', '小盘股'],
      points: [
        '银行体系压力会触发risk-off，资金涌向美债与黄金，银行与周期股承压。',
        '若演变为信贷紧缩，小盘股与高杠杆行业的基本面会先受影响。',
      ],
    },
    cn: {
      score: -0.6,
      up: ['黄金', '高股息'],
      down: ['银行', '券商', '周期'],
      points: [
        '外部金融风险通过风险偏好与外资流向传导，A股银行、券商与周期承压。',
        '黄金与高股息成为避风港，但需防范指数层面的共振下跌。',
      ],
    },
    watch: ['美联储流动性工具使用情况', '全球银行股信用利差'],
  },
];

const POSITIVE_WORDS =
  /上涨|大涨|飙升|新高|超预期|好于预期|利好|突破|回升|改善|宽松|降息|刺激|beat|surge|soar|record high|rally|jump|upgrade|strong|raise|rebound|boost/gi;
const NEGATIVE_WORDS =
  /下跌|大跌|暴跌|新低|不及预期|低于预期|利空|跳水|承压|萎缩|衰退|收紧|加息|风险|miss|plunge|slump|crash|tumble|downgrade|weak|cut|warn|selloff|sell-off/gi;

const CONFLICTS = [
  ['war-deescalation', 'war-escalation'],
  ['inflation-hot', 'inflation-cool'],
  ['inflation-pass-through', 'inflation-cool'],
  ['oil-tight', 'oil-glut'],
  ['oil-tight', 'oil-price-up'],
  ['oil-glut', 'oil-price-down'],
  ['oil-price-up', 'oil-price-down'],
  ['gold-rally', 'gold-selloff'],
  ['crypto-rally', 'crypto-selloff'],
  ['dollar-strong', 'dollar-weak'],
  ['yield-up', 'yield-down'],
  ['us-tech-beat', 'us-tech-miss'],
  ['us-tech-beat', 'us-tech-rally'],
  ['us-tech-rally', 'us-tech-miss'],
  ['cn-data-strong', 'cn-data-weak'],
  ['commodity-rally', 'commodity-slump'],
  ['cn-policy-tight', 'cn-policy-ease'],
];

// 同一事件同时命中一对相反主题时，用这些词判断哪一侧才是主线
const CONFLICT_PRIORITY = {
  'war-deescalation': /停火|和谈|谈判|缓和|ceasefire|peace talk|truce|de.?escalat/i,
  'inflation-hot': /超预期|高于预期|升温|反弹|顽固|accelerat|\bhot\b|above|sticky|rebound/i,
  'inflation-pass-through': /经济过热|传导|放大|增强|overheat|amplif|pass.?through|stronger/i,
  'oil-tight': /减产|供应中断|禁运|停产|库存下降|霍尔木兹|红海|\bcut\b|disruption|embargo|outage|draw/i,
  'oil-glut': /增产|供应过剩|库存增加|需求疲弱|释放储备|\bincrease\b|glut|oversupply|\bbuild\b|weak demand|release/i,
  'oil-price-up': /收涨|上涨|大涨|飙升|涨幅|\brise\b|\bsurge\b|\bsoar\b|\bjump\b|\bclimb\b/i,
  'oil-price-down': /收跌|下跌|大跌|重挫|跌幅|\bdecline\b|\bfall\b|\bdrop\b|\bslump\b|\bplunge\b|\btumble\b/i,
  'gold-rally': /新高|上涨|大涨|突破|飙升|record|surge|soar|rally|\brise|jump/i,
  'crypto-rally': /上涨|大涨|飙升|新高|突破|反弹|\brally\b|\bsurge\b|\bsoar\b|record high|\bjump\b|\bclimb\b/i,
  'crypto-selloff': /下跌|大跌|暴跌|新低|跳水|回落|\bselloff\b|\bsell-off\b|\bplunge\b|\bcrash\b|\bslump\b|\bdrop\b/i,
  'dollar-strong': /走强|上涨|上升|突破|新高|strong|rise|surge|high|贬值/i,
  'yield-up': /上行|飙升|突破|新高|\brise|surge|jump|high|selloff|sell-off/i,
  'us-tech-beat': /超预期|好于预期|上调|创新高|大涨|\bbeat\b|strong|raise|record|surge/i,
  'us-tech-rally': /反弹|大涨|飙升|走高|\brebound\b|\brally\b|\bsurge\b|\bsoar\b|\bclimb\b|\bjump\b/i,
  'cn-data-strong': /超预期|回升|改善|强劲|扩张|好于预期|\bbeat\b|strong|rebound|expand|improve/i,
  'commodity-rally': /上涨|走强|新高|反弹|飙升|突破|\brise|surge|rally|record|climb|jump/i,
  'cn-policy-tight': /立案|处罚|调查|收紧|退市|风险处置|违约|严监管|IPO收紧/i,
};

function resolveConflicts(matched, text) {
  let result = [...matched];
  for (const [winnerId, loserId] of CONFLICTS) {
    const winner = result.find((t) => t.id === winnerId);
    const loser = result.find((t) => t.id === loserId);
    if (!winner || !loser) continue;

    // 「停火谈判破裂」应按冲突升级处理
    if (winnerId === 'war-deescalation' && /破裂|失败|崩溃|collapse|\bfail/i.test(text)) {
      result = result.filter((t) => t.id !== 'war-deescalation');
      continue;
    }

    const priority = CONFLICT_PRIORITY[winnerId];
    const keepWinner = priority ? priority.test(text) : true;
    result = result.filter((t) => t.id !== (keepWinner ? loserId : winnerId));
  }
  return result;
}

function matchThemes(text) {
  const raw = String(text || '');
  const matched = [];
  for (const theme of THEMES) {
    if (theme.exclude && theme.exclude.test(raw)) continue;
    if (theme.re.test(raw)) matched.push(theme);
  }
  return resolveConflicts(matched, raw);
}

function lexiconScore(text) {
  const pos = String(text).match(POSITIVE_WORDS)?.length || 0;
  const neg = String(text).match(NEGATIVE_WORDS)?.length || 0;
  return Math.max(-1, Math.min(1, (pos - neg) * 0.35));
}

function directionOf(score) {
  if (score >= 1.5) return { label: '明显利多', tone: 'up' };
  if (score >= 0.5) return { label: '偏多', tone: 'up' };
  if (score >= 0.15) return { label: '中性偏多', tone: 'up' };
  if (score <= -1.5) return { label: '明显利空', tone: 'down' };
  if (score <= -0.5) return { label: '偏空', tone: 'down' };
  if (score <= -0.15) return { label: '中性偏空', tone: 'down' };
  return { label: '中性 / 震荡', tone: 'flat' };
}

function uniq(list) {
  return [...new Set(list.filter(Boolean))];
}

const SECTOR_REASONS = {
  up: [
    { re: /资源|能源|石油石化|有色|煤炭|钢铁|油服|材料|大宗商品/, text: '商品价格与通胀逻辑受益，盈利弹性更直接。' },
    { re: /高股息|银行|公用事业|防御/, text: '利率高企或风险偏好下降时，现金流与分红提供防御性。' },
    { re: /军工/, text: '地缘风险或国防开支预期上升带来订单想象空间。' },
    { re: /黄金|黄金股|黄金矿|白银/, text: '避险需求或实际利率下行逻辑受益。' },
    { re: /航空|旅游|消费|交运|化工|家电|下游制造/, text: '成本端改善或风险偏好回升带来修复。' },
    {
      re: /成长股|科技成长|纳斯达克|科技巨头|半导体|AI算力|光模块|服务器|液冷|电力设备|消费电子/,
      text: '风险偏好回升或产业景气驱动，弹性较大。',
    },
    { re: /券商/, text: '流动性与风险偏好改善时通常率先反应。' },
    { re: /地产链|基建/, text: '政策宽松与稳增长预期受益。' },
    { re: /美元资产/, text: '资金回流美元资产时相对受益。' },
    { re: /美元/, text: '利率上行与避险资金回流支撑美元。' },
    { re: /美债|债券/, text: '利率下行预期推动债券价格上涨。' },
    { re: /价值股/, text: '利率上行与风格切换下相对占优。' },
    { re: /中概股|跨国企业/, text: '风险偏好或中国需求预期改善时受益。' },
  ],
  down: [
    {
      re: /成长股|纳斯达克|科技巨头|半导体|AI算力|光模块|服务器|消费电子|高估值成长/,
      text: '估值对利率和风险偏好敏感，分母上行时承压。',
    },
    { re: /美债|债券/, text: '收益率上行直接压低债券价格。' },
    { re: /黄金|黄金股|黄金矿|白银/, text: '实际利率上行或避险需求降温时承压。' },
    { re: /能源|石油石化|油服|煤炭|资源|大宗商品/, text: '商品价格回落或需求走弱时盈利预期下修。' },
    { re: /航空|化工|交运|运输|下游制造|家电|消费/, text: '成本上升或需求走弱挤压利润。' },
    { re: /出口链|消费电子|航运/, text: '关税、汇率或外需变化带来压力。' },
    { re: /银行/, text: '净息差或信用风险压力上升。' },
    { re: /军工/, text: '局势缓和或风险溢价回落时资金流出。' },
    { re: /外资重仓|中概股|人民币资产/, text: '外资风险偏好或汇率变化影响配置。' },
    { re: /美元(?!资产)/, text: '降息预期或风险偏好回升削弱美元。' },
    { re: /跨国企业/, text: '美元走强或海外收入折算承压。' },
    { re: /地产/, text: '利率上行压制估值与销售。' },
    { re: /小盘股/, text: '流动性收紧与风险偏好下降时弹性更大。' },
    { re: /新兴市场/, text: '美元走强或资金回流美国时承压。' },
  ],
};

/** 为每个受益/承压板块匹配一句传导逻辑，避免只罗列板块名 */
function sectorNotes(sectors, direction) {
  return (sectors || []).slice(0, 4).map((sector) => ({
    sector,
    reason:
      SECTOR_REASONS[direction].find((r) => r.re.test(sector))?.text ||
      (direction === 'up' ? '事件传导下相对受益。' : '事件传导下相对承压。'),
  }));
}

function aggregate(themes, marketKey) {
  let score = 0;
  const up = [];
  const down = [];
  const points = [];
  for (const theme of themes) {
    const impact = theme[marketKey];
    if (!impact) continue;
    score += impact.score;
    up.push(...impact.up);
    down.push(...impact.down);
    points.push(...impact.points);
  }
  const upList = uniq(up);
  const downList = uniq(down);
  return {
    score: Math.round(score * 100) / 100,
    up: upList,
    down: downList,
    points: uniq(points).slice(0, 4),
    upNotes: sectorNotes(upList, 'up'),
    downNotes: sectorNotes(downList, 'down'),
  };
}

function fmtNum(value, digits = 2) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/** 只保留与当前事件主题相关的关键价格，避免堆砌无关行情 */
function keyPrices(themes, markets = {}) {
  const ids = new Set(themes.map((t) => t.id));
  const wantsOil = [
    'oil-tight',
    'oil-glut',
    'war-escalation',
    'war-deescalation',
    'core-inflation',
    'commodity-rally',
    'commodity-slump',
  ].some((id) => ids.has(id));
  const wantsGold = [
    'gold-rally',
    'gold-selloff',
    'war-escalation',
    'war-deescalation',
    'core-inflation',
    'inflation-hot',
    'inflation-cool',
    'fed-ease',
    'fed-tight',
  ].some((id) => ids.has(id));

  const futures = markets.futures || [];
  const rows = [];
  if (wantsOil) {
    const oil = futures.find((r) => /原油/.test(r.name));
    if (oil) rows.push({ name: oil.name, price: fmtNum(oil.price), unit: oil.unit, pct: oil.pct });
  }
  if (wantsGold) {
    const gold = futures.find((r) => /黄金/.test(r.name));
    if (gold) rows.push({ name: gold.name, price: fmtNum(gold.price), unit: gold.unit, pct: gold.pct });
  }
  return rows;
}

/**
 * @param {object} event 热点事件（含 title/titleZh/source/time/topics）
 * @param {object} markets { us, a, futures }
 * @param {object} stats 采集统计（crossTopics 等）
 */
export function analyzeImpact(event, markets = {}, stats = {}) {
  const titleText = `${event?.title || ''} ${event?.titleZh || ''}`;
  // 标题足够明确时不再用摘要，避免摘要里的次要信息带偏主题
  let themes = matchThemes(titleText);
  if (!themes.length && event?.summary) themes = matchThemes(event.summary);
  const lexicon = lexiconScore(titleText);

  const us = aggregate(themes, 'us');
  const cn = aggregate(themes, 'cn');

  // 无明确主题时，用情绪词做弱判断
  if (!themes.length && lexicon !== 0) {
    us.score += lexicon * 0.6;
    cn.score += lexicon * 0.5;
  }

  const usDir = directionOf(us.score);
  const cnDir = directionOf(cn.score);

  const keyPriceRows = keyPrices(themes, markets);

  if (!us.points.length) {
    us.points.push('事件对美股的影响偏间接，更多通过风险偏好与相关板块传导，需结合盘面确认。');
  }
  if (!cn.points.length) {
    cn.points.push('事件对A股的影响偏结构性，关注相关板块轮动与成交量变化。');
  }

  const themeLabels = themes.map((t) => t.label);
  const watch = uniq([
    ...themes.flatMap((t) => t.watch || []),
    '后续官方表态与政策落地力度',
    '美股：美债收益率、美元指数与成交量是否同向确认',
    'A股：北向资金、两市成交额与权重板块持续性',
  ]).slice(0, 5);

  const crossTopics = stats.crossTopics || [];
  const confidence =
    crossTopics.length >= 2 && themes.length >= 2
      ? '较高'
      : themes.length >= 1
        ? '中等'
        : '一般';

  const upText = us.up.length ? `美股关注 ${us.up.join('、')}` : '美股暂无明确受益方向';
  const cnUpText = cn.up.length ? `A股关注 ${cn.up.join('、')}` : 'A股暂无明确受益方向';
  const summary =
    `事件核心落在「${themeLabels.join('、') || '市场情绪'}」。` +
    `规则引擎判断：对美股${usDir.label}，对A股${cnDir.label}。` +
    `${upText}；${cnUpText}。`;

  return {
    themes: themes.map((t) => ({ id: t.id, label: t.label })),
    lexicon,
    confidence,
    crossTopics,
    summary,
    us: {
      ...us,
      direction: usDir.label,
      tone: usDir.tone,
    },
    cn: {
      ...cn,
      direction: cnDir.label,
      tone: cnDir.tone,
    },
    watch,
    keyPrices: keyPriceRows,
    basis: '当前只是个人分析，不构成投资建议',
  };
}
