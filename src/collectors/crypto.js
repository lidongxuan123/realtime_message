import { fetchJson } from '../lib/http.js';

const FEAR_LABELS = {
  'Extreme Fear': '极度恐慌',
  Fear: '恐慌',
  Neutral: '中性',
  Greed: '贪婪',
  'Extreme Greed': '极度贪婪',
};

const ZH_NAMES = {
  BTC: '比特币',
  ETH: '以太坊',
  USDT: '泰达币',
  USDC: '美元币',
  BNB: '币安币',
  XRP: '瑞波币',
  SOL: 'Solana',
  TRX: '波场',
  DOGE: '狗狗币',
  ADA: '艾达币',
  AVAX: '雪崩',
  TON: 'Toncoin',
  LINK: 'Chainlink',
  DOT: '波卡',
  LTC: '莱特币',
  BCH: '比特现金',
  SHIB: '柴犬币',
  HYPE: 'Hyperliquid',
  USDe: 'Ethena USDe',
};

export async function collectCrypto() {
  const result = { global: null, top10: [], fear: null };

  // 总市值 / 总成交额 / BTC 占比（CoinLore，免 key）
  try {
    const j = await fetchJson('https://api.coinlore.net/api/global/');
    const g = Array.isArray(j) ? j[0] : j;
    if (g) {
      result.global = {
        totalMcap: Number(g.total_mcap),
        totalVolume: Number(g.total_volume),
        mcapChange: Number(g.mcap_change),
        btcDominance: Number(g.btc_d),
        ethDominance: Number(g.eth_d),
        coins: Number(g.coins_count),
      };
    }
  } catch {
    /* 暂缺 */
  }

  // 市值前 10
  try {
    const j = await fetchJson(
      'https://api.coinlore.net/api/tickers/?start=0&limit=10'
    );
    const list = Array.isArray(j?.data) ? j.data : [];
    result.top10 = list.map((c) => ({
      rank: Number(c.rank),
      name: ZH_NAMES[c.symbol] || c.name,
      nameEn: c.name,
      symbol: c.symbol,
      price: Number(c.price_usd),
      pct24: Number(c.percent_change_24h),
      pct7d: Number(c.percent_change_7d),
      volume24: Number(c.volume24),
      mcap: Number(c.market_cap_usd),
    }));
  } catch {
    /* 暂缺 */
  }

  // 恐慌贪婪指数
  try {
    const j = await fetchJson('https://api.alternative.me/fng/?limit=1');
    const item = j?.data?.[0];
    if (item) {
      result.fear = {
        value: Number(item.value),
        label: FEAR_LABELS[item.value_classification] || item.value_classification,
        raw: item.value_classification,
      };
    }
  } catch {
    /* 暂缺 */
  }

  return result;
}
