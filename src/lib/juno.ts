// Juno – die KI von Pegel. Chartanalyse mit selbst trainierten Entscheidungsbäumen + Nachrichtenlage als Risikofilter.
import { features, predict, explain, prepare, atr, WARM, F, NAMES, HOLD, MGMT } from '../ai/core.js';
import { BY_ID, TF_SEC, Market } from './markets';
import { recent, Candle, price } from './data';
import { get, set, uid, addLog, Rec, State } from './store';
import { placeOrder, equity } from './paper';
import * as news from './news';
import * as gdn from './gdnews';
import { describeNews, NO_NEWS, NF, newsVec, topicOf, groupOf } from '../ai/news.js';
/** Haltedauer in Worten (z. B. „2 Tage“) */
export function fmtHold(sec: number) { const h = sec / 3600; return h < 36 ? `${Math.round(h)} Std.` : h < 24 * 13 ? `${Math.round(h / 24)} Tage` : `${Math.round(h / 24 / 7)} Wochen`; }
/** Haltedauer-Stufen = Zeiteinheiten, auf denen Juno trainiert ist (Haltedauer = maximale Kerzenzahl x Kerzenlänge) */
export const HOLDS = [
  { tf: '15m', name: 'Sehr kurz', sec: 64 * 900, hint: 'nur Krypto' },
  { tf: '1h', name: 'Kurz', sec: 48 * 3600, hint: '' },
  { tf: '4h', name: 'Mittel', sec: 30 * 14400, hint: '' },
  { tf: '1d', name: 'Lang', sec: 20 * 86400, hint: 'im Test am stärksten' },
];

const BASE = (import.meta as any).env?.BASE_URL || './';
export interface SnapInfo { id: string; cutoff: number; trainEnd: number; rows: number; final: boolean; test: any; size: number; }
export interface Index { at: number; dataEnd: number; snaps: SnapInfo[]; levels: Record<string, number>; }
export interface Snap { F?: number; id: string; cutoff: number; trainEnd: number; long: any; short: any; th: Record<string, Record<string, number>>; imp: number[]; final: boolean; }
let idxP: Promise<Index> | null = null;
const snapP: Record<string, Promise<Snap>> = {};
export function index(): Promise<Index> { return idxP ??= fetch(`${BASE}models/index.json`).then(r => r.json()); }
export function snap(id: string): Promise<Snap> {
  return snapP[id] ??= fetch(`${BASE}models/snap_${id}.json`).then(r => r.json()).then((s: Snap) => { prepare(s.long); prepare(s.short); return s; });
}
/** Der neueste KI-Stand */
export async function current(): Promise<Snap> { const ix = await index(); return snap(ix.snaps[ix.snaps.length - 1].id); }
/** Der KI-Stand, den es zum Zeitpunkt t schon gab (für ehrliche Backtests) */
export async function snapAt(t: number): Promise<SnapInfo | null> {
  const ix = await index(); let best: SnapInfo | null = null;
  for (const s of ix.snaps) if (s.cutoff <= t) best = s;
  return best;
}

export interface Signal {
  mkt: string; tf: string; t: number; side: 1 | -1; q: number; pl: number; ps: number; price: number; atr: number;
  sl: number; tp1: number; trail: number; hold: number; pass: boolean; thr: number; reasons: string[]; snap: string; buzz?: { n24: number; att: number; ton: number }; news?: { score: number; n: number; block?: string; note?: string };
}
export const LEVEL_TXT: Record<string, string> = { vorsichtig: 'Vorsichtig (wenige, starke Signale)', normal: 'Normal', aktiv: 'Aktiv (mehr Trades, schwächere Signale)' };

