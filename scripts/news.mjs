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

import { NAMES, RX, tag as tagBase, sentiment, importance } from './newslex.mjs';
const CRYPTO_SRC = new Set(['CoinDesk', 'Cointelegraph', 'Decrypt']);
function tag(text, src, feedTickers) { return tagBase(text, feedTickers, CRYPTO_SRC.has(src)); }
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
      const url = /^https:\/\/[^\s"'<>]+$/i.test(link.trim()) ? link.trim().slice(0, 600) : '';
      return { id: hash(title.toLowerCase().replace(/\W+/g, '')), t, title: title.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 300), src, url, assets: tag(text, src, tickers), s: +sentiment(title + ' ' + desc.slice(0, 150)).toFixed(2), imp: importance(text) };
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
