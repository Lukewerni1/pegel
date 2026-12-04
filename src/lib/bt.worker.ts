// Backtest im Hintergrund. Ehrlich: An jedem Zeitpunkt nutzt Juno nur den KI-Stand, der damals schon existierte,
// nur Kerzen bis zu diesem Zeitpunkt und (optional) nur Nachrichten, die bis dahin veröffentlicht waren.
import { features, predict, prepare, simTrade, atr, WARM, HOLD, COST, MGMT } from '../ai/core.js';
import { BY_ID, TF_SEC } from './markets';
import { candles, cfg as dataCfg } from './data';
import * as news from './news';
import * as gdn from './gdnews';
import { F } from '../ai/core.js';

export interface BtReq { markets: string[]; tfs: string[]; from: number; to: number; capital: number; level: string; risk: number; maxPos: number; useNews: boolean; base: string; }
export interface BtTrade { mkt: string; tf: string; side: 1 | -1; t0: number; t1: number; entry: number; exit: number; R: number; pnl: number; why: string; snap: string; q: number; }
const post = (m: any) => (self as any).postMessage(m);
const snapCache: Record<string, Promise<any>> = {};

self.onmessage = async (e: MessageEvent<BtReq>) => {
  const q = e.data;
  try { post({ type: 'done', res: await run(q) }); } catch (err: any) { post({ type: 'error', msg: err?.message || String(err) }); }
};