const pct = (x: number) => (x * 100).toFixed(1).replace('.', ',') + ' %';
const n1 = (x: number) => x.toFixed(1).replace('.', ',');
/** Ein Merkmal in einen verständlichen Satz übersetzen */
export function describe(f: number, x: number): string {
  const up = x > 0;
  switch (f) {
    case 0: case 1: case 2: case 3: case 4: case 5: case 6: {
      const k = [1, 3, 6, 12, 24, 48, 96][f]; return `Bewegung der letzten ${k} Kerze${k > 1 ? 'n' : ''}: ${up ? '+' : ''}${n1(x)} ATR`; }
    case 7: return `Schwankungsbreite: ${n1(Math.exp(x))} % je Kerze`;
    case 8: return x > 1.2 ? 'Die Schwankung nimmt gerade zu' : x < 0.8 ? 'Der Markt ist gerade ruhiger als sonst' : 'Normale Schwankung';
    case 9: return `Letzte Kerze war ${n1(x)}-mal so groß wie üblich`;
    case 10: return `Kurs ${n1(Math.abs(x))} ATR ${up ? 'über' : 'unter'} dem EMA 20`;
    case 11: return `Kurs ${n1(Math.abs(x))} ATR ${up ? 'über' : 'unter'} dem EMA 50`;
    case 12: return `Kurs ${n1(Math.abs(x))} ATR ${up ? 'über' : 'unter'} dem EMA 200 (${up ? 'langfristiger Aufwärtstrend' : 'langfristiger Abwärtstrend'})`;
    case 13: return up ? 'Kurzer Trend zeigt nach oben (EMA 20 > EMA 50)' : 'Kurzer Trend zeigt nach unten (EMA 20 < EMA 50)';
    case 14: return up ? 'Großer Trend aufwärts (EMA 50 > EMA 200)' : 'Großer Trend abwärts (EMA 50 < EMA 200)';
    case 15: return up ? 'EMA 50 steigt' : 'EMA 50 fällt';
    case 16: return `RSI 14 bei ${Math.round(x * 100)}${x > 0.7 ? ' (überkauft)' : x < 0.3 ? ' (überverkauft)' : ''}`;
    case 17: return `Kurzfrist-RSI bei ${Math.round(x * 100)}`;
    case 18: return up ? 'MACD-Histogramm positiv (Momentum dreht hoch)' : 'MACD-Histogramm negativ (Momentum schwächer)';
    case 19: return `Stochastik bei ${Math.round(x * 100)} %`;
    case 20: return `Kurs bei ${Math.round(x * 100)} % seiner 100-Kerzen-Spanne`;
    case 21: return x > 0 ? `Ausbruch über das 20-Kerzen-Hoch (+${n1(x)} ATR)` : `${n1(-x)} ATR unter dem 20-Kerzen-Hoch`;
    case 22: return x < 0 ? `Bruch unter das 20-Kerzen-Tief (${n1(x)} ATR)` : `${n1(x)} ATR über dem 20-Kerzen-Tief`;
    case 23: return x > 0.9 ? 'Kurs am oberen Bollinger-Band' : x < -0.9 ? 'Kurs am unteren Bollinger-Band' : `Bollinger %B ${n1(x)}`;
    case 24: return `Bollinger-Bänder ${x < 3 ? 'eng (Ruhe vor einer Bewegung?)' : 'weit'}`;
    case 25: return up ? 'Letzte Kerze grün mit kräftigem Körper' : 'Letzte Kerze rot mit kräftigem Körper';
    case 26: return 'Langer oberer Docht (Verkäufer drücken)';
    case 27: return 'Langer unterer Docht (Käufer fangen ab)';
    case 29: return `Kurslücke zur Eröffnung: ${n1(x)} ATR`;
    case 30: return x > 0 ? `Volumen über dem Schnitt (+${pct(Math.exp(x) - 1)})` : 'Volumen unter dem Schnitt';
    case 31: return x > 0 ? 'Volumen steigt in den letzten Kerzen' : 'Volumen nimmt ab';
    case 32: return x > 0 ? 'Käufer sind aggressiver als Verkäufer' : 'Verkäufer sind aggressiver als Käufer';
    case 34: return `${n1(x)} ATR unter dem 100-Kerzen-Hoch`;
    case 35: return `${Math.abs(x)} Kerzen in Folge ${x > 0 ? 'gestiegen' : 'gefallen'}`;
    case 36: return `Trendstärke (ADX) ${Math.round(x * 100)}${x > 0.25 ? ' – klarer Trend' : ' – eher Seitwärtsphase'}`;
    case 37: return up ? 'Käuferdruck überwiegt (DI+ > DI−)' : 'Verkäuferdruck überwiegt (DI− > DI+)';
    case 38: case 39: return 'Tageszeit (typisches Verhalten zu dieser Uhrzeit)';
    case 40: case 41: return 'Wochentag (typisches Verhalten an diesem Tag)';
    default: return `${NAMES[f]}: ${n1(x)}`;
  }
}

