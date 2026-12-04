// Nachrichten-Merkmale für Juno – identisch im Training (Node) und im Browser (App + Backtest).
// Grundlage: stündliche Kennzahlen aus GDELT (Anzahl Artikel, GDELT-Stimmung, Wortlisten-Stimmung) je Markt/Thema.
// Benutzt werden nur Stunden, deren Datei zum Entscheidungszeitpunkt schon veröffentlicht war (Stunde + 15 Min. <= Zeitpunkt).
export const NNAMES = [
  'Nachrichten-Menge 6 Std.', 'Nachrichten-Menge 24 Std.', 'Aufmerksamkeit (24 Std. vs. Monatsschnitt)', 'Nachrichten-Ton 24 Std.', 'Schlagzeilen-Stimmung 24 Std.',
  'Ton 24 Std. vs. Monatsschnitt', 'Schlagzeilen-Stimmung 6 Std.', 'Aufmerksamkeit Marktgruppe', 'Ton Marktgruppe vs. Monat',
  'Aufregung Zinsen/Inflation/Jobs', 'Aufregung Krieg/Zölle/Sanktionen', 'Weltweite Nachrichtenlage vs. Monat',
];
export const NF = NNAMES.length;
export const NO_NEWS = -9;               // Wert, wenn für den Zeitpunkt kein Nachrichtenarchiv vorliegt
// Namen der Trainingsreihen -> Markt-Thema
const ALIAS = { BZ_F: 'BZ', CL_F: 'CL', GC_F: 'XAU', HG_F: 'COPPER', NG_F: 'NATGAS', PA_F: 'XPD', PL_F: 'XPT', SI_F: 'XAG', IDX_GSPC: 'SPY', IDX_NDX: 'QQQ', GLD: 'XAU', SLV: 'XAG', TQQQ: 'QQQ' };
export const topicOf = id => ALIAS[id] || id;
export const groupOf = cls => ({ crypto: 'KRYPTO', stock: 'AKTIEN', cmd: 'MAKRO', fx: 'FED' })[cls] || 'MAKRO';

/** rows: [stunde(unix), gesamt, tonSumme, {thema: [n, ton, wortliste]}, fehlt?] */
export function makeGrid(rows) {
  rows = rows.slice().sort((a, b) => a[0] - b[0]);
  if (!rows.length) return null;
  const h0 = rows[0][0], H = (rows[rows.length - 1][0] - h0) / 3600 + 1, cache = {};
  const at = new Map(rows.map(r => [(r[0] - h0) / 3600, r]));
  const pref = f => { const p = new Float64Array(H + 1); for (let k = 0; k < H; k++) { const r = at.get(k); p[k + 1] = p[k] + (r ? f(r) : 0); } return p; };
  const topic = k => cache[k] ??= { n: pref(r => r[3][k]?.[0] || 0), tone: pref(r => r[3][k]?.[1] || 0), lex: pref(r => r[3][k]?.[2] || 0) };
  const world = { n: pref(r => r[1]), tone: pref(r => r[2]), lex: null };
  return { h0, H, topic, world };
}
function win(p, E, w) { const hi = Math.min(E + 1, p.length - 1), lo = Math.max(0, E + 1 - w); return hi > lo ? p[hi] - p[lo] : 0; }
const ratio = (a, b) => Math.log((a + 1) / (b / 30 + 1));
/** Füllt out[off..off+NF) für den Entscheidungszeitpunkt cutoff (Unix-Sekunden). */
export function newsVec(g, topic, group, cutoff, out, off = 0) {
  const E = g ? Math.floor((cutoff - 900 - g.h0) / 3600) : -1;
  if (!g || E < 720 || E > g.H + 2) { for (let k = 0; k < NF; k++) out[off + k] = NO_NEWS; return out; }
  const A = g.topic(topic), G = g.topic(group);
  const sum = (ks, f, w) => ks.reduce((s, k) => s + win(g.topic(k)[f], E, w), 0);
  const nA6 = win(A.n, E, 6), nA24 = win(A.n, E, 24), nA720 = win(A.n, E, 720);
  const tA24 = win(A.tone, E, 24), tA720 = win(A.tone, E, 720), lA24 = win(A.lex, E, 24), lA6 = win(A.lex, E, 6);
  const nG24 = win(G.n, E, 24), nG720 = win(G.n, E, 720), tG24 = win(G.tone, E, 24), tG720 = win(G.tone, E, 720);
  const M1 = ['FED', 'INFL', 'JOBS'], M2 = ['KRIEG', 'TARIF'];
  const nW24 = win(g.world.n, E, 24), nW720 = win(g.world.n, E, 720), tW24 = win(g.world.tone, E, 24), tW720 = win(g.world.tone, E, 720);
  const v = [
    Math.log1p(nA6), Math.log1p(nA24), ratio(nA24, nA720), nA24 ? tA24 / nA24 : 0, nA24 ? lA24 / nA24 : 0,
    nA24 && nA720 ? tA24 / nA24 - tA720 / nA720 : 0, nA6 ? lA6 / nA6 : 0, ratio(nG24, nG720), nG24 && nG720 ? tG24 / nG24 - tG720 / nG720 : 0,
    ratio(sum(M1, 'n', 24), sum(M1, 'n', 720)), ratio(sum(M2, 'n', 24), sum(M2, 'n', 720)), nW24 && nW720 ? tW24 / nW24 - tW720 / nW720 : 0,
  ];
  for (let k = 0; k < NF; k++) out[off + k] = Math.fround(v[k]);
  return out;
}
/** Kurzer Text für die Begründung */
export function describeNews(k, x) {
  if (x === NO_NEWS) return 'kein Nachrichtenarchiv';
  const pc = (y) => (y >= 0 ? '+' : '') + y.toFixed(2);
  switch (k) {
    case 0: case 1: return `${NNAMES[k]}: ${Math.round(Math.expm1(x))} Artikel`;
    case 2: case 7: case 9: case 10: return `${NNAMES[k]}: ${x > 0.4 ? 'deutlich erhöht' : x < -0.4 ? 'ruhiger als sonst' : 'normal'}`;
    case 4: case 6: return `${NNAMES[k]}: ${x > 0.1 ? 'positiv' : x < -0.1 ? 'negativ' : 'neutral'} (${pc(x)})`;
    default: return `${NNAMES[k]}: ${x > 0.3 ? 'freundlicher' : x < -0.3 ? 'düsterer' : 'ähnlich'} als üblich (${pc(x)})`;
  }
}
