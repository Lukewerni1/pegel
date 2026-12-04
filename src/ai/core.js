// Juno – Kern der Chart-KI. Wird vom Browser UND vom Training (Node) benutzt, damit beide exakt gleich rechnen.
// Keine Abhängigkeiten, reines JavaScript (ES-Modul).

export const WARM = 220;                                   // so viele Kerzen braucht Juno vor der ersten Einschätzung
export const TF_SEC = { '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };
export const CLASSES = ['crypto', 'stock', 'cmd', 'fx'];
// Gebühr + Schlupf je Seite (Anteil am Kurs) – bewusst etwas pessimistisch
export const COST = { crypto: 0.0006, stock: 0.0006, cmd: 0.0006, fx: 0.0002 };
// Juno-Standard-Management: Stop 1,5 ATR, bei +1R die Hälfte schließen und Stop auf Einstand, Rest mit 1,2R Abstand nachziehen
export const MGMT = { sl: 1.5, tp1: 1.0, part: 0.5, trail: 1.2 };
export const HOLD = { 900: 64, 3600: 48, 14400: 30, 86400: 20 };   // maximale Haltedauer in Kerzen

export const NAMES = [
  'Rendite 1 Kerze', 'Rendite 3 Kerzen', 'Rendite 6 Kerzen', 'Rendite 12 Kerzen', 'Rendite 24 Kerzen', 'Rendite 48 Kerzen', 'Rendite 96 Kerzen',
  'Schwankung (ATR %)', 'Schwankung kurz/lang', 'Kerzenspanne/ATR',
  'Abstand EMA 20', 'Abstand EMA 50', 'Abstand EMA 200', 'EMA 20 vs 50', 'EMA 50 vs 200', 'Steigung EMA 50',
  'RSI 14', 'RSI 4', 'MACD-Histogramm', 'Stochastik 14', 'Lage in 100-Kerzen-Spanne',
  'Ausbruch 20-Hoch', 'Ausbruch 20-Tief', 'Bollinger %B', 'Bollinger-Breite',
  'Kerzenkörper', 'Oberer Docht', 'Unterer Docht', 'Körper Vorkerze', 'Kurslücke',
  'Volumen relativ', 'Volumen 5/50', 'Käuferdruck', 'Käuferdruck bekannt',
  'Abstand 100-Hoch', 'Serie Plus/Minus', 'ADX (Trendstärke)', 'Richtungsdruck (DI)',
  'Tageszeit sin', 'Tageszeit cos', 'Wochentag sin', 'Wochentag cos', 'Zeiteinheit',
  'Klasse Krypto', 'Klasse Aktie', 'Klasse Rohstoff/Index', 'Klasse Forex'];
export const F = NAMES.length;

function ema(x, p) { const n = x.length, o = new Float64Array(n), a = 2 / (p + 1); o[0] = x[0]; for (let i = 1; i < n; i++) o[i] = o[i - 1] + a * (x[i] - o[i - 1]); return o; }
function rma(x, p) { const n = x.length, o = new Float64Array(n); let s = 0; for (let i = 0; i < n; i++) { if (i < p) { s += x[i]; o[i] = s / (i + 1); } else o[i] = o[i - 1] + (x[i] - o[i - 1]) / p; } return o; }
function sma(x, p) { const n = x.length, o = new Float64Array(n); let s = 0; for (let i = 0; i < n; i++) { s += x[i]; if (i >= p) s -= x[i - p]; o[i] = s / Math.min(i + 1, p); } return o; }
function sd(x, p) { const n = x.length, o = new Float64Array(n); let s = 0, q = 0; for (let i = 0; i < n; i++) { s += x[i]; q += x[i] * x[i]; if (i >= p) { s -= x[i - p]; q -= x[i - p] * x[i - p]; } const m = Math.min(i + 1, p), mu = s / m; o[i] = Math.sqrt(Math.max(0, q / m - mu * mu)); } return o; }
function hhv(x, p) { const n = x.length, o = new Float64Array(n), dq = []; for (let i = 0; i < n; i++) { while (dq.length && x[dq[dq.length - 1]] <= x[i]) dq.pop(); dq.push(i); if (dq[0] <= i - p) dq.shift(); o[i] = x[dq[0]]; } return o; }
function llv(x, p) { const n = x.length, o = new Float64Array(n), dq = []; for (let i = 0; i < n; i++) { while (dq.length && x[dq[dq.length - 1]] >= x[i]) dq.pop(); dq.push(i); if (dq[0] <= i - p) dq.shift(); o[i] = x[dq[0]]; } return o; }
export function rsi(c, p) { const n = c.length, o = new Float64Array(n).fill(50); let g = 0, l = 0;
  for (let i = 1; i < n; i++) { const d = c[i] - c[i - 1], up = d > 0 ? d : 0, dn = d < 0 ? -d : 0;
    if (i <= p) { g += up / p; l += dn / p; } else { g = (g * (p - 1) + up) / p; l = (l * (p - 1) + dn) / p; }
    if (i >= p) o[i] = l === 0 ? (g === 0 ? 50 : 100) : 100 - 100 / (1 + g / l); } return o; }
/** ATR 14 (Wilder) */
export function atr(h, l, c) { const n = c.length, tr = new Float64Array(n);
  for (let i = 0; i < n; i++) tr[i] = i ? Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])) : h[i] - l[i];
  return rma(tr, 14); }