/** Arrays für die Merkmale aus Kerzen bauen (nur abgeschlossene Kerzen übergeben!) */
export function arrays(cs: Candle[], m: Market) {
  const n = cs.length, A = { o: new Float64Array(n), h: new Float64Array(n), l: new Float64Array(n), c: new Float64Array(n), v: new Float64Array(n), tb: new Float64Array(n), t: new Float64Array(n) };
  cs.forEach((k, i) => { A.o[i] = k.o; A.h[i] = k.h; A.l[i] = k.l; A.c[i] = k.c; A.v[i] = m.cls === 'fx' ? 0 : k.v; A.tb[i] = m.cls === 'crypto' ? k.tb : NaN; A.t[i] = k.t; });
  return A;
}
export const thrOf = (s: Snap, lv: string, cls: string, tf: string) => s.th[lv]?.[`${cls}|${tf}`] ?? s.th[lv]?.['*'] ?? 9;

/** Markt analysieren. Benutzt nur abgeschlossene Kerzen. */
export async function analyze(id: string, tf: string, level = get().juno.level, useNews = get().juno.news): Promise<Signal | null> {
  const m = BY_ID[id]; if (!m) return null;
  const sec = TF_SEC[tf], now = Date.now() / 1000;
  let cs = await recent(m, tf, WARM + 160);
  cs = cs.filter(c => c.t + sec <= now + 1);
  if (cs.length < WARM + 20) return null;
  const s = await current(), A = arrays(cs, m);
  const X = features(A.o, A.h, A.l, A.c, A.v, A.tb, A.t, sec, m.cls), i = cs.length - 1;
  // Nachrichten-Merkmale (falls dieser KI-Stand mit Nachrichten trainiert wurde): nur Stunden, die bis Kerzenschluss veröffentlicht waren
  const W = s.F || F, cutoff = cs[i].t + sec;
  const g = W > F ? await gdn.gridFor(cutoff - 3600, cutoff).catch(() => null) : null;
  const R = gdn.rowFor(X, i, W, g, id, m.cls, cutoff);
  const pl = predict(s.long, R, 0, W), ps = predict(s.short, R, 0, W), side: 1 | -1 = pl >= ps ? 1 : -1, q = Math.max(pl, ps);
  // ATR wie im Kern
  const a = atr(A.h, A.l, A.c)[i];
  const px = (await price(id).catch(() => cs[i].c)) || cs[i].c, d = MGMT.sl * a;
  const thr = thrOf(s, level, m.cls, tf);
  const ex = explain(side > 0 ? s.long : s.short, R, 0, W);
  const order = [...ex.keys()].sort((x, y) => Math.abs(ex[y]) - Math.abs(ex[x]));
  const reasons = order.filter(f => ex[f] > 0 && f < 42).slice(0, 4).map(f => describe(f, X[i * F + f]));
  const contra = order.filter(f => ex[f] < 0 && f < 42).slice(0, 2).map(f => 'Dagegen spricht: ' + describe(f, X[i * F + f]));
  const sig: Signal = { mkt: id, tf, t: cs[i].t + sec, side, q, pl, ps, price: px, atr: a, sl: px - side * d, tp1: px + side * MGMT.tp1 * d, trail: MGMT.trail * d,
    hold: HOLD[sec] * sec, pass: q >= thr, thr, reasons: [...reasons, ...contra], snap: s.id };
  if (useNews) {
    const items = await news.latest(), md = news.mood(items, id, now, 12), shock = news.macroShock(items, now);
    sig.news = { score: md.score, n: md.n };
    if (md.n >= 2 && side * md.score <= -0.3) sig.news.block = `Die Nachrichtenlage (${md.n} Meldungen) spricht klar gegen ${side > 0 ? 'Long' : 'Short'}.`;
    else if (shock && m.cls !== 'crypto') sig.news.block = `Gerade kamen wichtige Wirtschaftsdaten („${shock.title.slice(0, 70)}…“) – Juno wartet ab.`;
    else if (md.n >= 2 && side * md.score >= 0.3) sig.news.note = `Die Nachrichtenlage (${md.n} Meldungen) stützt die Richtung.`;
    else if (md.n) sig.news.note = `${md.n} Meldung${md.n > 1 ? 'en' : ''} in den letzten 12 Std., Stimmung ${md.score > 0.1 ? 'eher positiv' : md.score < -0.1 ? 'eher negativ' : 'neutral'}.`;
  }
  // Nachrichten-Aufmerksamkeit (GDELT) – nur zur Information, fließt nicht in die Prognose ein
  if (useNews) {
    const gg = g || await gdn.gridFor(cutoff - 3600, cutoff).catch(() => null);
    const v = newsVec(gg, topicOf(id), groupOf(m.cls), cutoff, new Float64Array(NF), 0);
    if (v[0] !== NO_NEWS) {
      const n24 = Math.round(Math.expm1(v[1])), att = v[2], ton = v[5];
      sig.buzz = { n24, att, ton };
      const t = att > 0.7 ? `Über ${m.name} wird gerade deutlich mehr berichtet als sonst (${n24} Artikel in 24 Std.)` : att < -0.7 ? `Um ${m.name} ist es in den Nachrichten gerade ruhiger als sonst` : '';
      if (t) { sig.news ??= { score: 0, n: 0 }; sig.news.note = (sig.news.note ? sig.news.note + ' ' : '') + t + (Math.abs(ton) > 1 && n24 >= 3 ? `, der Ton ist ${ton > 0 ? 'freundlicher' : 'düsterer'} als üblich.` : '.') + ' Mehr Aufmerksamkeit heißt oft größere Schwankungen.'; }
    }
  }
  return sig;
}

