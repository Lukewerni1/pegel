// Gemeinsame Wortlisten: Zuordnung Text -> Märkte/Themen und Stimmung. Benutzt vom Nachrichtenjob und vom Nachrichten-Training.
// Zuordnung Text -> Märkte
export const NAMES = { AAPL: 'apple|iphone', MSFT: 'microsoft', NVDA: 'nvidia', AMZN: 'amazon', GOOGL: 'alphabet|google', META: 'meta platforms|facebook|instagram', TSLA: 'tesla|elon musk',
  AVGO: 'broadcom', NFLX: 'netflix', AMD: '\\bamd\\b|advanced micro', INTC: 'intel\\b', QCOM: 'qualcomm', MU: 'micron', ORCL: 'oracle', CRM: 'salesforce', ADBE: 'adobe', IBM: '\\bibm\\b',
  CSCO: 'cisco', PLTR: 'palantir', COIN: 'coinbase', MSTR: 'microstrategy|\\bstrategy inc|michael saylor', HOOD: 'robinhood', UBER: '\\buber\\b', DIS: 'disney', WMT: 'walmart', COST: 'costco',
  JPM: 'jpmorgan|jp morgan', V: '\\bvisa\\b', GS: 'goldman', BAC: 'bank of america', XOM: 'exxon', LLY: 'eli lilly|\\blilly\\b', NVO: 'novo nordisk|wegovy|ozempic', UNH: 'unitedhealth',
  KO: 'coca-cola', MCD: "mcdonald", NKE: '\\bnike\\b', PFE: 'pfizer', BABA: 'alibaba', TSM: '\\btsmc\\b|taiwan semiconductor', ASML: '\\basml\\b', ARM: '\\barm holdings\\b', SHOP: 'shopify',
  PYPL: 'paypal', SMCI: 'supermicro|super micro', APP: 'applovin', PANW: 'palo alto networks', CRWD: 'crowdstrike', SNOW: 'snowflake', NET: 'cloudflare',
  BTC: 'bitcoin|\\bbtc\\b', ETH: 'ethereum|\\beth\\b|\\bether\\b', SOL: 'solana', XRP: '\\bxrp\\b|ripple', BNB: '\\bbnb\\b|binance coin', DOGE: 'dogecoin|\\bdoge\\b', ADA: 'cardano',
  AVAX: 'avalanche|\\bavax\\b', LINK: 'chainlink', LTC: 'litecoin', TRX: '\\btron\\b|\\btrx\\b', DOT: 'polkadot', TON: 'toncoin|\\bton\\b', SHIB: 'shiba inu', PEPE: '\\bpepe\\b', SUI: '\\bsui\\b',
  XLM: 'stellar|\\bxlm\\b', HBAR: 'hedera', NEAR: 'near protocol', UNI: 'uniswap', AAVE: '\\baave\\b', APT: 'aptos', ARB: 'arbitrum', OP: 'optimism', INJ: 'injective',
  XAU: '\\bgold\\b|xau', XAG: '\\bsilver\\b|xag', XPT: 'platinum', XPD: 'palladium', COPPER: 'copper', CL: 'crude|\\boil\\b|\\bwti\\b|opec', BZ: 'brent|opec', NATGAS: 'natural gas|\\blng\\b',
  EURUSD: 'eur/usd|eurusd|\\becb\\b|lagarde|euro\\b', GBPUSD: 'gbp/usd|gbpusd|pound sterling|\\bboe\\b|bank of england', USDJPY: 'usd/jpy|usdjpy|\\byen\\b|\\bboj\\b|bank of japan',
  USDCHF: 'usd/chf|swiss franc|\\bsnb\\b', AUDUSD: 'aud/usd|aussie dollar|\\brba\\b', USDCAD: 'usd/cad|loonie|bank of canada', EURGBP: 'eur/gbp', EURJPY: 'eur/jpy', AUDJPY: 'aud/jpy',
  SPY: 's&p 500|s&p500|wall street|stocks? (rally|fall|slump|rise)', QQQ: 'nasdaq', IWM: 'russell 2000|small caps',
  MAKRO: '\\bfed\\b|federal reserve|fomc|powell|interest rates?|rate (cut|hike)|inflation|\\bcpi\\b|\\bppi\\b|payrolls|jobs report|unemployment|\\bgdp\\b|recession|treasury yields?|tariff',
};
export const RX = Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [k, new RegExp(v, 'i')]));
export function tag(text, feedTickers = [], cryptoSrc = false) {
  const a = new Set(feedTickers.filter(t => new RegExp(`\\b${t}\\b|${NAMES[t] || '^$'}`, 'i').test(text)));
  for (const [k, r] of Object.entries(RX)) if (r.test(text)) a.add(k);
  if (cryptoSrc && !a.size && /crypto|altcoin|stablecoin|defi/i.test(text)) a.add('BTC');
  return [...a];
}
// Stimmung (Finanz-Wortliste, Englisch)
const POS = 'surge surges surged soar soars soared rally rallies rallied jump jumps jumped gain gains gained rise rises rose climb climbs climbed beat beats tops record high highs upgrade upgraded upgrades bullish approval approves approved inflow inflows partnership boost boosts boosted growth profit profits strong stronger outperform outperforms breakout rebound rebounds recover recovers recovery optimism optimistic buy buyback raises raised expands expansion wins win soaring spike spikes accelerate accelerates milestone adoption launch launches'.split(' ');
const NEG = 'plunge plunges plunged crash crashes crashed tumble tumbles tumbled fall falls fell drop drops dropped slump slumps slumped miss misses missed downgrade downgraded bearish lawsuit sues sued probe hack hacked exploit exploited ban banned outflow outflows loss losses weak weaker warning warns warned fraud bankruptcy bankrupt layoffs layoff recall selloff sell-off decline declines declined fears fear risk risks concern concerns investigation charges delist delisted slides slid sink sinks sank lower lowest tumbling plummet plummets plummeted crisis default slowdown cuts guidance halt halted liquidation liquidations dump dumps volatile'.split(' ');
const PS = new Set(POS), NS = new Set(NEG);
export function sentiment(text) {
  const w = text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/); let p = 0, n = 0;
  for (let i = 0; i < w.length; i++) { const neg = i > 0 && /^(not|no|never|without|fails?)$/.test(w[i - 1]);
    if (PS.has(w[i])) neg ? n++ : p++; else if (NS.has(w[i])) neg ? p++ : n++; }
  if (/all-time high|record high/i.test(text)) p++;
  return Math.max(-1, Math.min(1, (p - n) / (p + n + 1)));
}
export function importance(text) {
  if (/what to expect|preview|ahead of|will be released|next week|this week's/i.test(text)) return 1;
  if (/(fed|fomc|federal reserve).{0,40}(decision|holds|raises|cuts|rate)|\bcpi\b|consumer price index|nonfarm|non-farm|payrolls|jobs report|ecb (decision|raises|cuts|holds)|rate decision/i.test(text)) return 2;
  if (/sec |etf|earnings|guidance|bankruptcy|hack|lawsuit|acquisition|merger/i.test(text)) return 1;
  return 0;
}
// Zusätzliche Themen (für das Nachrichten-Training mit GDELT; werden Märkten über Gruppen zugeordnet)
export const TOPICS = {
  KRYPTO: 'crypto|cryptocurrenc|blockchain|stablecoin|\bdefi\b|altcoin|bitcoin|ethereum',
  AKTIEN: 'stock market|wall street|nasdaq|s&p|dow jones|\bstocks\b|equities|earnings',
  FED: '\bfed\b|federal reserve|fomc|powell|interest rates?|rate (cut|hike)s?|central bank',
  INFL: 'inflation|\bcpi\b|\bppi\b|consumer prices',
  JOBS: 'payrolls|jobs report|unemployment|jobless',
  TARIF: 'tariffs?|trade war|sanctions?',
  KRIEG: '\bwar\b|invasion|missiles?|airstrikes?|military',
  REZ: 'recession|slowdown|downturn|layoffs',
};
export const TRX_ALL = { ...RX, ...Object.fromEntries(Object.entries(TOPICS).map(([k, v]) => [k, new RegExp(v, 'i')])) };
