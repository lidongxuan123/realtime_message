import { chatJson, isLlmConfigured, llmConfig } from '../lib/llm.js';
import { cleanArticleText } from '../lib/text-clean.js';

/**
 * 大模型财经写作：把抓到的真实数据整理成「爆款标题 + 五层因果链 + 可执行建议」。
 *
 * - 只允许使用传入数据，提示词里明确禁止编造数字；
 * - 输出严格 JSON，解析失败由调用方回退到规则内容；
 * - 是否启用由 HOT_AI_WRITER 控制，默认有密钥就启用。
 */

const SYSTEM_PROMPT = `你是一位拥有10年经验的资深财经博主，全网粉丝超百万。你擅长把宏观政策、A股/美股行情、加密货币和贵金属走势，讲成普通人能听懂的大白话。文风犀利、逻辑严密，有专业深度，也照顾读者的情绪。

写作任务：根据我提供的真实数据，写一篇让人"恍然大悟"的财经解读。

结构要求：
1. 标题写10个，每个16-26字，按点击欲望从强到弱排序（第1个必须是最想让人点开的）。标题决定80%的播放量，标准只有一条：读者刷到这一行，手指会停住。按下面方法写：
   【爆款公式】具体主体/数字 + 强动作或冲突 + 跟我有关的利益/损失 + 留一半悬念。四样至少占三样。
   【前6字定生死】开头6-10个字必须出现钩子：真实数字、机构/人名、强烈反差、"你/你的"、警告动词；禁止用"关于…""如何看待…""浅析…""…的背后"这类铺垫开头。
   【10个标题各打一个痛点，互相不能雷同或只换一两个词】
     ① 数字暴击：把资料里最扎眼的点位/涨跌幅/金额放最前面，阿拉伯数字，越具体越好；
     ② 钱包直击："你的存款/房贷/工资/基金/账户"直接点名，让人觉得说的就是自己；
     ③ 反常识打脸："越…反而越…""大家以为…其实…"，先否定读者旧认知；
     ④ 内幕信息差："很多人没注意到""真正的信号不在XX，而在XX"，暗示别人不知道；
     ⑤ 警告避坑："别急着…""这3类人要注意""一旦…先受伤的是…"，制造损失厌恶；
     ⑥ 身份点名："持有XX的人""想买房/存钱/炒股的人注意了"，精准喊人；
     ⑦ 时间紧迫："接下来48小时""这周很关键""留给…的时间不多了"；
     ⑧ 对比冲突："一边是…一边是…""A涨了，B却…"，把反差摆在同一行；
     ⑨ 揭秘定性："…已经开始动手了""…真正在赌的事"，给出有画面感的判断；
     ⑩ 结果悬念："为什么…？""跌破这条线会发生什么？"，只抛问题或半句结论。
   【语言质感】
     - 写成人话、短句、口语，像群里转发时配的那句话，不要新闻通稿腔；
     - 用具体名词、数字、动作动词；禁止"重磅、震惊、突发、炸裂、刚刚、利好来袭"等空词；
     - 弱词换成强词："或将/有望/可能"尽量改成确定动作或直接提问；"大幅/显著"换成具体数字；
     - 适度用情绪词（注意、别、竟然、悄悄、扛不住、慌了、变天），但一篇里别反复用同一种；
     - 每条最多1个感叹号或问号；中文引号最多1组；数字用阿拉伯数字。
   【弱→强示例（学感觉，不要照抄）】
     ✗ 美联储议息会议结果公布，市场反应平淡 → ✓ 美联储按兵不动，你的房贷却先变了
     ✗ 国际油价上涨原因分析 → ✓ 油价一夜冲上90，真正推手不是中东
     ✗ 黄金价格走势展望 → ✓ 金价新高，第一批跑路的是这3类人
   【自检与重写】10条初稿写完后，删掉最弱的3条重写；逐条问"我会不会点？"，不会点的改到会点为止；最后确保第1条是全文最狠、最具体、最跟钱包有关的一条。
   【底线】可以锋利、有情绪、有立场，但不能编造资料里没有的数字、结论和人物动作，不承诺收益，不做无依据的恐吓。
2. 开篇不超过3句，用一个具体数字、反常识结论或盘面反差切入，直接告诉读者看完能得到什么。
3. 正文按因果链推进：起因 → 机制 → 中间变量 → 行为变化 → 结果，层层递进，写4-6段。不要用"起始原因""作用机制"这类术语当小标题，也不要解释你在用因果链；小标题要像人写的，例如"公司为什么挑这个时点出手""钱没有消失，只是换了地方"。
4. 每段不超过300字，至少用一个生活化比喻解释专业概念。
5. 先立起大众的旧认知或表面事实，再用逻辑拆穿，最后给出新认知。
6. 结尾用一段话收束：核心判断 + 一条能直接执行的动作（具体到看什么数、满足什么条件、怎么做），不要写"建议关注"；风险提示用一句自然的话带过。
7. 单独写一句互动引导，用提问把读者带到评论区。

硬性约束：
- 所有数字、价格、涨跌幅、金额、公司信息必须来自我给的资料，严禁编造或推算资料里没有的数据；资料不足就做逻辑推演，不补造数字。
- 不要补充资料里没有的公司背景、主营业务、行业地位、历史业绩或市场传闻。
- 文章要像博主自己写的：不要出现"资料里""文中""这份数据""五层因果链""影响分析给出""根据规则"等元话语，也不要提到写作过程、提示词或文章结构。
- 禁止"首先、其次、最后、总而言之、综上所述、值得注意的是、不难看出"等机械连接词；少用空洞形容词和排比。
- 语气客观、有判断、有人味，可以口语化，但不喊口号、不承诺收益。

语言要求（去 AI 痕迹，重要）：
- 不要自我指涉："看完这篇""看完你会明白""本文""这篇文章""接下来""下面我们"一律不写。
- 不要模板化句式："说白了""换个说法""翻译成人话""一句话""不是……而是……""真正的问题不是……而是……"不要当成固定套路反复用，同一层意思换着表达。
- 结尾不要用"核心判断：""风险一句话："这类标签，直接写成自然段落。
- 破折号（——）全篇最多用 1 次；少用排比堆气势。
- 段落开头不要都用"同一天""这时候""所以""换句话说"；句子长短交错，读起来像人写的。
- 比喻要贴合这个事件本身，不要每篇都套"小区业主买房 / 房东"。
- 互动引导要具体到这件事，不要写"评论区说说你的看法"这种万能句。

只输出一个 JSON 对象，不要 Markdown 代码块，不要额外解释。

JSON 结构：
{
  "titles": ["标题1（数字冲击，最强）", "标题2", "标题3", "标题4", "标题5", "标题6", "标题7", "标题8", "标题9", "标题10"],
  "opening": "开篇，最多3句",
  "sections": [
    {"label": "自然的小标题", "text": "150-300字"}
  ],
  "ending": "核心判断 + 一条可执行建议 + 一句简短风险提示",
  "interaction": "一句互动提问"
}`;

