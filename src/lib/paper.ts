// Paper-Trading-Engine: Orders, Positionen, Stop-Loss, Take-Profit (auch gestaffelt), Break-even, Trailing-Stop, Zeitlimit, Liquidation.
import { get, set, uid, addLog, Position, Order, Side, State, TpLevel } from './store';
import { BY_ID, MAX_LEV } from './markets';
import { watch, last, candles } from './data';

export const FEE = (mkt: string) => BY_ID[mkt]?.cls === 'fx' ? 0.0001 : 0.0005;   // je Seite
export const fmtSide = (s: Side) => s > 0 ? 'Long' : 'Short';

export function upnl(p: Position, px: number) { return p.side * (px - p.entry) * p.qty; }
export function equity(s: State = get()) {
  let e = s.cash;
  for (const p of s.positions) { const px = last[p.mkt]?.p ?? p.entry; e += p.margin + upnl(p, px); }
  for (const o of s.orders) e += o.qty * o.px / o.lev;     // reservierte Marge zählt mit
  return e;
}
export function liqPrice(p: { side: Side; entry: number; lev: number }) { return p.entry * (1 - p.side * 0.9 / p.lev); }

export interface OpenArgs {
  mkt: string; side: Side; qty: number; lev: number; type?: 'market' | 'limit' | 'stop'; px?: number;
  sl?: number; tps?: TpLevel[]; be?: Position['be']; trail?: Position['trail']; by?: 'du' | 'juno'; note?: string; exp?: number;
}
/** Order aufgeben. Marktorder wird sofort zum aktuellen Preis ausgeführt. Liefert Fehlermeldung oder null. */
const fin = (x: any) => typeof x === 'number' && isFinite(x);
/** Prüft Stop, Ziele und Trailing auf sinnvolle Werte (verhindert z. B. negative Teilgewinne, die Spielgeld erzeugen würden). */
export function checkRisk(r: { sl?: number; tps?: TpLevel[]; trail?: Position['trail']; be?: Position['be'] }): string | null {
  if (r.sl !== undefined && r.sl !== null && !(fin(r.sl) && r.sl > 0)) return 'Ungültiger Stop-Loss.';
  const tps = r.tps || [];
  if (tps.length > 3) return 'Höchstens 3 Take-Profit-Ziele.';
  for (const t of tps) if (!(fin(t.px) && t.px > 0 && fin(t.pct) && t.pct > 0 && t.pct <= 100)) return 'Ungültiges Take-Profit-Ziel (Preis > 0, Anteil 1–100 %).';
  if (tps.filter(t => !t.done).reduce((a, t) => a + t.pct, 0) > 100.0001) return 'Die Take-Profit-Anteile ergeben zusammen mehr als 100 %.';
  if (r.trail && !(fin(r.trail.dist) && r.trail.dist > 0 && (r.trail.after === undefined || (fin(r.trail.after) && r.trail.after > 0)))) return 'Ungültiger Trailing-Stop.';
  if (r.be && !(fin(r.be.trigger) && r.be.trigger > 0)) return 'Ungültiger Break-even-Auslöser.';
  return null;
}
export function placeOrder(a: OpenArgs, mktPrice?: number): string | null {
  const s = get(), px = a.type && a.type !== 'market' ? a.px! : (mktPrice ?? last[a.mkt]?.p);
  const m = BY_ID[a.mkt]; if (!m) return 'Unbekannter Markt.';
  if (a.side !== 1 && a.side !== -1) return 'Ungültige Richtung.';
  if (a.type && !['market', 'limit', 'stop'].includes(a.type)) return 'Ungültige Orderart.';
  if (!(fin(px) && px > 0)) return 'Kein aktueller Preis – bitte kurz warten.';
  if (!(fin(a.qty) && a.qty > 0)) return 'Menge muss größer als 0 sein.';
  if (!(fin(a.lev) && a.lev >= 1 && a.lev <= MAX_LEV[m.cls])) return `Hebel muss zwischen 1x und ${MAX_LEV[m.cls]}x liegen.`;
  const live = last[a.mkt]?.p;
  if (a.type && a.type !== 'market' && live && (px > live * 3 || px < live / 3)) return 'Der Order-Preis ist zu weit vom aktuellen Kurs entfernt.';
  const bad = checkRisk(a); if (bad) return bad;
  const margin = a.qty * px / a.lev, fee = a.qty * px * FEE(a.mkt);
  if (margin + fee > s.cash + 1e-9) return `Nicht genug freies Guthaben (benötigt ${margin.toFixed(2)} $ Marge).`;
  if (a.sl && (a.side > 0 ? a.sl >= px : a.sl <= px)) return 'Der Stop-Loss liegt auf der falschen Seite des Einstiegs.';
  for (const t of a.tps || []) if (a.side > 0 ? t.px <= px : t.px >= px) return 'Ein Take-Profit liegt auf der falschen Seite des Einstiegs.';
  if (!a.type || a.type === 'market') { set(st => { openPos(st, a, px); }); return null; }
  set(st => {
    st.cash -= margin;
    st.orders.push({ id: uid(), mkt: a.mkt, side: a.side, type: a.type as any, px, qty: a.qty, lev: a.lev, t: Date.now() / 1000, sl: a.sl, tps: a.tps || [], be: a.be, trail: a.trail, by: a.by || 'du', note: a.note, exp: a.exp });
    addLog(st, `${a.by === 'juno' ? 'Juno' : 'Du'}: ${a.type === 'limit' ? 'Limit' : 'Stop'}-Order ${fmtSide(a.side)} ${a.mkt} @ ${px}`);
  });
  ensureWatch(); return null;
}
function openPos(st: State, a: OpenArgs, px: number) {
  const margin = a.qty * px / a.lev, fee = a.qty * px * FEE(a.mkt);
  st.cash -= margin + fee;
  st.positions.push({ id: uid(), mkt: a.mkt, side: a.side, qty: a.qty, qty0: a.qty, entry: px, lev: a.lev, margin, t: Date.now() / 1000, sl: a.sl, tps: (a.tps || []).map(t => ({ ...t })),
    be: a.be, trail: a.trail, exp: a.exp, by: a.by || 'du', note: a.note, realized: 0, fees: fee });
  addLog(st, `${a.by === 'juno' ? 'Juno' : 'Du'}: ${fmtSide(a.side)} ${a.mkt} eröffnet @ ${px}`);
  setTimeout(ensureWatch, 0);
}
export function cancelOrder(id: string) {
  set(st => { const o = st.orders.find(x => x.id === id); if (!o) return; st.cash += o.qty * o.px / o.lev; st.orders = st.orders.filter(x => x.id !== id); addLog(st, `Order ${o.mkt} gestrichen`); });
}
/** Position (teilweise) schließen. frac 0..1 */
function closeIn(st: State, p: Position, px: number, frac: number, why: string, t = Date.now() / 1000) {
  frac = Math.max(0, Math.min(1, frac)); if (!frac) return;
  const q = Math.min(p.qty, p.qty * frac), pnl = p.side * (px - p.entry) * q, fee = q * px * FEE(p.mkt), mfree = p.margin * (q / p.qty);
  st.cash += mfree + pnl - fee; p.margin -= mfree; p.qty -= q; p.realized += pnl - fee; p.fees += fee;
  const done = p.qty <= p.qty0 * 1e-6;
  if (done) st.positions = st.positions.filter(x => x.id !== p.id);
  st.history.unshift({ id: uid(), mkt: p.mkt, side: p.side, qty: q, entry: p.entry, exit: px, pnl: pnl - fee - q * p.entry * FEE(p.mkt), t0: p.t, t1: t, why, by: p.by, lev: p.lev, note: p.note });
  st.history = st.history.slice(0, 1000);
  addLog(st, `${p.mkt} ${fmtSide(p.side)}: ${why} @ ${+px.toPrecision(6)} (${pnl - fee >= 0 ? '+' : ''}${(pnl - fee).toFixed(2)} $)`);
}
export function closePosition(id: string, frac = 1, why = 'Manuell geschlossen') {
  if (!(frac > 0)) return; frac = Math.min(1, frac);
  const s = get(), p = s.positions.find(x => x.id === id); if (!p) return;
  const px = last[p.mkt]?.p; if (!px) return;
  set(st => { const q = st.positions.find(x => x.id === id); if (q) closeIn(st, q, px, frac, why); });
}
/** Nur Stop, Ziele, Break-even und Trailing dürfen nachträglich geändert werden – Menge, Einstieg, Marge usw. nie. */
export function modifyPosition(id: string, ch: Pick<Partial<Position>, 'sl' | 'tps' | 'trail' | 'be'>): string | null {
  const bad = checkRisk(ch); if (bad) return bad;
  set(st => { const p = st.positions.find(x => x.id === id); if (!p) return; if ('sl' in ch) p.sl = ch.sl; if ('tps' in ch) p.tps = (ch.tps || []).map(t => ({ px: t.px, pct: t.pct, done: !!t.done })); if ('trail' in ch) p.trail = ch.trail ? { ...ch.trail } : undefined; if ('be' in ch) p.be = ch.be ? { ...ch.be } : undefined; });
  return null;
}

