// Trainingsdatensatz für Juno: node scripts/build.mjs <datenordner>  -> Binärstrom auf stdout
// Je Zeile: Merkmale (Float32) + Meta (Float64): sid, tf, t, Klasse, R long, R short, Dauer long, Dauer short, Schluss
import fs from 'fs';
import path from 'path';
import { features, simTrade, atr, WARM, F, NAMES, HOLD, COST, CLASSES, MGMT } from '../src/ai/core.js';

const DATA = process.argv[2];
function out(buf) { let o = 0; while (o < buf.length) { try { o += fs.writeSync(1, buf, o, buf.length - o); } catch (e) { if (e.code !== 'EAGAIN') throw e; } } }
function readNpy(f) {
  const b = fs.readFileSync(f), hl = b.readUInt16LE(8), hdr = b.toString('latin1', 10, 10 + hl);
  const sh = hdr.match(/'shape': \((\d+), (\d+)\)/), n = +sh[1], m = +sh[2], off = 10 + hl;
  return { n, m, a: new Float64Array(b.buffer.slice(b.byteOffset + off, b.byteOffset + off + n * m * 8)) };
}
const KEYS = ['t', 'o', 'h', 'l', 'c', 'v', 'tb'];
function cols({ n, m, a }) { const s = { n }; KEYS.forEach((k, j) => { s[k] = new Float64Array(n); if (j < m) for (let i = 0; i < n; i++) s[k][i] = a[i * m + j]; else s[k].fill(NaN); }); return s; }
function sanitize(s, t0) {
  const keep = [];
  for (let i = 0; i < s.n; i++) {
    const ok = s.t[i] >= t0 && s.c[i] > 0 && s.o[i] > 0 && s.l[i] > 0 && s.h[i] >= Math.max(s.o[i], s.c[i]) * 0.999999 && s.l[i] <= Math.min(s.o[i], s.c[i]) * 1.000001;
    if (ok && (!keep.length || s.t[i] > s.t[keep[keep.length - 1]])) keep.push(i);
  }
  const r = { n: keep.length }; for (const k of KEYS) { r[k] = new Float64Array(keep.length); keep.forEach((i, j) => r[k][j] = s[k][i]); } return r;
}
function resample(s, sec) {
  const rows = []; let cur = -1;
  for (let i = 0; i < s.n; i++) {
    const b = Math.floor(s.t[i] / sec) * sec;
    if (b !== cur) { cur = b; rows.push([b, s.o[i], s.h[i], s.l[i], s.c[i], s.v[i], s.tb[i]]); }
    else { const x = rows[rows.length - 1]; if (s.h[i] > x[2]) x[2] = s.h[i]; if (s.l[i] < x[3]) x[3] = s.l[i]; x[4] = s.c[i]; x[5] += s.v[i]; x[6] += s.tb[i]; }
  }
  const r = { n: rows.length }; KEYS.forEach((k, j) => r[k] = Float64Array.from(rows, x => x[j])); return r;
}
const series = []; const stats = {}; let total = 0;
const TFI = { 900: 0, 3600: 1, 14400: 2, 86400: 3 };
function emit(name, cls, tf, s, stride) {
  if (s.n < WARM + 200) return;
  const X = features(s.o, s.h, s.l, s.c, s.v, s.tb, s.t, tf, cls), A = atr(s.h, s.l, s.c), H = HOLD[tf], cost = COST[cls], sid = series.length;
  series.push({ name, cls, tf, n: s.n, t0: s.t[WARM], t1: s.t[s.n - 1] });
  const idx = [], meta = [];
  for (let i = WARM; i + H < s.n; i += stride) {
    const a = simTrade(s.o, s.h, s.l, s.c, i, 1, A[i], H, cost), b = simTrade(s.o, s.h, s.l, s.c, i, -1, A[i], H, cost);
    if (!a || !b) continue;
    idx.push(i); meta.push(sid, TFI[tf], s.t[i], CLASSES.indexOf(cls), a.R, b.R, s.t[a.j] - s.t[i], s.t[b.j] - s.t[i], s.c[i]);
  }
  if (!idx.length) return;
  const xb = new Float32Array(idx.length * F); idx.forEach((i, k) => xb.set(X.subarray(i * F, (i + 1) * F), k * F));
  out(Buffer.from(Int32Array.from([9, idx.length, F]).buffer)); out(Buffer.from(xb.buffer)); out(Buffer.from(Float64Array.from(meta).buffer));
  total += idx.length; stats[cls + ' ' + tf] = (stats[cls + ' ' + tf] || 0) + idx.length;
}
const T2015 = Date.UTC(2015, 0, 1) / 1000;
for (const f of fs.readdirSync(DATA).filter(f => f.endsWith('.npy')).sort()) {
  const p = f.replace('.npy', '').split('_'), cls = p[0], tf = p[p.length - 1], name = p.slice(1, -1).join('_');
  if (!CLASSES.includes(cls)) continue;
  let s = sanitize(cols(readNpy(path.join(DATA, f))), tf === '1d' ? T2015 : 0);
  if (cls !== 'crypto') s.tb.fill(NaN);
  // Yahoo-Forex-Tageskerzen: der „Schluss“ ist veraltet (fast = Eröffnung), Hoch/Tief gelten aber für den ganzen Tag -> Schluss = nächste Eröffnung
  if (cls === 'fx' && tf === '1d') { const n = s.n - 1; for (let i = 0; i < n; i++) { s.c[i] = s.o[i + 1]; s.h[i] = Math.max(s.h[i], s.c[i]); s.l[i] = Math.min(s.l[i], s.c[i]); } for (const k of KEYS) s[k] = s[k].subarray(0, n); s.n = n; }
  if (tf === '5m') { emit(name, cls, 900, resample(s, 900), 2); emit(name, cls, 3600, resample(s, 3600), 1); emit(name, cls, 14400, resample(s, 14400), 1); }
  else if (tf === '1h') { emit(name, cls, 3600, s, 1); emit(name, cls, 14400, resample(s, 14400), 1); }
  else if (tf === '1d') emit(name, cls, 86400, s, 1);
  process.stderr.write('.');
}
const mj = Buffer.from(JSON.stringify({ F, names: NAMES, series, total, stats, HOLD, MGMT }));
out(Buffer.from(Int32Array.from([99, mj.length, 0]).buffer)); out(mj);
process.stderr.write('\n' + JSON.stringify(stats) + '\n');