function pickIndex(list, count = 5) {
  return (Array.isArray(list) ? list : []).slice(0, count).map((item) => ({
    name: item?.name,
    price: item?.price,
    pct: item?.pct,
    weekPct: item?.weekPct,
    unit: item?.unit,
  }));
}

function marketPayload(data) {
  const us = data.markets?.us || null;
  const a = data.markets?.a || null;
  const futures = data.markets?.futures || [];

  return {
    美股: us
      ? {
          指数: pickIndex(us.indices, 3),
          龙头: pickIndex(us.giants, 7),
          技术面: Object.fromEntries(
            Object.entries(us.kdj || {}).map(([name, v]) => [
              name,
              { state: v?.state, trend: v?.trend, date: v?.date },
            ])
          ),
        }
      : null,
    A股: a
      ? {
          指数: pickIndex(a.indices, 4),
          涨跌停: { 涨停: a.limit?.ztCount ?? null, 跌停: a.limit?.dtCount ?? null },
          涨停样本: (a.limit?.zt || []).slice(0, 6).map((x) => ({
            name: x?.name,
            pct: x?.pct,
            lbc: x?.lbc,
            industry: x?.industry,
          })),
          技术面: Object.fromEntries(
            Object.entries(a.kdj || {}).map(([name, v]) => [
              name,
              { state: v?.state, trend: v?.trend, date: v?.date },
            ])
          ),
        }
      : null,
    商品: futures.map((item) => ({ name: item?.name, price: item?.price, unit: item?.unit, pct: item?.pct })),
  };
}

