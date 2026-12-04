// Historische Nachrichten-Kennzahlen aus GDELT (öffentliches Nachrichten-Archiv, alle 15 Min. eine Datei seit 2015).
// Je Stunde: für jedes Thema/jeden Markt Anzahl Artikel, Summe GDELT-Stimmung (AvgTone) und Summe unserer Wortlisten-Stimmung
// (aus der Überschrift, die in der Web-Adresse steht). Zeitstempel = Veröffentlichung der Datei -> kein Blick in die Zukunft.
// node scripts/gdelt.mjs <ausgabeordner> [von YYYY-MM-DD] [bis YYYY-MM-DD] [step-minuten=60]
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { TRX_ALL, sentiment } from './newslex.mjs';

const MAIN = (process.argv[1] || '').replace(/\\/g, '/').endsWith('scripts/gdelt.mjs');
const OUT = process.argv[2] || "gdelt";
const FROM = Date.parse((process.argv[3] || '2017-01-01') + 'T00:00:00Z') / 1000;
const TO = process.argv[4] ? Date.parse(process.argv[4] + 'T00:00:00Z') / 1000 : Math.floor(Date.now() / 1000 / 900) * 900 - 1800;
const STEP = (+process.argv[5] || 60) * 60;
if (MAIN) fs.mkdirSync(OUT, { recursive: true });
const TOP = Object.entries(TRX_ALL);

export const stamp = t => new Date(t * 1000).toISOString().replace(/[-:T]/g, '').slice(0, 14);
function unzip(buf) {
  // Ende des zentralen Verzeichnisses suchen -> Größe des ersten Eintrags
  let e = buf.length - 22; while (e > 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  const cd = buf.readUInt32LE(e + 16), csize = buf.readUInt32LE(cd + 20), meth = buf.readUInt16LE(cd + 10);
  const lh = buf.readUInt32LE(cd + 42), n = buf.readUInt16LE(lh + 26), m = buf.readUInt16LE(lh + 28), d = buf.subarray(lh + 30 + n + m, lh + 30 + n + m + csize);
  return meth === 0 ? d : zlib.inflateRawSync(d);
}
export function features(csv) {
  const seen = new Set(), top = {}; let total = 0, toneAll = 0;
  for (const line of csv.split('\n')) {
    if (!line) continue; const c = line.split('\t'); const url = c[60]; if (!url || seen.has(url)) continue; seen.add(url);
    let p; try { p = decodeURIComponent(new URL(url).pathname); } catch { continue; }
    const text = p.toLowerCase().replace(/\.(html?|php|aspx?)$/, '').replace(/[^a-z0-9&]+/g, ' ').replace(/\b\d+\b/g, ' ').replace(/\s+/g, ' ').trim();
    const tone = +c[34] || 0; total++; toneAll += tone;
    if (text.split(' ').length < 4) continue;               // keine lesbare Überschrift in der Adresse
    let lx = null;
    for (const [k, r] of TOP) if (r.test(text)) { lx ??= sentiment(text); const o = top[k] ||= [0, 0, 0]; o[0]++; o[1] += tone; o[2] += lx; }
  }
  for (const k in top) top[k] = [top[k][0], +top[k][1].toFixed(2), +top[k][2].toFixed(2)];
  return { total, tone: +toneAll.toFixed(1), top };
}
export async function get(t) {
  for (let a = 0; a < 3; a++) {
    try {
      const r = await fetch(`https://data.gdeltproject.org/gdeltv2/${stamp(t)}.export.CSV.zip`, { signal: AbortSignal.timeout(40000) });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return unzip(Buffer.from(await r.arrayBuffer())).toString('utf8');
    } catch (e) { if (a === 2) { console.error('fehlgeschlagen', stamp(t), e.message); return undefined; } await new Promise(r => setTimeout(r, 2000 * (a + 1))); }
  }
}
if (MAIN) {
  const done = new Set();
  for (const f of fs.readdirSync(OUT)) if (f.endsWith('.jsonl')) for (const l of fs.readFileSync(path.join(OUT, f), 'utf8').split('\n')) if (l) done.add(JSON.parse(l)[0]);
  const todo = []; for (let t = Math.ceil(FROM / STEP) * STEP; t <= TO; t += STEP) if (!done.has(t)) todo.push(t);
  console.log(`${todo.length} Dateien zu laden (${done.size} schon da)`);
  let i = 0, ok = 0, miss = 0; const t0 = Date.now();
  const worker = async () => {
    while (i < todo.length) {
      const t = todo[i++]; const csv = await get(t);
      if (csv === undefined) continue;
      const f = csv === null ? { total: 0, tone: 0, top: {}, miss: 1 } : features(csv); if (csv === null) miss++; else ok++;
      fs.appendFileSync(path.join(OUT, stamp(t).slice(0, 6) + '.jsonl'), JSON.stringify([t, f.total, f.tone, f.top, ...(f.miss ? [1] : [])]) + '\n');
      if ((ok + miss) % 500 === 0) console.log(`${ok + miss}/${todo.length} · ${stamp(t).slice(0, 8)} · ${((Date.now() - t0) / 60000).toFixed(1)} min · fehlend ${miss}`);
    }
  };
  await Promise.all(Array.from({ length: 8 }, worker));
  console.log(`fertig: ${ok} geladen, ${miss} fehlten`);
}
