// Nachrichten sammeln (läuft alle 30 Min. auf GitHub): RSS-Feeds lesen, Märkten zuordnen, Stimmung bewerten, mit Zeitstempel archivieren.
// node scripts/news.mjs <ausgabeordner public/news>
import fs from 'fs';
import path from 'path';

const OUT = process.argv[2] || 'public/news';
fs.mkdirSync(path.join(OUT, 'archive'), { recursive: true });
const STOCKS = 'AAPL MSFT NVDA AMZN GOOGL META TSLA AVGO NFLX AMD INTC QCOM MU ORCL CRM ADBE IBM CSCO PLTR COIN MSTR HOOD UBER DIS WMT COST JPM V GS BAC XOM LLY NVO UNH KO MCD NKE PFE BABA TSM ASML ARM SHOP PYPL SMCI APP PANW CRWD SNOW NET'.split(' ');
const FEEDS = [
  ['CoinDesk', 'https://www.coindesk.com/arc/outboundfeeds/rss/'], ['Cointelegraph', 'https://cointelegraph.com/rss'], ['Decrypt', 'https://decrypt.co/feed'],
  ['FXStreet', 'https://www.fxstreet.com/rss/news'], ['MarketWatch', 'https://feeds.content.dowjones.io/public/rss/mw_topstories'],
  ['MarketWatch', 'https://feeds.content.dowjones.io/public/rss/mw_marketpulse'], ['CNBC', 'https://www.cnbc.com/id/100003114/device/rss/rss.html'],
  ['CNBC', 'https://www.cnbc.com/id/20910258/device/rss/rss.html'], ['Investing.com', 'https://www.investing.com/rss/news_11.rss'], ['Investing.com', 'https://www.investing.com/rss/news_1.rss'],
  ...chunk(STOCKS, 10).map(g => ['Yahoo Finance', `https://feeds.finance.yahoo.com/rss/2.0/headline?s=${g.join(',')}&region=US&lang=en-US`]),
];
function chunk(a, n) { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o; }

// Zuordnung Text -> Märkte
const NAMES = { AAPL: 'apple|iphone', MSFT: 'microsoft', NVDA: 'nvidia', AMZN: 'amazon', GOOGL: 'alphabet|google', META: 'meta platforms|facebook|instagram', TSLA: 'tesla|elon musk',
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
const RX = Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [k, new RegExp(v, 'i')]));
const CRYPTO_SRC = new Set(['CoinDesk', 'Cointelegraph', 'Decrypt']);
function tag(text, src, feedTickers) {
  const a = new Set(feedTickers.filter(t => new RegExp(`\\b${t}\\b|${NAMES[t] || '^$'}`, 'i').test(text)));
  for (const [k, r] of Object.entries(RX)) if (r.test(text)) a.add(k);
  if (CRYPTO_SRC.has(src) && !a.size && /crypto|altcoin|stablecoin|defi/i.test(text)) a.add('BTC');
  return [...a];
}
// Stimmung (Finanz-Wortliste, Englisch)
const POS = 'surge surges surged soar soars soared rally rallies rallied jump jumps jumped gain gains gained rise rises rose climb climbs climbed beat beats tops record high highs upgrade upgraded upgrades bullish approval approves approved inflow inflows partnership boost boosts boosted growth profit profits strong stronger outperform outperforms breakout rebound rebounds recover recovers recovery optimism optimistic buy buyback raises raised expands expansion wins win soaring spike spikes accelerate accelerates milestone adoption launch launches'.split(' ');
const NEG = 'plunge plunges plunged crash crashes crashed tumble tumbles tumbled fall falls fell drop drops dropped slump slumps slumped miss misses missed downgrade downgraded bearish lawsuit sues sued probe hack hacked exploit exploited ban banned outflow outflows loss losses weak weaker warning warns warned fraud bankruptcy bankrupt layoffs layoff recall selloff sell-off decline declines declined fears fear risk risks concern concerns investigation charges delist delisted slides slid sink sinks sank lower lowest tumbling plummet plummets plummeted crisis default slowdown cuts guidance halt halted liquidation liquidations dump dumps volatile'.split(' ');
const PS = new Set(POS), NS = new Set(NEG);
function sentiment(text) {
  const w = text.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/); let p = 0, n = 0;
  for (let i = 0; i < w.length; i++) { const neg = i > 0 && /^(not|no|never|without|fails?)$/.test(w[i - 1]);
    if (PS.has(w[i])) neg ? n++ : p++; else if (NS.has(w[i])) neg ? p++ : n++; }
  if (/all-time high|record high/i.test(text)) p++;
  return Math.max(-1, Math.min(1, (p - n) / (p + n + 1)));
}
function importance(text) {
  if (/what to expect|preview|ahead of|will be released|next week|this week's/i.test(text)) return 1;
  if (/(fed|fomc|federal reserve).{0,40}(decision|holds|raises|cuts|rate)|\bcpi\b|consumer price index|nonfarm|non-farm|payrolls|jobs report|ecb (decision|raises|cuts|holds)|rate decision/i.test(text)) return 2;
  if (/sec |etf|earnings|guidance|bankruptcy|hack|lawsuit|acquisition|merger/i.test(text)) return 1;
  return 0;
}
const dec = s => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&#8217;|&rsquo;/g, "'").replace(/&#8216;|&lsquo;/g, "'").replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).trim();
const field = (it, k) => { const m = it.match(new RegExp(`<${k}[^>]*>([\\s\\S]*?)</${k}>`, 'i')); return m ? dec(m[1]) : ''; };
async function feed(src, url) {
  try {
    const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; PegelNews/1.0)' }, signal: AbortSignal.timeout(20000) });
    if (!r.ok) { console.log('Feed', src, r.status); return []; }
    const xml = await r.text(), tickers = (url.match(/[?&]s=([^&]+)/) || [, ''])[1].split(',').filter(Boolean);
    return (xml.match(/<item[\s\S]*?<\/item>/gi) || []).map(it => {
      const title = field(it, 'title'), link = field(it, 'link') || (it.match(/<guid[^>]*>([^<]+)/) || [])[1] || '', desc = field(it, 'description').slice(0, 300);
      const t = Math.floor(Date.parse(field(it, 'pubDate') || field(it, 'dc:date') || '') / 1000);
      if (!title || !t || !isFinite(t)) return null;
      const text = title + ' ' + desc;
      return { id: hash(title.toLowerCase().replace(/\W+/g, '')), t, title, src, url: link.trim(), assets: tag(text, src, tickers), s: +sentiment(title + ' ' + desc.slice(0, 150)).toFixed(2), imp: importance(text) };
    }).filter(Boolean);
  } catch (e) { console.log('Feed', src, e.message); return []; }
}
function hash(s) { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36); }
const now = Math.floor(Date.now() / 1000);
const got = (await Promise.all(FEEDS.map(([s, u]) => feed(s, u)))).flat()
  .filter(n => n.t <= now + 600 && n.t > now - 3 * 86400);       // keine Zukunfts-Stempel, nur frische Meldungen
