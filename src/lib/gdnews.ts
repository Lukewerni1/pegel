// Nachrichten-Kennzahlen (GDELT, stündlich) laden und daraus Junos Nachrichten-Merkmale berechnen.
// Abgeschlossene Monate: news/gd/YYYYMM.json · laufende ~40 Tage: news/gd/live.json (vom GitHub-Job alle 30 Min.)
import { makeGrid, newsVec, topicOf, groupOf, NF } from '../ai/news.js';
import { F } from '../ai/core.js';
export const cfg = { base: (import.meta as any).env?.BASE_URL || './' };
type Row = [number, number, number, Record<string, number[]>, number?];
const months: Record<string, Promise<Row[]>> = {};
let live: { at: number; p: Promise<Row[]> } | null = null;
const ym = (t: number) => new Date(t * 1000).toISOString().slice(0, 7).replace('-', '');
function month(m: string): Promise<Row[]> {
  return months[m] ??= fetch(`${cfg.base}news/gd/${m}.json`).then(r => r.ok ? r.json() : []).catch(() => []);
}
function liveRows(): Promise<Row[]> {
  if (!live || Date.now() - live.at > 10 * 60000) live = { at: Date.now(), p: fetch(`${cfg.base}news/gd/live.json?ts=${Math.floor(Date.now() / 600000)}`).then(r => r.ok ? r.json() : { rows: [] }).then(d => d.rows || []).catch(() => []) };
  return live.p;
}
const grids: Record<string, Promise<any>> = {};
/** Raster für den Zeitraum [from, to] (inkl. 31 Tage Vorlauf für die Monatsvergleiche) */
export function gridFor(from: number, to: number): Promise<any> {
  const ms: string[] = []; for (let t = from - 32 * 86400; t <= to + 86400; t += 20 * 86400) { const m = ym(t); if (!ms.includes(m)) ms.push(m); }
  const m2 = ym(to); if (!ms.includes(m2)) ms.push(m2);
  const needLive = to > Date.now() / 1000 - 45 * 86400;
  const key = ms.join() + (needLive ? '|' + Math.floor(Date.now() / 600000) : '');
  return grids[key] ??= Promise.all([...ms.map(month), needLive ? liveRows() : Promise.resolve([] as Row[])]).then(parts => {
    const by = new Map<number, Row>(); for (const p of parts) for (const r of p) by.set(r[0], r);
    return makeGrid([...by.values()]);
  });
}
/** Merkmalszeile für ein Modell mit w Merkmalen: Chart-Merkmale + (falls das Modell sie kennt) Nachrichten-Merkmale */
export function rowFor(X: Float32Array | Float64Array, i: number, w: number, g: any, mkt: string, cls: string, cutoff: number): Float64Array {
  const r = new Float64Array(w); r.set(X.subarray(i * F, i * F + F));
  if (w >= F + NF) newsVec(g, topicOf(mkt), groupOf(cls), cutoff, r, F);
  return r;
}
export { NF };
