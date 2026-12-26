import { collectHotNews } from '../collectors/hotnews.js';
import { collectUS } from '../collectors/us.js';
import { collectAShare } from '../collectors/ashare.js';
import { collectFutures } from '../collectors/futures.js';
import { collectMacro } from '../collectors/macro.js';
import { displayDate, nowBJ } from '../lib/time.js';

/**
 * 定时行情分析的数据采集与整理。
 * 只把真实采集到的行情、快讯交给大模型，缺失项明确标 null，避免模型编造。
 */

const US_NEWS_RE =
  /美股|纳斯达克|纳指|标普|道指|道琼斯|华尔街|美联储|联储|鲍威尔|FOMC|CPI|PPI|PCE|非农|就业|通胀|美债|收益率|美元指数|英伟达|黄仁勋|苹果|微软|特斯拉|亚马逊|谷歌|Meta|七巨头|科技股|财报|关税|原油|油价|黄金|金价|期货|欧洲央行|日本央行|\bfed\b|fomc|nasdaq|s&p|dow|wall street|nvidia|apple|microsoft|tesla|amazon|google|meta|earnings|treasury|tariff|inflation|oil|gold/i;

const A_NEWS_RE =
  /A股|沪指|上证|深证|深成指|创业板|科创|北向|南向|沪深|两市|涨停|跌停|券商|证监会|央行|国务院|财政部|发改委|统计局|工信部|商务部|降准|降息|LPR|人民币|汇率|板块|主力|龙头|半导体|芯片|新能源|光伏|锂电|白酒|医药|地产|房地产|消费|军工|机器人|算力|人工智能|AI|低空经济|国资委|社保|险资|公募|外资|\d+月\d+日|收盘|开盘|早盘|午盘|午评|收评/i;

function pickIndex(list, count = 5) {
  return (Array.isArray(list) ? list : []).slice(0, count).map((item) => ({
    name: item?.name,
    price: item?.price,
    pct: item?.pct,
    change: item?.change,
    weekPct: item?.weekPct,
    unit: item?.unit,
    amount: item?.amount ?? null,
    amountYi: Number.isFinite(item?.amount) ? Number((item.amount / 1e8).toFixed(2)) : null,
    time: item?.time,
  }));
}

function aShareTotalAmount(a) {
  const sh = (a?.indices || []).find((item) => /上证/.test(item?.name || ''));
  const sz = (a?.indices || []).find((item) => /深证|深成/.test(item?.name || ''));
  if (!Number.isFinite(sh?.amount) || !Number.isFinite(sz?.amount)) return null;
  const total = sh.amount + sz.amount;
  return { 元: total, 亿元: Number((total / 1e8).toFixed(2)) };
}

function kdjSummary(kdj) {
  return Object.fromEntries(
    Object.entries(kdj || {}).map(([name, value]) => [
      name,
      { state: value?.state, trend: value?.trend, date: value?.date },
    ])
  );
}

function trimNews(list, re, limit) {
  return (Array.isArray(list) ? list : [])
    .filter((item) => item?.title)
    .filter((item) => !re || re.test(`${item.title} ${item.summary || ''}`))
    .slice(0, limit)
    .map((item) => ({
      title: item.titleZh || item.title,
      summary: String(item.summary || item.summaryZh || '').slice(0, 180),
      source: item.source || '',
      time: item.time || '',
      topics: (item.topics || []).map((t) => t?.label).filter(Boolean).slice(0, 3),
    }));
}

function marketPayload({ us, a, futures }) {
  const payload = {
    美股: us
      ? {
          指数: pickIndex(us.indices, 3),
          七大巨头: pickIndex(us.giants, 7),
          资金流代理: {
            QQQ: us.flows?.ndx || null,
            SPY: us.flows?.spx || null,
          },
          技术面KDJ: kdjSummary(us.kdj),
        }
      : null,
    A股: a
      ? {
          指数: pickIndex(a.indices, 4),
          两市总成交额: aShareTotalAmount(a),
          涨跌停: a.limit
            ? {
                date: a.limit.date,
                涨停数: a.limit.ztCount ?? null,
                跌停数: a.limit.dtCount ?? null,
                涨停样本: (a.limit.zt || []).slice(0, 8).map((x) => ({
                  name: x?.name,
                  pct: x?.pct,
                  lbc: x?.lbc,
                  industry: x?.industry,
                })),
                跌停样本: (a.limit.dt || []).slice(0, 5).map((x) => ({
                  name: x?.name,
                  pct: x?.pct,
                  industry: x?.industry,
                })),
              }
            : null,
          资金流: a.flow || null,
          板块: a.sectors || null,
          技术面KDJ: kdjSummary(a.kdj),
        }
      : null,
    大宗商品: (futures || []).map((item) => ({
      name: item?.name,
      price: item?.price,
      unit: item?.unit,
      pct: item?.pct,
    })),
  };
  return payload;
}

export async function collectReportData(task) {
  const t = nowBJ();
  const isUS = task.market === 'us';

  const [newsResult, usResult, aResult, futuresResult, macroResult] = await Promise.all([
    collectHotNews().catch((err) => ({ error: err.message, ranked: [], domestic: [], overseas: [] })),
    collectUS().catch((err) => ({ error: err.message })),
    collectAShare().catch((err) => ({ error: err.message })),
    collectFutures().catch((err) => ({ error: err.message, rows: [] })),
    collectMacro().catch((err) => ({ error: err.message, overseas: [], domestic: [] })),
  ]);

  const errors = [];
  if (newsResult.error) errors.push(`新闻：${newsResult.error}`);
  if (usResult?.error) errors.push(`美股行情：${usResult.error}`);
  if (aResult?.error) errors.push(`A股行情：${aResult.error}`);
  if (futuresResult?.error) errors.push(`大宗商品：${futuresResult.error}`);
  if (macroResult?.error) errors.push(`宏观快讯：${macroResult.error}`);

  const relevantNews = trimNews(
    newsResult.ranked || [],
    isUS ? US_NEWS_RE : A_NEWS_RE,
    14
  );
  const generalNews = trimNews(newsResult.ranked || [], null, 8);
  const flash = macroResult
    ? isUS
      ? (macroResult.overseas || []).slice(0, 10)
      : (macroResult.domestic || []).slice(0, 10)
    : [];

  const payload = {
    日期: t.dateKey,
    日期中文: displayDate(t.dateKey),
    当前时间: `${t.hour}:${t.minute}`,
    报告类型: task.label,
    目标文章标题格式: task.articleTitle.replace('[日期]', displayDate(t.dateKey)),
    行情: marketPayload({
      us: usResult?.error ? null : usResult,
      a: aResult?.error ? null : aResult,
      futures: Array.isArray(futuresResult) ? futuresResult : [],
    }),
    相关新闻: relevantNews.length ? relevantNews : generalNews,
    宏观快讯: flash,
    数据缺失提示: errors.length ? errors : '无',
  };

  return {
    time: t,
    payload,
    errors,
    raw: { news: newsResult, us: usResult, a: aResult, futures: futuresResult, macro: macroResult },
  };
}
