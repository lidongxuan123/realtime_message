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
1. 标题写3个，每个15-25字：一个突出核心数字，一个制造反差或痛点，一个留信息差。可以锋利，但不能失真。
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
  "titles": ["标题1", "标题2", "标题3"],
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
    .slice(0, 3);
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