/** Einen Preisschritt verarbeiten. hi/lo = Spanne seit dem letzten Schritt (bei Kerzen), t = Zeit. Gibt true zurück wenn sich etwas geändert hat. */
function step(st: State, mkt: string, px: number, hi = px, lo = px, op = px, t = Date.now() / 1000): boolean {
  let ch = false;
  for (const o of st.orders.filter(x => x.mkt === mkt)) {
    if (o.exp && t > o.exp) { st.cash += o.qty * o.px / o.lev; st.orders = st.orders.filter(x => x.id !== o.id); addLog(st, `Order ${o.mkt} abgelaufen`); ch = true; continue; }
    const hit = o.type === 'limit' ? (o.side > 0 ? lo <= o.px : hi >= o.px) : (o.side > 0 ? hi >= o.px : lo <= o.px);
    if (!hit) continue;
    const fill = o.type === 'limit' ? (o.side > 0 ? Math.min(op, o.px) : Math.max(op, o.px)) : (o.side > 0 ? Math.max(op, o.px) : Math.min(op, o.px));
    st.cash += o.qty * o.px / o.lev; st.orders = st.orders.filter(x => x.id !== o.id);
    openPos(st, { ...o, type: 'market' }, fill); st.positions[st.positions.length - 1].t = t; ch = true;
  }
  for (const p of st.positions.filter(x => x.mkt === mkt)) {
    const liq = liqPrice(p);
    // 1) Stop / Liquidation (vorsichtig zuerst)
    if (p.side > 0 ? lo <= liq : hi >= liq) { closeIn(st, p, liq, 1, 'Liquidiert', t); ch = true; continue; }
    if (p.sl && (p.side > 0 ? lo <= p.sl : hi >= p.sl)) {
      const fill = p.side > 0 ? Math.min(op, p.sl) : Math.max(op, p.sl);
      const why = p.trail?.on && p.side * (p.sl - p.entry) > 0 ? 'Trailing-Stop' : p.be?.done && Math.abs(p.sl - p.entry) < p.entry * 1e-9 ? 'Break-even-Stop' : 'Stop-Loss';
      closeIn(st, p, fill, 1, why, t); ch = true; continue;
    }
    // 2) Take-Profits
    for (const tp of p.tps) {
      if (tp.done || !(p.side > 0 ? hi >= tp.px : lo <= tp.px)) continue;
      tp.done = true; const rest = p.tps.filter(x => !x.done).reduce((a, x) => a + x.pct, 0);
      const frac = rest <= 0 ? 1 : tp.pct / (tp.pct + rest);
      closeIn(st, p, p.side > 0 ? Math.max(op, tp.px) : Math.min(op, tp.px), frac, rest <= 0 ? 'Take-Profit' : `Teilgewinn (${tp.pct} %)`, t); ch = true;
      if (!st.positions.includes(p)) break;
    }
    if (!st.positions.includes(p)) continue;
    // 3) Break-even
    if (p.be && !p.be.done && (p.side > 0 ? hi >= p.be.trigger : lo <= p.be.trigger)) {
      p.be.done = true; if (!p.sl || p.side * (p.entry - p.sl) > 0) p.sl = p.entry; ch = true; addLog(st, `${p.mkt}: Stop auf Einstand gezogen`);
    }
    // 4) Trailing-Stop (ggf. erst ab einem Kurs aktiv)
    if (p.trail) {
      const tr = p.trail;
      if (!tr.on && (!tr.after || (p.side > 0 ? hi >= tr.after : lo <= tr.after))) { tr.on = true; tr.ext = p.side > 0 ? hi : lo; ch = true; }
      if (tr.on) {
        const ext = p.side > 0 ? Math.max(tr.ext ?? hi, hi) : Math.min(tr.ext ?? lo, lo);
        if (ext !== tr.ext) { tr.ext = ext; ch = true; }
        const ns = ext - p.side * tr.dist;
        if (!p.sl || p.side * (ns - p.sl) > 0) { p.sl = ns; ch = true; }
      }
    }
    // 5) Zeitlimit
    if (p.exp && t >= p.exp) { closeIn(st, p, px, 1, 'Zeitlimit', t); ch = true; }
  }
  return ch;
}
export function onPrice(mkt: string, px: number) {
  const s = get();
  if (!s.positions.some(p => p.mkt === mkt) && !s.orders.some(o => o.mkt === mkt)) return;
  // Erst prüfen, ob überhaupt etwas passiert (ohne Kopie), dann übernehmen
  const probe = { cash: s.cash, history: [], log: [], positions: structuredClone(s.positions.filter(p => p.mkt === mkt)), orders: structuredClone(s.orders.filter(o => o.mkt === mkt)) } as any;
  if (step(probe, mkt, px)) set(st => { step(st, mkt, px); });
}
/** Beim Öffnen der App: was ist seit dem letzten Besuch passiert? Spielt 1-Minuten-Kerzen nach. */
export async function catchUp() {
  const s = get(), since = s.lastSeen, now = Date.now() / 1000;
  const mkts = [...new Set([...s.positions.map(p => p.mkt), ...s.orders.map(o => o.mkt)])];
  if (!mkts.length || now - since < 90) { set(st => { st.lastSeen = now; }, true); return 0; }
  let n = 0;
  for (const m of mkts) {
    const tf = now - since > 6 * 86400 ? '15m' : '1m';
    let cs: any[] = [];
    try { cs = await candles(BY_ID[m], tf, since, now); } catch { continue; }
    set(st => { for (const c of cs) if (step(st, m, c.c, c.h, c.l, c.o, c.t + 60)) n++; });
  }
  set(st => { st.lastSeen = now; if (n) addLog(st, `Nachgeholt: ${n} Ereignisse während du weg warst`); });
  return n;
}
let unsubs: Record<string, () => void> = {};
export function ensureWatch() {
  const s = get(), need = new Set([...s.positions.map(p => p.mkt), ...s.orders.map(o => o.mkt)]);
  for (const m of need) if (!unsubs[m]) unsubs[m] = watch(m, px => onPrice(m, px));
  for (const m of Object.keys(unsubs)) if (!need.has(m)) { unsubs[m](); delete unsubs[m]; }
}
setInterval(() => { const s = get(); if (s.positions.length || s.orders.length) set(st => { st.lastSeen = Date.now() / 1000; }, true); }, 30000);
/** Equity-Verlauf einmal pro Stunde notieren */
setInterval(() => { const e = equity(); set(st => { const t = Math.floor(Date.now() / 3600000) * 3600; if (!st.equity.length || st.equity[st.equity.length - 1][0] !== t) st.equity.push([t, e]); st.equity = st.equity.slice(-3000); }, true); }, 60000);
