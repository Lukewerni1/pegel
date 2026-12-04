// Nachrichten-Merkmale für jede Trainingszeile berechnen (passend zum Zwischenspeicher von train.py).
// node scripts/newsx.mjs <cache-ordner> <gdelt-ordner>  -> <cache>/NX.f32 (Zeilen x NF, float32)
import fs from 'fs';
import path from 'path';
import { makeGrid, newsVec, topicOf, groupOf, NF, NNAMES } from '../src/ai/news.js';

const [CACHE, GD] = process.argv.slice(2);
const meta = JSON.parse(fs.readFileSync(path.join(CACHE, 'meta.json'), 'utf8'));
const b = fs.readFileSync(path.join(CACHE, 'M.npy')), hl = b.readUInt16LE(8), hdr = b.toString('latin1', 10, 10 + hl);
const [, n, m] = hdr.match(/'shape': \((\d+), (\d+)\)/).map(Number);
const M = new Float64Array(b.buffer.slice(b.byteOffset + 10 + hl, b.byteOffset + 10 + hl + n * m * 8));
const rows = [];
for (const f of fs.readdirSync(GD).filter(f => f.endsWith('.jsonl')).sort()) for (const l of fs.readFileSync(path.join(GD, f), 'utf8').split('\n')) if (l) rows.push(JSON.parse(l));
console.error(`${rows.length} Nachrichten-Stunden, ${n} Trainingszeilen`);
const g = makeGrid(rows), TFS = [900, 3600, 14400, 86400];
const out = new Float32Array(n * NF), tmp = new Float64Array(NF);
let none = 0;
for (let i = 0; i < n; i++) {
  const s = meta.series[M[i * m]], tf = TFS[M[i * m + 1]], t = M[i * m + 2];
  newsVec(g, topicOf(s.name), groupOf(s.cls), t + tf, tmp, 0);
  if (tmp[0] === -9) none++;
  out.set(tmp, i * NF);
  if (i % 1000000 === 0) console.error(i);
}
fs.writeFileSync(path.join(CACHE, 'NX.f32'), Buffer.from(out.buffer));
fs.writeFileSync(path.join(CACHE, 'NX.json'), JSON.stringify({ names: NNAMES, n, sig: meta.sig, hours: rows.length }));
console.error(`fertig, ohne Nachrichtenarchiv: ${(none / n * 100).toFixed(1)} %`);