// ---------- Ausführung ----------
export function sizeFor(sig: Signal, st: State, riskPct = st.juno.risk) {
  const eq = equity(st), d = Math.abs(sig.price - sig.sl); if (!(d > 0)) return null;
  let qty = eq * riskPct / 100 / d, notional = qty * sig.price;
  const maxLev = Math.min(st.juno.maxLev, BY_ID[sig.mkt].cls === 'fx' ? 50 : BY_ID[sig.mkt].cls === 'crypto' ? 20 : 10);
  let lev = Math.max(1, Math.ceil(notional / (0.15 * eq)));
  if (lev > maxLev) { lev = maxLev; qty = 0.15 * eq * lev / sig.price; notional = qty * sig.price; }
  return { qty, lev, margin: notional / lev, risk: qty * d };
}
const todayLoss = (st: State) => { const d0 = new Date(); d0.setHours(0, 0, 0, 0); return -st.history.filter(h => h.t1 * 1000 >= d0.getTime() && h.by === 'juno').reduce((a, h) => a + h.pnl, 0); };
export function canTrade(sig: Signal, st: State): string | null {
  if (!st.juno.on) return 'Juno ist pausiert.';
  if (st.juno.mode === 'berater') return 'Berater-Modus: Juno gibt nur Empfehlungen.';
  if (st.positions.some(p => p.mkt === sig.mkt) || st.orders.some(o => o.mkt === sig.mkt)) return 'Für diesen Markt ist schon eine Position offen.';
  const mine = st.positions.filter(p => p.by === 'juno').length;
  if (mine >= st.juno.maxPos) return `Maximal ${st.juno.maxPos} Juno-Positionen gleichzeitig erreicht.`;
  const cr = st.positions.filter(p => p.by === 'juno' && BY_ID[p.mkt]?.cls === 'crypto').length;
  if (BY_ID[sig.mkt].cls === 'crypto' && cr >= 3) return 'Schon 3 Krypto-Positionen offen (Klumpenrisiko).';
  if (todayLoss(st) >= equity(st) * st.juno.maxDayLoss / 100) return `Tagesverlust-Grenze (${st.juno.maxDayLoss} %) erreicht – Juno pausiert bis morgen.`;
  if (sig.news?.block) return sig.news.block;
  return null;
}
export function execute(sig: Signal, by: 'juno' | 'du' = 'juno'): string | null {
  const st = get(), sz = sizeFor(sig, st); if (!sz) return 'Positionsgröße nicht berechenbar.';
  return placeOrder({ mkt: sig.mkt, side: sig.side, qty: sz.qty, lev: sz.lev, sl: sig.sl, tps: [{ px: sig.tp1, pct: 50 }], be: { trigger: sig.tp1 },
    trail: { dist: sig.trail, after: sig.tp1 }, exp: Date.now() / 1000 + sig.hold, by, note: `Juno-Signal ${sig.tf}, erwartet ${sig.q >= 0 ? '+' : ''}${sig.q.toFixed(2)} R` }, sig.price);
}
export function recFrom(sig: Signal, status: Rec['status']): Rec {
  return { id: uid(), mkt: sig.mkt, tf: sig.tf, t: Date.now() / 1000, side: sig.side, q: sig.q, entry: sig.price, sl: sig.sl, tp1: sig.tp1, trail: sig.trail, hold: sig.hold,
    reasons: sig.reasons, news: sig.news?.block || sig.news?.note, status, level: get().juno.level };
}

