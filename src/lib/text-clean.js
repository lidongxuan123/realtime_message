/**
 * 正文清洗：识别网页页脚、版权声明、导流话术等「不是新闻内容」的行。
 * 抓取原文和后续背景生成共用这一份规则，避免把网站模板当成事件背景。
 */

const CHROME_PATTERNS = [
  /copyright/i,
  /©/,
  /all rights reserved/i,
  /sina corporation/i,
  /sinafinance/i,
  /滚动播报/,
  /粉丝福利/,
  /扫描?二维码/,
  /扫码.{0,4}(关注|下载)/,
  /^免责声明/,
  /^风险提示[:：]?$/,
  /版权(?:所有|归)/,
  /责任编辑/,
  /^来源[:：]/,
  /^原标题[:：]/,
  /^更多(?:精彩|内容|资讯|财经)/,
  /下载.{0,8}(?:APP|客户端)/i,
  /(?:关注|添加).{0,6}(?:公众号|微信号)/,
  // 页面侧栏的热榜条目：「01 / xxx」「1 | xxx」
  /^\d{1,2}\s*[\/|]\s+/,
  // 模板占位符和站点署名
  /@@/,
  /_新浪|新浪财经_|新浪网/,
  /\bsina\b/i,
  /^用户\d+/,
  /网站律师|产品答疑|联系我们|广告服务|招聘信息|意见反馈/,
];

export function isBoilerplateLine(line) {
  const text = String(line || '').trim();
  if (!text) return true;
  return CHROME_PATTERNS.some((pattern) => pattern.test(text));
}

export function cleanArticleLines(text) {
  return String(text || '')
    .split(/\n+/)
    .map((line) => line.trim())
    .filter((line) => line && !isBoilerplateLine(line));
}

export function cleanArticleText(text) {
  return cleanArticleLines(text).join('\n');
}
