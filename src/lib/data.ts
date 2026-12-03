// Kursdaten: historische Kerzen (REST) und Live-Preise (WebSocket) von Binance, Binance Futures und Kraken.
import { Market, BY_ID, TF_SEC } from './markets';

export interface Candle { t: number; o: number; h: number; l: number; c: number; v: number; tb: number; }
const BN = 'https://data-api.binance.vision/api/v3', BNF = 'https://fapi.binance.com/fapi/v1', KR = 'https://api.kraken.com/0/public';
const KR_INT: Record<string, number> = { '1m': 1, '5m': 5, '15m': 15, '1h': 60, '4h': 240, '1d': 1440, '1w': 10080 };
export const cfg = { base: (import.meta as any).env?.BASE_URL || './' };

async function j(url: string) {
  for (let k = 0; k < 3; k++) {
    try { const r = await fetch(url); if (r.ok) return await r.json(); if (r.status === 400 || r.status === 404) return null; } catch { /* nochmal */ }
    await new Promise(r => setTimeout(r, 600 * (k + 1)));
  }
  throw new Error('Keine Verbindung zur Kursquelle');
}
const fromBn = (k: any[]): Candle => ({ t: k[0] / 1000, o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[5], tb: +k[9] });

/** Kerzen in [from, to) (Unix-Sekunden). Lädt seitenweise. Die letzte Kerze kann noch laufen. */
export async function candles(m: Market, tf: string, from: number, to: number = Date.now() / 1000): Promise<Candle[]> {
  const sec = TF_SEC[tf];
  if (m.src === 'kr') return krCandles(m, tf, from, to);
  const lim = m.src === 'bn' ? 1000 : 1500, out: Candle[] = [];
  let st = Math.floor(from) * 1000;
  const end = Math.floor(to) * 1000;
  for (let guard = 0; guard < 400 && st < end; guard++) {
    const url = m.src === 'bn' ? `${BN}/klines?symbol=${m.sym}&interval=${tf}&limit=${lim}&startTime=${st}&endTime=${end}`
      : `${BNF}/klines?symbol=${m.sym}&interval=${tf}&limit=${lim}&startTime=${st}&endTime=${end}`;
    const d = await j(url);
    if (!d || !d.length) break;
    for (const k of d) out.push(fromBn(k));
    st = d[d.length - 1][0] + sec * 1000;
    if (d.length < lim) break;
  }
  return out;
}
/** Die letzten n Kerzen */
export async function recent(m: Market, tf: string, n = 500): Promise<Candle[]> {
  const sec = TF_SEC[tf], now = Date.now() / 1000;
  const c = await candles(m, tf, now - sec * (n + 2), now + sec);
  return c.slice(-n);
}

