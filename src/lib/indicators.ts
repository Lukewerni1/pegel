import type { Candle } from './data';
export function ema(v: number[], p: number) { const o: number[] = []; const a = 2 / (p + 1); v.forEach((x, i) => o.push(i ? o[i - 1] + a * (x - o[i - 1]) : x)); return o.map((x, i) => i < p - 1 ? NaN : x); }
export function sma(v: number[], p: number) { const o: number[] = []; let s = 0; v.forEach((x, i) => { s += x; if (i >= p) s -= v[i - p]; o.push(i >= p - 1 ? s / p : NaN); }); return o; }
export function bb(v: number[], p = 20, k = 2) {
  const m = sma(v, p), up: number[] = [], lo: number[] = [];
  v.forEach((_, i) => { if (i < p - 1) { up.push(NaN); lo.push(NaN); return; } let q = 0; for (let j = i - p + 1; j <= i; j++) q += (v[j] - m[i]) ** 2; const sd = Math.sqrt(q / p); up.push(m[i] + k * sd); lo.push(m[i] - k * sd); });
  return { m, up, lo };
}
export function rsi(v: number[], p = 14) {
  const o: number[] = [NaN]; let g = 0, l = 0;
  for (let i = 1; i < v.length; i++) { const d = v[i] - v[i - 1], u = Math.max(d, 0), w = Math.max(-d, 0);
    if (i <= p) { g += u / p; l += w / p; } else { g = (g * (p - 1) + u) / p; l = (l * (p - 1) + w) / p; }
    o.push(i < p ? NaN : l === 0 ? 100 : 100 - 100 / (1 + g / l)); }
  return o;
}
export function macd(v: number[]) {
  const a = ema(v, 12), b = ema(v, 26), m = v.map((_, i) => a[i] - b[i]);
  const s = ema(m.map(x => isNaN(x) ? 0 : x), 9); return { m, s, h: m.map((x, i) => x - s[i]) };
}
export const IND: Record<string, string> = { ema20: 'EMA 20', ema50: 'EMA 50', ema200: 'EMA 200', bb: 'Bollinger', vol: 'Volumen', rsi: 'RSI', macd: 'MACD' };
export function compute(cs: Candle[], ind: string[]) {
  const c = cs.map(x => x.c), r: Record<string, any> = {};
  if (ind.includes('ema20')) r.ema20 = ema(c, 20);
  if (ind.includes('ema50')) r.ema50 = ema(c, 50);
  if (ind.includes('ema200')) r.ema200 = ema(c, 200);
  if (ind.includes('bb')) r.bb = bb(c);
  if (ind.includes('rsi')) r.rsi = rsi(c);
  if (ind.includes('macd')) r.macd = macd(c);
  return r;
}