// Wichtig für ehrliche Backtests: Eine Meldung bekommt als Zeit das Spätere aus Veröffentlichung und erstem Sehen minus 30 Min.
// So wird nichts „früher“ einsortiert, als wir es tatsächlich hätten kennen können.
const lp = path.join(OUT, 'latest.json');
const prev = fs.existsSync(lp) ? JSON.parse(fs.readFileSync(lp, 'utf8')).items : [];
const seen = new Map(prev.map(n => [n.id, n]));
let added = 0;
for (const n of got) {
  if (seen.has(n.id)) { const o = seen.get(n.id); for (const a of n.assets) if (!o.assets.includes(a)) o.assets.push(a); continue; }
  n.t = Math.max(n.t, now - 1800); n.seen = now; seen.set(n.id, n); added++;
}
const all = [...seen.values()].sort((a, b) => b.t - a.t);
const latest = all.filter(n => n.t > now - 7 * 86400).slice(0, 800);
fs.writeFileSync(lp, JSON.stringify({ at: now, items: latest }));
// Monatsarchiv
const byMonth = {};
for (const n of all.filter(x => x.seen === now)) { const d = new Date(n.t * 1000), k = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; (byMonth[k] ??= []).push(n); }
for (const [k, items] of Object.entries(byMonth)) {
  const f = path.join(OUT, 'archive', k + '.json'), old = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).items : [];
  const ids = new Set(old.map(x => x.id)); const merged = [...old, ...items.filter(x => !ids.has(x.id))].sort((a, b) => a.t - b.t);
  fs.writeFileSync(f, JSON.stringify({ items: merged }));
}
const months = fs.readdirSync(path.join(OUT, 'archive')).filter(f => /^\d{4}-\d{2}\.json$/.test(f)).map(f => f.slice(0, 7)).sort();
const ixf = path.join(OUT, 'archive', 'index.json'), ix = fs.existsSync(ixf) ? JSON.parse(fs.readFileSync(ixf, 'utf8')) : { from: now };
fs.writeFileSync(ixf, JSON.stringify({ from: ix.from, months, at: now }));
console.log(`Feeds: ${got.length} Meldungen gelesen, ${added} neu, ${latest.length} aktuell, Archiv: ${months.join(', ')}`);