// Forex: Kraken liefert nur die letzten 720 Kerzen -> ältere Kurse kommen aus unserem Archiv (public/hist, täglich aktualisiert)
const histCache: Record<string, Promise<Candle[]>> = {};
function hist(id: string, tf: '1h' | '1d'): Promise<Candle[]> {
  const k = id + tf;
  return histCache[k] ??= fetch(`${cfg.base}hist/fx_${id}_${tf}.json`).then(r => r.ok ? r.json() : []).then((a: number[][]) =>
    a.map(x => ({ t: x[0], o: x[1], h: x[2], l: x[3], c: x[4], v: 0, tb: NaN }))).catch(() => []);
}
export function resample(cs: Candle[], sec: number): Candle[] {
  const out: Candle[] = [];
  for (const c of cs) {
    const b = Math.floor(c.t / sec) * sec, x = out[out.length - 1];
    if (!x || x.t !== b) out.push({ ...c, t: b });
    else { x.h = Math.max(x.h, c.h); x.l = Math.min(x.l, c.l); x.c = c.c; x.v += c.v; }
  }
  return out;
}
async function krCandles(m: Market, tf: string, from: number, to: number): Promise<Candle[]> {
  const live = await j(`${KR}/OHLC?pair=${m.sym}&interval=${KR_INT[tf]}`).then(d => {
    const r = d?.result; if (!r) return [];
    const key = Object.keys(r).find(k => k !== 'last')!;
    return (r[key] as any[]).map(k => ({ t: k[0], o: +k[1], h: +k[2], l: +k[3], c: +k[4], v: +k[6], tb: NaN }));
  });
  let old: Candle[] = [];
  if (!live.length || live[0].t > from) {
    if (tf === '1d' || tf === '1w') old = await hist(m.id, '1d');
    else if (tf === '1h') old = await hist(m.id, '1h');
    else if (tf === '4h') old = resample(await hist(m.id, '1h'), 14400);
    if (tf === '1w') old = resample(old, 604800);
  }
  const first = live.length ? live[0].t : Infinity;
  return despike([...old.filter(c => c.t < first), ...live]).filter(c => c.t >= from - TF_SEC[tf] && c.t < to);
}
/** Fehl-Dochte entfernen (Kraken-Forex hat vereinzelt Ausreißer wie 1,90 statt 1,33): Hoch/Tief höchstens 8 typische Spannen vom Körper */
export function despike(cs: Candle[]): Candle[] {
  if (cs.length < 20) return cs;
  const rg = cs.map(c => c.h - c.l).filter(x => x > 0).sort((a, b) => a - b), m = rg[Math.floor(rg.length / 2)] || 0;
  if (!m) return cs;
  return cs.map(c => { const top = Math.max(c.o, c.c) + 8 * m, bot = Math.min(c.o, c.c) - 8 * m;
    return c.h > top || c.l < bot ? { ...c, h: Math.min(c.h, top), l: Math.max(c.l, bot) } : c; });
}

// ---------- 24h-Übersicht ----------
export interface Stat { last: number; chg: number; vol: number; }
export async function stats(ms: Market[]): Promise<Record<string, Stat>> {
  const out: Record<string, Stat> = {};
  const bn = ms.filter(m => m.src === 'bn'), bnf = ms.filter(m => m.src === 'bnf'), kr = ms.filter(m => m.src === 'kr');
  await Promise.all([
    bn.length && j(`${BN}/ticker/24hr?symbols=${encodeURIComponent(JSON.stringify(bn.map(m => m.sym)))}`).then(d => {
      for (const t of d || []) { const m = bn.find(x => x.sym === t.symbol); if (m) out[m.id] = { last: +t.lastPrice, chg: +t.priceChangePercent, vol: +t.quoteVolume }; }
    }).catch(() => 0),
    bnf.length && j(`${BNF}/ticker/24hr`).then(d => {
      for (const t of d || []) { const m = bnf.find(x => x.sym === t.symbol); if (m) out[m.id] = { last: +t.lastPrice, chg: +t.priceChangePercent, vol: +t.quoteVolume }; }
    }).catch(() => 0),
    kr.length && j(`${KR}/Ticker?pair=${kr.map(m => m.sym).join(',')}`).then(d => {
      const r = d?.result || {};
      for (const m of kr) {
        const k = Object.keys(r).find(x => x === m.sym || x.replace(/^[XZ]/, '').replace(/[XZ](?=[A-Z]{3}$)/, '') === m.id) ;
        const t = k && r[k]; if (t) out[m.id] = { last: +t.c[0], chg: (+t.c[0] / +t.o - 1) * 100, vol: +t.v[1] * +t.c[0] };
      }
    }).catch(() => 0),
  ]);
  return out;
}

