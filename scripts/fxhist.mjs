// Forex-Historie für Charts und Backtests (Kraken liefert nur die letzten 720 Kerzen). Quelle: Yahoo Finance.
// node scripts/fxhist.mjs <ausgabeordner public/hist>
import fs from 'fs';
import path from 'path';
const OUT = process.argv[2] || 'public/hist';
fs.mkdirSync(OUT, { recursive: true });
const PAIRS = ['EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD', 'EURGBP', 'EURJPY', 'EURCHF', 'AUDJPY', 'EURAUD', 'EURCAD'];
async function yahoo(sym, q) {
  for (const host of ['query1', 'query2']) {
    try {
      const r = await fetch(`https://${host}.finance.yahoo.com/v8/finance/chart/${sym}=X?${q}&includePrePost=false`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) continue;
      const d = (await r.json()).chart.result[0], q0 = d.indicators.quote[0], out = [];
      d.timestamp.forEach((t, i) => { const o = q0.open[i], h = q0.high[i], l = q0.low[i], c = q0.close[i]; if ([o, h, l, c].every(x => x > 0)) out.push([t, o, h, l, c]); });
      return out;
    } catch { /* nächster Host */ }
  }
  return [];
}
const now = Date.now() / 1000;
const r5 = x => +x.toPrecision(6);
for (const p of PAIRS) {
  let h1 = (await yahoo(p, 'interval=1h&range=730d')).filter(x => x[0] + 3600 <= now);
  let d1 = (await yahoo(p, `interval=1d&period1=${Math.floor(Date.UTC(2015, 0, 1) / 1000)}&period2=${Math.floor(now)}`)).filter(x => x[0] + 86400 <= now);
  // Yahoo-Tageskerzen: „Schluss“ ist veraltet -> Schluss = Eröffnung des nächsten Tages (wie im Training)
  d1 = d1.slice(0, -1).map((x, i) => { const c = d1[i + 1][1]; return [x[0], x[1], Math.max(x[2], c), Math.min(x[3], c), c]; });
  const w = (tf, a) => { if (a.length > 50) fs.writeFileSync(path.join(OUT, `fx_${p}_${tf}.json`), JSON.stringify(a.map(x => [x[0], r5(x[1]), r5(x[2]), r5(x[3]), r5(x[4])]))); };
  w('1h', h1); w('1d', d1);
  console.log(p, h1.length, d1.length);
  await new Promise(r => setTimeout(r, 400));
}
