import { sinaHq } from './sina.js';
import { nowBJ } from './time.js';

/**
 * 交易日判断：用行情接口的最新报价日期判断今天是否休市（周末/法定节假日）。
 * - A股：新浪上证指数实时行情 f[30] 为日期，休市时仍停留在上一个交易日。
 * - 美股：新浪道指行情 f[3] 为最近一次报价的北京时间。
 *   收盘复盘在早上 5 点执行：日期等于今天说明隔夜有正常交易；
 *   开盘分析在 22:40 执行：日期等于今天且报价在最近几小时内说明盘中有更新。
 * 网络异常时默认按交易日处理，避免误把正常分析替换成热点速递。
 */

function isWeekend(dateKey) {
  const day = new Date(`${dateKey}T12:00:00+08:00`).getUTCDay();
  return day === 0 || day === 6;
}

function parseBeijingTime(value) {
  const text = String(value || '').trim();
  const m = text.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})/);
  if (!m) return null;
  const ms = Date.parse(`${m[1]}T${m[2]}+08:00`);
  return Number.isFinite(ms) ? { date: m[1], ms } : null;
}

export async function getMarketSessionStatus(task, { now = Date.now() } = {}) {
  const t = nowBJ(now);
  // A股周末固定休市；美股周末凌晨仍有周五收盘/盘中数据，交给报价时间判断
  if (task.market === 'a' && isWeekend(t.dateKey)) {
    return { trading: false, reason: '周末休市' };
  }

  try {
    if (task.market === 'a') {
      const hq = await sinaHq(['sh000001']);
      const fields = hq['sh000001'] || [];
      const date = String(fields[30] || '').trim();
      if (!date) return { trading: true, reason: '未获取到A股行情日期，按交易日处理' };
      if (date === t.dateKey) return { trading: true, reason: `A股交易日 ${date}` };
      return { trading: false, reason: `A股休市（最新行情日期 ${date}）` };
    }

    if (task.market === 'us') {
      const hq = await sinaHq(['gb_dji', 'gb_inx']);
      const fields = hq['gb_dji']?.length ? hq['gb_dji'] : hq['gb_inx'] || [];
      const quoteTime = parseBeijingTime(fields[3]);
      if (!quoteTime) return { trading: true, reason: '未获取到美股报价时间，按交易日处理' };

      if (task.id === 'us-close') {
        if (quoteTime.date === t.dateKey) {
          return { trading: true, reason: `美股隔夜有交易（报价 ${fields[3]}）` };
        }
        return { trading: false, reason: `美股休市（最近报价 ${fields[3]}）` };
      }

      const ageMs = now - quoteTime.ms;
      const maxAgeMs = 3 * 3600 * 1000;
      if (quoteTime.date === t.dateKey && ageMs >= 0 && ageMs <= maxAgeMs) {
        return { trading: true, reason: `美股盘中报价 ${fields[3]}` };
      }
      return { trading: false, reason: `美股休市（最近报价 ${fields[3]}）` };
    }
  } catch (err) {
    return { trading: true, reason: `行情日期获取失败，按交易日处理：${err?.message || err}` };
  }

  return { trading: true, reason: '未知市场类型，按交易日处理' };
}