// ---------- Live-Preise ----------
type Fn = (price: number, t: number) => void;
const subs: Record<string, Set<Fn>> = {};
export const last: Record<string, { p: number; t: number }> = {};
class Feed {
  ws: WebSocket | null = null; want = new Set<string>(); open = false; retry = 0; id = 1;
  constructor(public url: string, public sub: (s: string[]) => any, public unsub: (s: string[]) => any, public parse: (d: any) => [string, number] | null) {}
  connect() {
    if (this.ws) return;
    const ws = this.ws = new WebSocket(this.url);
    ws.onopen = () => { this.open = true; this.retry = 0; if (this.want.size) ws.send(JSON.stringify(this.sub([...this.want]))); };
    ws.onmessage = e => { try { const r = this.parse(JSON.parse(e.data)); if (r) push(r[0], r[1]); } catch { /* ignorieren */ } };
    ws.onclose = () => { this.ws = null; this.open = false; if (this.want.size) setTimeout(() => this.connect(), Math.min(15000, 1000 * 2 ** this.retry++)); };
    ws.onerror = () => ws.close();
  }
  add(s: string) { if (this.want.has(s)) return; this.want.add(s); if (this.open) this.ws!.send(JSON.stringify(this.sub([s]))); else this.connect(); }
  del(s: string) { if (!this.want.delete(s)) return; if (this.open) this.ws!.send(JSON.stringify(this.unsub([s]))); }
}
const bnParse = (d: any): [string, number] | null => d && d.e === '24hrMiniTicker' ? [d.s, +d.c] : null;
const bnMsg = (method: string) => (s: string[]) => ({ method, params: s.map(x => x.toLowerCase() + '@miniTicker'), id: Date.now() % 1e9 });
const FEEDS = {
  bn: new Feed('wss://data-stream.binance.vision/ws', bnMsg('SUBSCRIBE'), bnMsg('UNSUBSCRIBE'), bnParse),
  bnf: new Feed('wss://fstream.binance.com/market/ws', bnMsg('SUBSCRIBE'), bnMsg('UNSUBSCRIBE'), bnParse),
  kr: new Feed('wss://ws.kraken.com/v2', s => ({ method: 'subscribe', params: { channel: 'ticker', symbol: s } }), s => ({ method: 'unsubscribe', params: { channel: 'ticker', symbol: s } }),
    d => d && d.channel === 'ticker' && d.data?.[0] ? [d.data[0].symbol, +d.data[0].last] : null),
};
const krWs = (m: Market) => m.id.slice(0, 3) + '/' + m.id.slice(3);
const keyOf = (m: Market) => m.src === 'kr' ? krWs(m) : m.sym;
const idOfKey: Record<string, string[]> = {};
function push(key: string, p: number) {
  if (!(p > 0)) return;
  for (const id of idOfKey[key] || []) {
    const prev = last[id];   // offensichtliche Fehlkurse (Sprung > 4 % in Sekunden bei Forex) ignorieren
    if (prev && BY_ID[id]?.cls === 'fx' && Math.abs(p / prev.p - 1) > 0.04 && Date.now() / 1000 - prev.t < 120) continue; last[id] = { p, t: Date.now() / 1000 }; subs[id]?.forEach(f => f(p, Date.now() / 1000)); }
}
/** Live-Preis abonnieren. Gibt eine Abmelde-Funktion zurück. */
export function watch(id: string, fn: Fn): () => void {
  const m = BY_ID[id]; if (!m) return () => {};
  const key = keyOf(m), feed = FEEDS[m.src];
  (idOfKey[key] ??= []).includes(id) || idOfKey[key].push(id);
  (subs[id] ??= new Set()).add(fn); feed.add(key);
  return () => { subs[id]?.delete(fn); if (!subs[id]?.size) feed.del(key); };
}
/** Aktueller Preis (aus dem Live-Strom oder per REST) */
export async function price(id: string): Promise<number> {
  const l = last[id]; if (l && Date.now() / 1000 - l.t < 30) return l.p;
  const m = BY_ID[id], c = await recent(m, '1m', 2);
  const p = c[c.length - 1]?.c; if (p) last[id] = { p, t: Date.now() / 1000 }; return p;
}
