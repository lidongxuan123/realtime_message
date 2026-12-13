import Anthropic from '@anthropic-ai/sdk';

/**
 * 大模型客户端（Anthropic Messages 协议）。
 *
 * 默认读取 Claude Code 同款环境变量，也可以单独配置：
 *   HOT_LLM_BASE_URL  / ANTHROPIC_BASE_URL
 *   HOT_LLM_API_KEY   / ANTHROPIC_AUTH_TOKEN / ANTHROPIC_API_KEY
 *   HOT_LLM_MODEL     / ANTHROPIC_MODEL
 *   HOT_LLM_AUTH      bearer（默认，兼容 DeepSeek 等代理）| x-api-key
 *   HOT_LLM_TIMEOUT   毫秒，默认 120000
 */

const DEFAULT_MODEL = 'deepseek-flash';

function envValue(...names) {
  for (const name of names) {
    const value = String(process.env[name] || '').trim();
    if (value) return value;
  }
  return '';
}

export function llmConfig() {
  const baseURL = envValue('HOT_LLM_BASE_URL', 'ANTHROPIC_BASE_URL');
  const apiKey = envValue('HOT_LLM_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_API_KEY');
  const model = envValue('HOT_LLM_MODEL', 'ANTHROPIC_MODEL') || DEFAULT_MODEL;
  const authMode = envValue('HOT_LLM_AUTH').toLowerCase();
  const timeout = Number(process.env.HOT_LLM_TIMEOUT || 120000);
  // Anthropic 官方密钥用 x-api-key，代理（DeepSeek 等）用 Bearer
  const bearer = authMode ? authMode !== 'x-api-key' : !apiKey.startsWith('sk-ant-');
  return {
    baseURL,
    apiKey,
    model,
    bearer,
    timeout: Number.isFinite(timeout) && timeout > 0 ? timeout : 120000,
    configured: Boolean(apiKey),
  };
}

export function isLlmConfigured() {
  return llmConfig().configured;
}

let client = null;

function getClient() {
  const cfg = llmConfig();
  if (!cfg.configured) throw new Error('没有配置大模型密钥（HOT_LLM_API_KEY / ANTHROPIC_AUTH_TOKEN）');
  if (!client) {
    const options = {
      timeout: cfg.timeout,
      maxRetries: 1,
    };
    if (cfg.baseURL) options.baseURL = cfg.baseURL;
    if (cfg.bearer) options.authToken = cfg.apiKey;
    else options.apiKey = cfg.apiKey;
    client = new Anthropic(options);
  }
  return client;
}

/** 从模型输出里抠出 JSON：兼容 ```json 代码块和前后多余文字 */
export function extractJson(text) {
  const raw = String(text || '').trim();
  if (!raw) throw new Error('大模型返回为空');

  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [];
  if (fenced?.[1]) candidates.push(fenced[1].trim());
  candidates.push(raw);

  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) candidates.push(raw.slice(start, end + 1));

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      /* 试下一个 */
    }
  }
  throw new Error(`大模型返回不是合法 JSON：${raw.slice(0, 120)}`);
}

/**
 * 一次 JSON 生成调用。
 * 返回 { json, model, usage, text }。
 */
export async function chatJson({ system, user, maxTokens = 4096 }) {
  const cfg = llmConfig();
  const anthropic = getClient();

  const response = await anthropic.messages.create({
    model: cfg.model,
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: user }],
  });

  if (response.stop_reason === 'refusal') {
    throw new Error('大模型拒绝生成该内容');
  }
  if (response.stop_reason === 'max_tokens') {
    const used = response.usage?.output_tokens;
    throw new Error(
      `大模型输出被截断（max_tokens 太小${used ? `，已输出 ${used} tokens` : ''}）`
    );
  }

  const text = (response.content || [])
    .filter((block) => block.type === 'text')
    .map((block) => block.text)
    .join('\n')
    .trim();

  return {
    json: extractJson(text),
    text,
    model: response.model || cfg.model,
    usage: response.usage || null,
  };
}