// ---------- Laufender Scanner ----------
export const live = { busy: false, lastRun: 0, lastSig: null as Signal | null, err: '' };
const liveL = new Set<() => void>();
export function onLive(f: () => void) { liveL.add(f); return () => liveL.delete(f); }
const ping = () => liveL.forEach(f => f());
export async function scan(force = false) {
  const st = get(); if (!st.juno.on || live.busy) return;
  live.busy = true; ping();
  const now = Date.now() / 1000, jobs: [string, string][] = [];
  for (const mk of st.juno.markets) for (const tf of st.juno.tfs) {
    if (!BY_ID[mk]) continue; if (tf === '15m' && BY_ID[mk].cls !== 'crypto') continue;
    const sec = TF_SEC[tf], closed = Math.floor(now / sec) * sec;
    if (force || (st.juno.lastScan[mk + '|' + tf] || 0) < closed) jobs.push([mk, tf]);
  }
  try {
    for (let k = 0; k < jobs.length; k += 4) {
      const part = await Promise.all(jobs.slice(k, k + 4).map(([mk, tf]) => analyze(mk, tf).catch(() => null)));
      for (const sig of part) {
        if (!sig) continue;
        set(s => { s.juno.lastScan[sig.mkt + '|' + sig.tf] = Math.floor(now / TF_SEC[sig.tf]) * TF_SEC[sig.tf]; }, true);
        if (!sig.pass) continue;
        live.lastSig = sig;
        const s0 = get();
        if (s0.recs.some(r => r.mkt === sig.mkt && r.tf === sig.tf && r.side === sig.side && now - r.t < TF_SEC[sig.tf])) continue;
        const why = canTrade(sig, s0);
        if (!why) {
          const err = execute(sig);
          set(s => { s.recs.unshift(recFrom(sig, err ? 'neu' : 'ausgeführt')); s.recs = s.recs.slice(0, 200);
            s.chat.push({ id: uid(), from: 'juno', t: Date.now() / 1000, text: err ? `Signal bei ${sig.mkt}, aber: ${err}` : `Ich habe ${sig.side > 0 ? 'Long' : 'Short'} ${sig.mkt} eröffnet (${sig.tf}). Gründe: ${sig.reasons.slice(0, 2).join('; ')}.`, card: { rec: sig.mkt } });
            addLog(s, `Juno-Signal ${sig.mkt} ${sig.tf} ${sig.side > 0 ? 'Long' : 'Short'}`); });
        } else {
          set(s => { s.recs.unshift(recFrom(sig, 'neu')); s.recs = s.recs.slice(0, 200);
            if (s.juno.mode !== 'berater') addLog(s, `Juno: ${sig.mkt} nicht gehandelt – ${why}`);
            s.chat.push({ id: uid(), from: 'juno', t: Date.now() / 1000, text: `Neue Empfehlung: ${sig.side > 0 ? 'Long' : 'Short'} ${sig.mkt} (${sig.tf}), erwartet ${sig.q >= 0 ? '+' : ''}${sig.q.toFixed(2)} R.${s.juno.mode !== 'berater' ? ' Nicht automatisch gehandelt: ' + why : ''}` }); });
        }
      }
    }
    live.err = '';
  } catch (e: any) { live.err = e?.message || String(e); }
  live.busy = false; live.lastRun = Date.now(); ping();
  // alte Empfehlungen ablaufen lassen
  set(s => { for (const r of s.recs) if (r.status === 'neu' && Date.now() / 1000 - r.t > Math.min(r.hold / 4, 86400)) r.status = 'abgelaufen'; }, true);
}
let timer: any = 0;
export function startJuno() { if (timer) return; setTimeout(() => scan(), 4000); timer = setInterval(() => scan(), 120000); }