const cl = (x, a) => x !== x ? 0 : x > a ? a : x < -a ? -a : x;

/**
 * Merkmale für jede Kerze. o,h,l,c,v: Kurse/Volumen, tb: Käufervolumen (NaN wenn unbekannt), t: Unix-Sekunden, tf: Sekunden, cls: Marktklasse.
 * Liefert Float32Array(n*F). Merkmale von Kerze i benutzen nur Kerzen <= i.
 */
export function features(o, h, l, c, v, tb, t, tf, cls) {
  const n = c.length, X = new Float32Array(n * F);
  const A = atr(h, l, c), e20 = ema(c, 20), e50 = ema(c, 50), e200 = ema(c, 200), e12 = ema(c, 12), e26 = ema(c, 26);
  const macd = new Float64Array(n); for (let i = 0; i < n; i++) macd[i] = e12[i] - e26[i];
  const sig = ema(macd, 9), r14 = rsi(c, 14), r4 = rsi(c, 4);
  const lr = new Float64Array(n); for (let i = 1; i < n; i++) lr[i] = Math.log(c[i] / c[i - 1]);
  const s24 = sd(lr, 24), s96 = sd(lr, 96), m20 = sma(c, 20), sd20 = sd(c, 20);
  const hh14 = hhv(h, 14), ll14 = llv(l, 14), hh20 = hhv(h, 20), ll20 = llv(l, 20), hh100 = hhv(h, 100), ll100 = llv(l, 100);
  const lv = new Float64Array(n); for (let i = 0; i < n; i++) lv[i] = Math.log1p(Math.max(0, v[i] || 0));
  const v20 = sma(lv, 20), v5 = sma(lv, 5), v50 = sma(lv, 50);
  const tbr = new Float64Array(n), hasTb = new Uint8Array(n);
  for (let i = 0; i < n; i++) { const ok = tb && tb[i] === tb[i] && v[i] > 0; tbr[i] = ok ? tb[i] / v[i] : 0.5; hasTb[i] = ok ? 1 : 0; }
  const tbs = sma(tbr, 5);
  // ADX
  const pdm = new Float64Array(n), mdm = new Float64Array(n), tr = new Float64Array(n);
  for (let i = 1; i < n; i++) { const up = h[i] - h[i - 1], dn = l[i - 1] - l[i]; pdm[i] = up > dn && up > 0 ? up : 0; mdm[i] = dn > up && dn > 0 ? dn : 0;
    tr[i] = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1])); }
  const trs = rma(tr, 14), ps = rma(pdm, 14), ms = rma(mdm, 14), dx = new Float64Array(n), pdi = new Float64Array(n), mdi = new Float64Array(n);
  for (let i = 0; i < n; i++) { pdi[i] = trs[i] > 0 ? 100 * ps[i] / trs[i] : 0; mdi[i] = trs[i] > 0 ? 100 * ms[i] / trs[i] : 0; const s = pdi[i] + mdi[i]; dx[i] = s > 0 ? 100 * Math.abs(pdi[i] - mdi[i]) / s : 0; }
  const adx = rma(dx, 14);
  let streak = 0; const ci = CLASSES.indexOf(cls), intraday = tf < 86400;
  for (let i = 0; i < n; i++) {
    const a = A[i] > 0 ? A[i] : Math.max(c[i] * 1e-4, 1e-12), ap = a / c[i], b = i * F, rg = h[i] - l[i] + a * 1e-6;
    const ret = k => i >= k ? cl(Math.log(c[i] / c[i - k]) / ap, 20) : 0;
    streak = i && c[i] > c[i - 1] ? Math.max(streak, 0) + 1 : i && c[i] < c[i - 1] ? Math.min(streak, 0) - 1 : 0;
    const x = [
      ret(1), ret(3), ret(6), ret(12), ret(24), ret(48), ret(96),
      cl(Math.log(ap * 100), 10), cl(s96[i] > 0 ? s24[i] / s96[i] : 1, 5), cl((h[i] - l[i]) / a, 10),
      cl((c[i] - e20[i]) / a, 15), cl((c[i] - e50[i]) / a, 25), cl((c[i] - e200[i]) / a, 50), cl((e20[i] - e50[i]) / a, 20), cl((e50[i] - e200[i]) / a, 40),
      i >= 10 ? cl((e50[i] - e50[i - 10]) / a, 10) : 0,
      r14[i] / 100, r4[i] / 100, cl((macd[i] - sig[i]) / a, 5),
      hh14[i] > ll14[i] ? (c[i] - ll14[i]) / (hh14[i] - ll14[i]) : 0.5, hh100[i] > ll100[i] ? (c[i] - ll100[i]) / (hh100[i] - ll100[i]) : 0.5,
      i ? cl((c[i] - hh20[i - 1]) / a, 10) : 0, i ? cl((c[i] - ll20[i - 1]) / a, 10) : 0,
      sd20[i] > 0 ? cl((c[i] - m20[i]) / (2 * sd20[i]), 4) : 0, cl(4 * sd20[i] / a, 20),
      (c[i] - o[i]) / rg, (h[i] - Math.max(o[i], c[i])) / rg, (Math.min(o[i], c[i]) - l[i]) / rg,
      i ? (c[i - 1] - o[i - 1]) / (h[i - 1] - l[i - 1] + a * 1e-6) : 0, i ? cl((o[i] - c[i - 1]) / a, 10) : 0,
      cl(lv[i] - v20[i], 5), cl(v5[i] - v50[i], 5), hasTb[i] ? tbs[i] - 0.5 : 0, hasTb[i],
      cl((hh100[i] - c[i]) / a, 50), cl(streak, 8), adx[i] / 100, (pdi[i] - mdi[i]) / 100,
      intraday ? Math.sin(2 * Math.PI * (t[i] % 86400) / 86400) : 0, intraday ? Math.cos(2 * Math.PI * (t[i] % 86400) / 86400) : 0,
      Math.sin(2 * Math.PI * ((Math.floor(t[i] / 86400) + 4) % 7) / 7), Math.cos(2 * Math.PI * ((Math.floor(t[i] / 86400) + 4) % 7) / 7),
      Math.log2(tf / 3600),
      ci === 0 ? 1 : 0, ci === 1 ? 1 : 0, ci === 2 ? 1 : 0, ci === 3 ? 1 : 0];
    for (let k = 0; k < F; k++) X[b + k] = Number.isFinite(x[k]) ? x[k] : 0;
  }
  return X;
}

