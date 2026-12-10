import { fetchJson, fetchText } from '../lib/http.js';

const OVERSEAS_KEYWORDS = [
  '美联储', '美国', '特朗普', '普京', '俄罗斯', '乌克兰', '泽连斯基', '伊朗', '中东',
  '以色列', '北约', '欧洲央行', '欧盟', '欧元区', '日本', '韩国', '关税', '通胀',
  'CPI', 'PPI', 'GDP', '降息', '加息', '非农', '欧佩克', '天然气', '原油', '美元指数',
  '美债', '美股', '纳斯达克', '标普',
];

const DOMESTIC_KEYWORDS = [
  '央行', '国务院', '证监会', '财政部', '发改委', '工信部', '商务部', '统计局',
  '政策', 'A股', '人民币', '楼市', '消费', '降准', 'LPR', '专项债', '稳增长',
  '就业', '社融', 'M2', '财政', '税收', 'PMI', '经济', '国债', '收益率',
  '国标', '制造业', '出口', '进口', '贸易', '补贴', '市场监管', '金融监管',
];

const EM_COLUMNS = ['101', '102', '107'];

const NEGATIVE_KEYWORDS = [
  '疫苗', '接种', '气象', '气候', '演唱会', '电影', '体育', '球队', '明星', '招聘',
  '高考', '大学', '医院', '彩票', '旅游攻略', '连板', '涨停', '跌停', '目标价',
  '回购', '减持', '增持', '股东', '消协',
];

function classify(title) {
  if (NEGATIVE_KEYWORDS.some((k) => title.includes(k))) return null;
  if (OVERSEAS_KEYWORDS.some((k) => title.includes(k))) return 'overseas';
  if (DOMESTIC_KEYWORDS.some((k) => title.includes(k))) return 'domestic';
  return null;
}

function stripHtml(text) {
  return String(text || '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 从快讯正文中提取短标题：优先「【标题】正文」里的标题 */
function headline(raw) {
  const text = stripHtml(raw);
  const bracket = text.match(/^【([^】]{4,80})】/);
  if (bracket) return bracket[1];
  const sentence = text.split(/[。！？!?]/)[0];
  return (sentence || text).slice(0, 70);
}

function shortTime(value) {
  // "2026-12-10 20:48:18" -> "12-10 20:48"
  return String(value || '').slice(5, 16);
}

function collectInto(target, item) {
  const title = headline(item.title);
  if (!title || (item.seen && item.seen.has(title))) return;
  const region = classify(title);
  if (!region) return;
  if (item.seen) item.seen.add(title);
  target[region].push({ title, source: item.source, time: shortTime(item.time), url: item.url || '' });
}

function merge(primary, secondary, limit = 6) {
  const out = primary.sort((a, b) => String(b.time).localeCompare(String(a.time)));
  const seen = new Set(out.map((x) => x.title));
  for (const item of secondary.sort((a, b) => String(b.time).localeCompare(String(a.time)))) {
    if (out.length >= limit) break;
    if (seen.has(item.title)) continue;
    out.push(item);
    seen.add(item.title);
  }
  return out.slice(0, limit);
}

export async function collectMacro() {
  const seen = new Set();
  const em = { overseas: [], domestic: [] };
  const sina = { overseas: [], domestic: [] };

  // 1) 东方财富 7×24 快讯：简洁、金融属性强，优先使用（101 重要 / 102 全部 / 107 外汇）
  const emResults = await Promise.allSettled(
    EM_COLUMNS.map((col) =>
      fetchText(`https://newsapi.eastmoney.com/kuaixun/v1/getlist_${col}_ajaxResult_50_1_.html`)
    )
  );
  for (const result of emResults) {
    if (result.status !== 'fulfilled') continue;
    try {
      const json = JSON.parse(
        result.value.replace(/^\s*var\s+ajaxResult\s*=\s*/, '').replace(/;?\s*$/, '')
      );
      for (const item of json.LivesList || []) {
        collectInto(em, {
          title: item.title,
          source: '东方财富',
          time: item.showtime,
          url: item.url_w,
          seen,
        });
      }
    } catch {
      /* 单列解析失败忽略 */
    }
  }

  // 2) 新浪财经 7×24：仅在东方财富数量不足时补充
  try {
    const j = await fetchJson(
      'https://zhibo.sina.com.cn/api/zhibo/feed?page=1&page_size=30&zhibo_id=152&tag_id=0&dire=f&dpc=1'
    );
    for (const item of j?.result?.data?.feed?.list || []) {
      collectInto(sina, {
        title: item.rich_text,
        source: '新浪财经',
        time: item.create_time,
        url: item.docurl,
        seen,
      });
    }
  } catch {
    /* 忽略 */
  }

  return {
    overseas: merge(em.overseas, sina.overseas),
    domestic: merge(em.domestic, sina.domestic),
  };
}
