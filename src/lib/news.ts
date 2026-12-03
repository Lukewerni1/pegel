// Nachrichten: werden alle 30 Minuten von einem GitHub-Job gesammelt, bewertet (Stimmung -1..+1) und mit Zeitstempel archiviert.
// Dadurch kann der Backtest später nur die Nachrichten benutzen, die es zum jeweiligen Zeitpunkt schon gab.
export interface News { id: string; t: number; title: string; src: string; url: string; assets: string[]; s: number; imp: number; }
export const cfg = { base: (import.meta as any).env?.BASE_URL || './' };
let cache: { at: number; items: News[] } = { at: 0, items: [] };
const listeners = new Set<() => void>();
export function onNews(f: () => void) { listeners.add(f); return () => listeners.delete(f); }
export async function latest(force = false): Promise<News[]> {
  if (!force && Date.now() - cache.at < 5 * 60000 && cache.items.length) return cache.items;
  try {
    const r = await fetch(`${cfg.base}news/latest.json?ts=${Math.floor(Date.now() / 300000)}`);
    if (r.ok) { const d = await r.json(); cache = { at: Date.now(), items: d.items || [] }; listeners.forEach(f => f()); }
  } catch { /* offline */ }
  return cache.items;
}
export function cached() { return cache.items; }
const monthCache: Record<string, Promise<News[]>> = {};
/** Archiv eines Monats (für Backtests) */
export function month(ym: string): Promise<News[]> {
  return monthCache[ym] ??= fetch(`${cfg.base}news/archive/${ym}.json`).then(r => r.ok ? r.json() : { items: [] }).then(d => d.items || []).catch(() => []);
}
export async function archiveInfo(): Promise<{ from: number; months: string[] } | null> {
  try { const r = await fetch(`${cfg.base}news/archive/index.json`); return r.ok ? await r.json() : null; } catch { return null; }
}
/** Stimmung zu einem Markt in einem Zeitfenster. Nur Nachrichten mit t <= at werden benutzt. */
export function mood(items: News[], mkt: string, at: number, hours = 12) {
  const from = at - hours * 3600;
  const rel = items.filter(n => n.t <= at && n.t > from && n.assets.includes(mkt));
  if (!rel.length) return { score: 0, n: 0, items: rel };
  let w = 0, s = 0;
  for (const n of rel) { const k = Math.exp(-(at - n.t) / (hours * 1800)) * (1 + n.imp); w += k; s += k * n.s; }
  return { score: s / w, n: rel.length, items: rel.sort((a, b) => b.t - a.t) };
}
/** Gab es gerade (letzte 45 min) wichtige Makro-Nachrichten (Zinsentscheid, Inflationsdaten, Arbeitsmarkt)? */
export function macroShock(items: News[], at: number) {
  return items.find(n => n.t <= at && at - n.t < 2700 && n.imp >= 2 && n.assets.includes('MAKRO')) || null;
}
