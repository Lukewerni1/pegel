// Marktkatalog. src: 'bn' = Binance Spot, 'bnf' = Binance Futures (Aktien/Rohstoffe als Perps), 'kr' = Kraken (Forex)
export type Cls = 'crypto' | 'stock' | 'cmd' | 'fx';
export interface Market { id: string; name: string; cls: Cls; src: 'bn' | 'bnf' | 'kr'; sym: string; trained: boolean; group: string; }

const CRYPTO_TRAINED = 'BTC ETH SOL BNB XRP DOGE ADA AVAX LINK LTC TRX DOT BCH ETC ATOM NEAR UNI AAVE FIL APT ARB OP INJ SUI'.split(' ');
const CRYPTO_NAMES: Record<string, string> = {
  BTC: 'Bitcoin', ETH: 'Ethereum', SOL: 'Solana', BNB: 'BNB', XRP: 'XRP', DOGE: 'Dogecoin', ADA: 'Cardano', AVAX: 'Avalanche', LINK: 'Chainlink',
  LTC: 'Litecoin', TRX: 'TRON', DOT: 'Polkadot', BCH: 'Bitcoin Cash', ETC: 'Ethereum Classic', ATOM: 'Cosmos', NEAR: 'NEAR Protocol', UNI: 'Uniswap',
  AAVE: 'Aave', FIL: 'Filecoin', APT: 'Aptos', ARB: 'Arbitrum', OP: 'Optimism', INJ: 'Injective', SUI: 'Sui', XLM: 'Stellar', HBAR: 'Hedera',
  TON: 'Toncoin', SHIB: 'Shiba Inu', PEPE: 'Pepe', ICP: 'Internet Computer'
};
const STOCKS: [string, string, boolean][] = [
  ['AAPL', 'Apple', true], ['MSFT', 'Microsoft', true], ['NVDA', 'Nvidia', true], ['AMZN', 'Amazon', true], ['GOOGL', 'Alphabet', true], ['META', 'Meta', true],
  ['TSLA', 'Tesla', true], ['AVGO', 'Broadcom', true], ['NFLX', 'Netflix', true], ['AMD', 'AMD', true], ['INTC', 'Intel', true], ['QCOM', 'Qualcomm', true],
  ['MU', 'Micron', true], ['ORCL', 'Oracle', true], ['CRM', 'Salesforce', true], ['ADBE', 'Adobe', true], ['IBM', 'IBM', true], ['CSCO', 'Cisco', true],
  ['PLTR', 'Palantir', true], ['COIN', 'Coinbase', true], ['MSTR', 'Strategy', true], ['HOOD', 'Robinhood', true], ['UBER', 'Uber', true], ['DIS', 'Disney', true],
  ['WMT', 'Walmart', true], ['COST', 'Costco', true], ['JPM', 'JPMorgan', true], ['V', 'Visa', true], ['GS', 'Goldman Sachs', true], ['BAC', 'Bank of America', true],
  ['XOM', 'ExxonMobil', true], ['LLY', 'Eli Lilly', true], ['NVO', 'Novo Nordisk', true], ['UNH', 'UnitedHealth', true], ['KO', 'Coca-Cola', true],
  ['MCD', "McDonald's", true], ['NKE', 'Nike', true], ['PFE', 'Pfizer', true], ['BABA', 'Alibaba', true], ['TSM', 'TSMC', true], ['ASML', 'ASML', true],
  ['ARM', 'Arm', true], ['SHOP', 'Shopify', true], ['PYPL', 'PayPal', true], ['SMCI', 'Supermicro', true], ['APP', 'AppLovin', true], ['PANW', 'Palo Alto', true],
  ['CRWD', 'CrowdStrike', true], ['SNOW', 'Snowflake', false], ['NET', 'Cloudflare', false]
];
const ETFS: [string, string][] = [['SPY', 'S&P 500 ETF'], ['QQQ', 'Nasdaq-100 ETF'], ['IWM', 'Russell 2000 ETF'], ['SMH', 'Halbleiter-ETF'], ['GDX', 'Goldminen-ETF'],
  ['XLE', 'Energie-ETF'], ['EWJ', 'Japan-ETF'], ['EWZ', 'Brasilien-ETF']];
const CMD: [string, string][] = [['XAU', 'Gold'], ['XAG', 'Silber'], ['XPT', 'Platin'], ['XPD', 'Palladium'], ['COPPER', 'Kupfer'], ['CL', 'Rohöl WTI'],
  ['BZ', 'Rohöl Brent'], ['NATGAS', 'Erdgas']];
const FX: [string, string, string][] = [['EURUSD', 'ZEURZUSD', 'Euro / US-Dollar'], ['GBPUSD', 'ZGBPZUSD', 'Pfund / US-Dollar'], ['USDJPY', 'ZUSDZJPY', 'US-Dollar / Yen'],
  ['USDCHF', 'USDCHF', 'US-Dollar / Franken'], ['AUDUSD', 'AUDUSD', 'Austral-Dollar / US-Dollar'], ['USDCAD', 'ZUSDZCAD', 'US-Dollar / Kanada-Dollar'],
  ['EURGBP', 'EURGBP', 'Euro / Pfund'], ['EURJPY', 'EURJPY', 'Euro / Yen'], ['EURCHF', 'EURCHF', 'Euro / Franken'], ['AUDJPY', 'AUDJPY', 'Austral-Dollar / Yen'],
  ['EURAUD', 'EURAUD', 'Euro / Austral-Dollar'], ['EURCAD', 'EURCAD', 'Euro / Kanada-Dollar']];

export const MARKETS: Market[] = [
  ...Object.keys(CRYPTO_NAMES).map(b => ({ id: b, name: CRYPTO_NAMES[b], cls: 'crypto' as Cls, src: 'bn' as const, sym: b + 'USDT', trained: CRYPTO_TRAINED.includes(b), group: 'Krypto' })),
  ...STOCKS.map(([b, n, t]) => ({ id: b, name: n, cls: 'stock' as Cls, src: 'bnf' as const, sym: b + 'USDT', trained: t, group: 'Aktien' })),
  ...ETFS.map(([b, n]) => ({ id: b, name: n, cls: 'stock' as Cls, src: 'bnf' as const, sym: b + 'USDT', trained: true, group: 'ETFs & Indizes' })),
  ...CMD.map(([b, n]) => ({ id: b, name: n, cls: 'cmd' as Cls, src: 'bnf' as const, sym: b + 'USDT', trained: true, group: 'Rohstoffe' })),
  ...FX.map(([b, s, n]) => ({ id: b, name: n, cls: 'fx' as Cls, src: 'kr' as const, sym: s, trained: true, group: 'Forex' })),
];
export const BY_ID: Record<string, Market> = Object.fromEntries(MARKETS.map(m => [m.id, m]));
export const GROUPS = ['Krypto', 'Aktien', 'ETFs & Indizes', 'Rohstoffe', 'Forex'];
export const TFS = ['15m', '1h', '4h', '1d'] as const;
export type Tf = typeof TFS[number] | '1m' | '5m' | '1w';
export const TF_SEC: Record<string, number> = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400, '1w': 604800 };
export const CHART_TFS: Tf[] = ['5m', '15m', '1h', '4h', '1d', '1w'];
export const CLS_NAME: Record<Cls, string> = { crypto: 'Krypto', stock: 'Aktie/ETF', cmd: 'Rohstoff', fx: 'Forex' };
/** Hebel-Grenzen je Klasse (Paper Trading) */
export const MAX_LEV: Record<Cls, number> = { crypto: 20, stock: 10, cmd: 20, fx: 50 };