/**
 * Einen Trade mit Juno-Management durchspielen (für Training UND Backtest).
 * Einstieg zum Schluss von Kerze i. Liefert {R, j (Ausstiegskerze), why, part} oder null wenn nicht genug Zukunft (bei full=true).
 * R ist nach Kosten. Wenn Stop und Ziel in derselben Kerze liegen, zählt vorsichtshalber der Stop.
 */
export function simTrade(o, h, l, c, i, side, a, hold, cost, m = MGMT, full = true) {
  const n = c.length, entry = c[i], d = m.sl * a; if (!(d > 0)) return null;
  if (full && i + hold >= n) return null;
  let stop = entry - side * d, rest = 1, R = 0, part = false, ext = entry, why = 'time', j = i + 1;
  const tp1 = entry + side * m.tp1 * d, tpEnd = m.tp ? entry + side * m.tp * d : 0;
  for (; j < n && j <= i + hold; j++) {
    const hi = h[j], lo = l[j], op = o[j];
    if (side > 0 ? lo <= stop : hi >= stop) {
      const px = side > 0 ? Math.min(op, stop) : Math.max(op, stop);
      R += rest * side * (px - entry) / d; rest = 0; why = !part ? 'sl' : side * (stop - entry) > d * 1e-9 ? 'trail' : 'be'; break;
    }
    if (!part && (side > 0 ? hi >= tp1 : lo <= tp1)) {
      const px = side > 0 ? Math.max(op, tp1) : Math.min(op, tp1);
      if (m.part > 0) { R += m.part * side * (px - entry) / d; rest -= m.part; }
      part = true; stop = entry; ext = side > 0 ? hi : lo;
      if (m.trail) { const ts = ext - side * m.trail * d; if (side * (ts - stop) > 0) stop = ts; }
      continue;
    }
    if (part) {
      if (tpEnd && (side > 0 ? hi >= tpEnd : lo <= tpEnd)) { const px = side > 0 ? Math.max(op, tpEnd) : Math.min(op, tpEnd); R += rest * side * (px - entry) / d; rest = 0; why = 'tp'; break; }
      if (m.trail) { ext = side > 0 ? Math.max(ext, hi) : Math.min(ext, lo); const ts = ext - side * m.trail * d; if (side * (ts - stop) > 0) stop = ts; }
    }
  }
  if (rest > 0) { const k = Math.min(j, n - 1, i + hold); if (k <= i) return null; R += rest * side * (c[k] - entry) / d; j = k; }
  R -= 2 * cost * entry / d;
  return { R, j: Math.min(j, n - 1), why, part };
}

/** Entscheidungsbaum-Ensemble (aus LightGBM exportiert) auswerten -> erwartetes R */
export function predict(model, X, row, w = F) {
  const b = row * w; let z = model.init || 0;
  for (const t of model.trees) { let nd = 0; while (nd >= 0) nd = X[b + t.f[nd]] <= t.th[nd] ? t.l[nd] : t.r[nd]; z += t.v[~nd]; }
  return z;
}
/** Beitrag jedes Merkmals zur Vorhersage (für „Warum?“-Erklärungen) */
export function explain(model, X, row, w = F) {
  const b = row * w, out = new Float64Array(w);
  for (const t of model.trees) { let nd = 0; while (nd >= 0) { const f = t.f[nd], nx = X[b + f] <= t.th[nd] ? t.l[nd] : t.r[nd]; out[f] += (nx < 0 ? t.v[~nx] : t.nv[nx]) - t.nv[nd]; nd = nx; } }
  return out;
}
export function prepare(model) { for (const t of model.trees) t.th = Float32Array.from(t.th); return model; }
