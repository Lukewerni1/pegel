// Laufende Nachrichten-Kennzahlen für Juno (läuft im GitHub-Job alle 30 Min.).
// Hält die letzten 40 Tage stündlich in <live-ordner>/hours.jsonl (wird zwischen den Läufen zwischengespeichert),
// lädt nur fehlende Stunden von GDELT nach, schreibt <ausgabe>/live.json (für die App) und abgeschlossene Monate als <ausgabe>/YYYYMM.json.
// node scripts/gdlive.mjs <live-ordner> <ausgabe public/news/gd>
import fs from 'fs';
import path from 'path';
import { get, features, stamp } from './gdelt.mjs';

const [LIVE, OUT] = process.argv.slice(2);
fs.mkdirSync(LIVE, { recursive: true }); fs.mkdirSync(OUT, { recursive: true });
const F = path.join(LIVE, 'hours.jsonl'), now = Date.now() / 1000;
const have = new Map();
if (fs.existsSync(F)) for (const l of fs.readFileSync(F, 'utf8').split('\n')) if (l) { const r = JSON.parse(l); have.set(r[0], r); }
const last = Math.floor((now - 1200) / 3600) * 3600, first = last - 40 * 86400;   // Datei der Stunde ist ~15 Min. später sicher da
const todo = []; for (let t = first; t <= last; t += 3600) if (!have.has(t)) todo.push(t);
let i = 0, got = 0;
await Promise.all(Array.from({ length: 6 }, async () => {
  while (i < todo.length) {
    const t = todo[i++], csv = await get(t);
    if (csv === undefined) continue;                                  // später nochmal versuchen
    if (csv === null && now - t < 6 * 3600) continue;                 // evtl. noch nicht veröffentlicht
    const f = csv === null ? { total: 0, tone: 0, top: {}, miss: 1 } : features(csv);
    have.set(t, [t, f.total, f.tone, f.top, ...(f.miss ? [1] : [])]); got++;
  }
}));
const rows = [...have.values()].filter(r => r[0] >= first).sort((a, b) => a[0] - b[0]);
fs.writeFileSync(F, rows.map(r => JSON.stringify(r)).join('\n') + '\n');
fs.writeFileSync(path.join(OUT, 'live.json'), JSON.stringify({ at: Math.floor(now), rows }));
// Abgeschlossene Monate dauerhaft ablegen (nur wenn vollständig in den 40 Tagen enthalten)
const ym = t => stamp(t).slice(0, 6), months = new Set(rows.map(r => ym(r[0])));
for (const m of months) {
  const y = +m.slice(0, 4), mo = +m.slice(4) - 1, s = Date.UTC(y, mo, 1) / 1000, e = Date.UTC(y, mo + 1, 1) / 1000;
  if (e > last || s < first || fs.existsSync(path.join(OUT, m + '.json'))) continue;
  const mr = rows.filter(r => r[0] >= s && r[0] < e);
  if (mr.length >= (e - s) / 3600 * 0.97) fs.writeFileSync(path.join(OUT, m + '.json'), JSON.stringify(mr));
}
console.log(`GDELT: ${got} Stunden neu, ${rows.length} im Fenster, letzte ${stamp(rows[rows.length - 1]?.[0] || 0)}`);
