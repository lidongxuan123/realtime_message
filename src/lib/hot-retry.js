/**
 * 热点速递失败重试的公共工具：
 * - 重试次数 / 间隔配置（HOT_RETRY_ATTEMPTS、HOT_RETRY_DELAY_SECONDS、HOT_AGENT_ATTEMPTS）
 * - 从失败事件标题里提取 agent 专题关键字
 */

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function intEnv(name, fallback, { min = 1, max = 10 } = {}) {
  const value = Number(process.env[name] || fallback);
  if (!Number.isFinite(value) || value < min) return fallback;
  return Math.min(Math.floor(value), max);
}

// 主线换热点重试：总尝试次数（含首次）与每次重试前的等待时间
export const RETRY_ATTEMPTS = intEnv('HOT_RETRY_ATTEMPTS', 3);
export const RETRY_DELAY_MS = (() => {
  const value = Number(process.env.HOT_RETRY_DELAY_SECONDS || 30);
  return Number.isFinite(value) && value >= 0 ? value * 1000 : 30000;
})();

// 主线用尽后改用 agent 专题再尝试的次数（0 = 关闭兜底）
export const AGENT_ATTEMPTS = intEnv('HOT_AGENT_ATTEMPTS', 3, { min: 0 });

// 从事件标题里提取可用于 agent 专题的关键字（主体 + 事件类型词）
export function extractTopic(title) {
  let text = String(title || '').trim();
  if (!text) return '';
  text = text
    .replace(/^\d{1,2}[-/月]\d{1,2}日?(\s+\d{1,2}:?\d{0,2})?\s*[｜|]\s*/, '')
    .replace(/^【[^】]{0,12}】/, '')
    .trim();

  const clause = text.split(/[，,。；;：:|｜]/)[0].trim();
  const subject =
    clause
      .split(/于|斥资|耗资|拟|将|宣布|发布|回购|增持|减持|中标|签约|完成|获得|获批|收购|募资|发行|同比|环比/)
      .map((part) => part.trim())
      .filter(Boolean)[0] || clause;
  const cleaned = subject.replace(/[（(].*?[)）]/g, '').trim();

  if (cleaned.length >= 2 && cleaned.length <= 24) return cleaned;
  if (clause.length >= 2) return clause.slice(0, 24);
  return '';
}

export function topicCandidates(titles) {
  const topics = [];
  for (const title of titles) {
    const topic = extractTopic(title);
    if (topic) topics.push(topic);
  }
  return [...new Set(topics)];
}
