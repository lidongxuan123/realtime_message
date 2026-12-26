import { chatJson, isLlmConfigured, llmConfig } from '../lib/llm.js';
import { REPORT_JSON_REQUIREMENT } from './presets.js';

/**
 * 定时行情分析写作：按报告01.md 的角色/内容/格式提示词，生成结构化文章。
 * 输出：3个爆款标题 + 开篇 + 若干小标题段落 + 个人分析 + 明日预判 + 互动问题。
 */

export function reportWriterEnabled() {
  const flag = String(process.env.REPORT_AI_WRITER ?? process.env.HOT_AI_WRITER ?? '').toLowerCase();
  if (['false', '0', 'off', 'no'].includes(flag)) return false;
  return isLlmConfigured();
}

function cleanText(value) {
  return String(value ?? '').trim();
}

export function normalizeReportArticle(json) {
  const titles = (Array.isArray(json?.titles) ? json.titles : [])
    .map(cleanText)
    .filter(Boolean)
    .slice(0, 3);
  if (titles.length < 3) throw new Error(`大模型没有返回3个标题（当前 ${titles.length} 个）`);

  const opening = cleanText(json?.opening);
  if (!opening) throw new Error('大模型没有返回开篇');

  const sections = (Array.isArray(json?.sections) ? json.sections : [])
    .map((section) => ({
      label: cleanText(section?.label) || '盘面分析',
      text: cleanText(section?.text),
    }))
    .filter((section) => section.text)
    .slice(0, 8);
  if (sections.length < 2) throw new Error('大模型返回的正文段落不足');

  const personalAnalysis = cleanText(json?.personalAnalysis);
  if (!personalAnalysis) throw new Error('大模型没有返回个人分析');
  const tomorrowPrediction = cleanText(json?.tomorrowPrediction);
  if (!tomorrowPrediction) throw new Error('大模型没有返回明日预测');
  const interaction = cleanText(json?.interaction);
  if (!interaction) throw new Error('大模型没有返回互动问题');

  return { titles, opening, sections, personalAnalysis, tomorrowPrediction, interaction };
}

export function reportToMarkdown(task, data) {
  const article = data.article;
  const lines = [`# ${task.label}（${data.dateKey}）`, '', '## 爆款标题（3选1）', ''];
  article.titles.forEach((title, index) => lines.push(`${index + 1}. ${title}`));
  lines.push('', '## 正文', '', article.opening, '');
  for (const section of article.sections) {
    lines.push(`### ${section.label}`, '', section.text, '');
  }
  lines.push('### 个人分析', '', article.personalAnalysis, '');
  lines.push('### 明日预判', '', article.tomorrowPrediction, '');
  lines.push('---', '', `> ${article.interaction}`);
  return lines.join('\n');
}

export async function generateReportArticle(task, dataPayload) {
  const cfg = llmConfig();
  const maxTokens = Number(process.env.REPORT_LLM_MAX_TOKENS || 12000);
  const system = `${task.prompt}\n${REPORT_JSON_REQUIREMENT}`;
  const user =
    `当前北京时间：${dataPayload.日期} ${dataPayload.当前时间}（${dataPayload.报告类型}）。\n` +
    `请严格根据以下采集到的真实数据撰写文章，不要编造数据里没有的数字或事件：\n` +
    `${JSON.stringify(dataPayload, null, 2)}`;

  const { json, model, usage } = await chatJson({
    system,
    user,
    maxTokens: Number.isFinite(maxTokens) && maxTokens > 0 ? maxTokens : 8000,
  });

  const article = normalizeReportArticle(json);
  return {
    ok: true,
    ...article,
    model: model || cfg.model,
    usage,
    generatedAt: new Date().toISOString(),
  };
}