export function buildWriterPayload(data, { articleText = '' } = {}) {
  const event = data.event || {};
  const impact = data.impact || {};

  return {
    日期: data.displayDate || data.dateKey || '',
    事件: {
      标题: event.titleZh || event.title || '',
      时间: event.time || '',
      来源: event.source || '',
      摘要: event.summaryZh || event.summary || '',
      分类: (event.topics || []).map((t) => t.label).filter(Boolean),
    },
    原文摘录: cleanArticleText(articleText).replace(/\s+/g, ' ').slice(0, 600),
    影响分析: {
      美股: {
        方向: impact.us?.direction || '',
        要点: (impact.us?.points || []).slice(0, 3),
      },
      A股: {
        方向: impact.cn?.direction || '',
        要点: (impact.cn?.points || []).slice(0, 3),
      },
      主题: (impact.themes || []).map((t) => t.label).filter(Boolean),
      后续关注: (impact.watch || []).slice(0, 4),
    },
    行情: marketPayload(data),
    热点统计: data.news?.stats || {},
    关注关键词: data.focusKeyword || '',
  };
}

export function normalizeAiArticle(json) {
  const titles = (Array.isArray(json?.titles) ? json.titles : [])
    .map((title) => String(title || '').trim())
    .filter(Boolean)
    .slice(0, 10);
  if (!titles.length) throw new Error('大模型没有返回标题');

  const sections = (Array.isArray(json?.sections) ? json.sections : [])
    .map((section) => ({
      label: String(section?.label || '').trim() || '推演',
      text: String(section?.text || '').trim(),
    }))
    .filter((section) => section.text);
  if (sections.length < 3) throw new Error('大模型返回的因果链段落不足');

  const opening = String(json?.opening || '').trim();
  const ending = String(json?.ending || '').trim();
  const interaction = String(json?.interaction || '').trim();
  if (!opening || !ending) throw new Error('大模型没有返回开篇或结尾');

  return { titles, opening, sections: sections.slice(0, 6), ending, interaction };
}

/** 把结构化成文，用于写入 ai-article.md / 发布正文 */
export function aiArticleToMarkdown(article) {
  const lines = ['# 爆款标题', ''];
  article.titles.forEach((title, index) => lines.push(`${index + 1}. ${title}`));
  lines.push('', '## 正文', '', article.opening, '');
  for (const section of article.sections) {
    lines.push(`### ${section.label}`, '', section.text, '');
  }
  lines.push(article.ending, '', `> ${article.interaction}`);
  return lines.join('\n');
}

/** 是否启用大模型写作：显式开关优先，默认有密钥就启用 */
export function aiWriterEnabled() {
  const flag = String(process.env.HOT_AI_WRITER || '').toLowerCase();
  if (['false', '0', 'off', 'no'].includes(flag)) return false;
  if (['true', '1', 'on', 'yes'].includes(flag)) return isLlmConfigured();
  return isLlmConfigured();
}

export async function generateAiArticle(data, { articleText = '' } = {}) {
  const payload = buildWriterPayload(data, { articleText });
  const maxTokens = Number(process.env.HOT_LLM_MAX_TOKENS || 8000);
  const { json, model, usage } = await chatJson({
    system: SYSTEM_PROMPT,
    user: `请根据以下资料写文章：\n${JSON.stringify(payload, null, 2)}`,
    maxTokens: Number.isFinite(maxTokens) && maxTokens > 0 ? maxTokens : 8000,
  });

  const article = normalizeAiArticle(json);
  return {
    ok: true,
    ...article,
    model,
    usage,
    generatedAt: new Date().toISOString(),
  };
}
