/** 北京时间与交易日工具 */
export function nowBJ(ms = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(ms));

  const get = (type) => parts.find((p) => p.type === type)?.value;
  const dateKey = `${get('year')}-${get('month')}-${get('day')}`;
  const hour = get('hour');
  const minute = get('minute');
  const second = get('second');
  return {
    dateKey,
    hour,
    minute,
    second,
    iso: `${dateKey}T${hour}:${minute}:${second}`,
    stamp: `${get('month')}${get('day')} ${hour}:${minute}`,
  };
}

export function displayDate(dateKey) {
  const [, m, d] = dateKey.split('-').map(Number);
  return `${m}月${d}日`;
}

/** 返回最近若干个工作日（YYYYMMDD），用于涨停池等按交易日查询的接口 */
export function tradingDateCandidates(count = 5) {
  const out = [];
  let d = new Date(`${nowBJ().dateKey}T12:00:00+08:00`);
  let guard = 0;
  while (out.length < count && guard < 30) {
    guard++;
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6) out.push(d.toISOString().slice(0, 10).replace(/-/g, ''));
    d = new Date(d.getTime() - 86400000);
  }
  return out;
}

export function fmtUnixTime(unixSeconds) {
  const n = Number(unixSeconds);
  if (!n) return '';
  const d = new Date(n * 1000);
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(d);
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return `${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}