async function run(q: BtReq) {
  dataCfg.base = q.base; news.cfg.base = q.base; gdn.cfg.base = q.base;
  const ix = await fetch(`${q.base}models/index.json`).then(r => r.json());
  const snaps: any[] = ix.snaps;
  const loadSnap = (id: string) => snapCache[id] ??= fetch(`${q.base}models/snap_${id}.json`).then(r => r.json()).then(s => { prepare(s.long); prepare(s.short); return s; });
  const snapFor = (t: number) => { let b: any = null; for (const s of snaps) if (s.cutoff <= t) b = s; return b; };
  const used = new Set<string>();
  // Nachrichten-Archiv
  let newsItems: news.News[] = [], newsFrom = Infinity;
  if (q.useNews) {
    const info = await news.archiveInfo();
    if (info) {
      newsFrom = info.from;
      const months = info.months.filter(m => m >= ym(q.from - 86400) && m <= ym(q.to));
      for (const m of months) newsItems.push(...await news.month(m));
    }
  }
  const cands: { t: number; mkt: string; tf: string; side: 1 | -1; R: number; t1: number; entry: number; exit: number; why: string; snap: string; q: number; cls: string }[] = [];
  const bh: Record<string, number> = {}; let blocked = 0, noSnap = 0;
  const jobs = q.markets.flatMap(m => q.tfs.filter(tf => tf !== '15m' || BY_ID[m]?.cls === 'crypto').map(tf => [m, tf] as const));
  let done = 0;
  for (const [mk, tf] of jobs) {
    post({ type: 'progress', text: `Lade ${mk} ${tf} …`, p: done / jobs.length });
    const m = BY_ID[mk], sec = TF_SEC[tf], H = HOLD[sec];
    let cs: any[] = [];
    try { cs = await candles(m, tf, q.from - (WARM + 60) * sec, Math.min(Date.now() / 1000, q.to + (H + 2) * sec)); } catch { /* übergehen */ }
    cs = cs.filter(c => c.t + sec <= Date.now() / 1000);
    done++;
    if (cs.length < WARM + 10) continue;
    const n = cs.length, o = new Float64Array(n), h = new Float64Array(n), l = new Float64Array(n), c = new Float64Array(n), v = new Float64Array(n), tb = new Float64Array(n), t = new Float64Array(n);
    cs.forEach((k, i) => { o[i] = k.o; h[i] = k.h; l[i] = k.l; c[i] = k.c; v[i] = m.cls === 'fx' ? 0 : k.v; tb[i] = m.cls === 'crypto' ? k.tb : NaN; t[i] = k.t; });
    const X = features(o, h, l, c, v, tb, t, sec, m.cls), A = atr(h, l, c);
    let grid: any;
    let first = -1, lastI = -1;
    for (let i = WARM; i < n; i++) {
      const tc = t[i] + sec;                        // Entscheidung zum Kerzenschluss
      if (tc < q.from || tc >= q.to) continue;
      if (first < 0) first = i; lastI = i;
      const si = snapFor(tc); if (!si) { noSnap++; continue; }
      const s = await loadSnap(si.id);
      const W = s.F || F;
      if (W > F && grid === undefined) grid = await gdn.gridFor(q.from, Math.min(q.to, Date.now() / 1000)).catch(() => null);
      const R = W > F ? gdn.rowFor(X, i, W, grid, mk, m.cls, tc) : X.subarray(i * F, i * F + F) as any;
      const pl = predict(s.long, R, 0, W), ps = predict(s.short, R, 0, W), qq = Math.max(pl, ps), side: 1 | -1 = pl >= ps ? 1 : -1;
      const thr = s.th[q.level]?.[`${m.cls}|${tf}`] ?? s.th[q.level]?.['*'] ?? 9;
      if (qq < thr) continue;
      if (q.useNews && tc >= newsFrom) {
        const md = news.mood(newsItems, mk, tc, 12);
        if (md.n >= 2 && side * md.score <= -0.3) { blocked++; continue; }
        const sh = news.macroShock(newsItems, tc); if (sh && m.cls !== 'crypto') { blocked++; continue; }
      }
      const tr = simTrade(o, h, l, c, i, side, A[i], H, COST[m.cls], MGMT, false); if (!tr) continue;
      used.add(si.id);
      cands.push({ t: tc, mkt: mk, tf, side, R: tr.R, t1: t[tr.j] + sec, entry: c[i], exit: exitPx(c[i], side, A[i], tr.R, m.cls), why: tr.why, snap: si.id, q: qq, cls: m.cls });
    }
    if (first >= 0 && lastI > first && !(mk in bh)) bh[mk] = c[lastI] / c[first] - 1;
  }
  post({ type: 'progress', text: 'Simuliere Konto …', p: 1 });
  // Konto-Simulation: max. Positionen, 1 je Markt, max. 3 Krypto, Risiko je Trade, halbes Risiko ab 10 % Rückgang
  cands.sort((a, b) => a.t - b.t);
  let eq = q.capital, peak = eq, dd = 0; const open: { t1: number; pnl: number; cr: boolean; tr: BtTrade }[] = [], busy: Record<string, number> = {};
  const trades: BtTrade[] = [], curve: [number, number][] = [[q.from, eq]];
  const settle = (until: number) => {
    open.sort((a, b) => a.t1 - b.t1);
    while (open.length && open[0].t1 <= until) { const x = open.shift()!; eq += x.pnl; peak = Math.max(peak, eq); dd = Math.max(dd, 1 - eq / peak); curve.push([x.t1, eq]); trades.push(x.tr); }
  };
  for (const k of cands) {
    settle(k.t);
    if ((busy[k.mkt] || 0) > k.t || open.length >= q.maxPos) continue;
    const cr = k.cls === 'crypto'; if (cr && open.filter(x => x.cr).length >= 3) continue;
    const risk = eq * q.risk / 100 * (eq < peak * 0.9 ? 0.5 : 1), pnl = risk * k.R;
    busy[k.mkt] = k.t1;
    open.push({ t1: k.t1, pnl, cr, tr: { mkt: k.mkt, tf: k.tf, side: k.side, t0: k.t, t1: k.t1, entry: k.entry, exit: k.exit, R: k.R, pnl, why: k.why, snap: k.snap, q: k.q } });
  }
  settle(Infinity);
  const Rs = trades.map(x => x.R), wins = Rs.filter(r => r > 0);
  const bhv = Object.values(bh);
  return {
    trades, curve, start: q.capital, end: eq, ret: eq / q.capital - 1, dd, n: trades.length, win: Rs.length ? wins.length / Rs.length : 0,
    avgR: Rs.length ? Rs.reduce((a, b) => a + b, 0) / Rs.length : 0, pf: profitFactor(trades), bh: bhv.length ? bhv.reduce((a, b) => a + b, 0) / bhv.length : 0, bhBy: bh,
    snaps: [...used].sort(), blocked, noSnap, newsFrom: isFinite(newsFrom) ? newsFrom : null, newsN: newsItems.length, firstSnap: snaps[0]?.cutoff,
  };
}
function profitFactor(tr: BtTrade[]) { const g = tr.filter(x => x.pnl > 0).reduce((a, x) => a + x.pnl, 0), l = -tr.filter(x => x.pnl < 0).reduce((a, x) => a + x.pnl, 0); return l ? g / l : g ? 99 : 0; }
// ungefährer Ausstiegskurs aus R (nur für die Anzeige)
function exitPx(entry: number, side: number, a: number, R: number, cls: string) { const d = MGMT.sl * a; return entry + side * (R + 2 * COST[cls as keyof typeof COST] * entry / d) * d; }
function ym(t: number) { const d = new Date(t * 1000); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; }
