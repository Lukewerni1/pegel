// Zentraler App-Zustand: wird lokal gespeichert und – wenn angemeldet – mit Supabase abgeglichen.
import { useSyncExternalStore } from 'react';
import { BY_ID } from './markets';

export type Side = 1 | -1;
export interface TpLevel { px: number; pct: number; done?: boolean; }
export interface Position {
  id: string; mkt: string; side: Side; qty: number; entry: number; lev: number; margin: number; t: number;
  sl?: number; tps: TpLevel[]; be?: { trigger: number; done?: boolean }; trail?: { dist: number; after?: number; ext?: number; on?: boolean };
  exp?: number; by: 'du' | 'juno'; note?: string; realized: number; fees: number; qty0: number;
}
export interface Order {
  id: string; mkt: string; side: Side; type: 'limit' | 'stop'; px: number; qty: number; lev: number; t: number;
  sl?: number; tps: TpLevel[]; be?: Position['be']; trail?: Position['trail']; by: 'du' | 'juno'; note?: string; exp?: number;
}
export interface Closed { id: string; mkt: string; side: Side; qty: number; entry: number; exit: number; pnl: number; t0: number; t1: number; why: string; by: 'du' | 'juno'; lev: number; note?: string; }
export interface Rec {
  id: string; mkt: string; tf: string; t: number; side: Side; q: number; entry: number; sl: number; tp1: number; trail: number; hold: number;
  reasons: string[]; news?: string; status: 'neu' | 'übernommen' | 'verworfen' | 'abgelaufen' | 'ausgeführt'; level: string;
}
export interface Msg { id: string; from: 'du' | 'juno'; text: string; t: number; card?: any; }
export type Mode = 'berater' | 'copilot' | 'autopilot';
export interface State {
  v: number;
  cash: number; start: number; positions: Position[]; orders: Order[]; history: Closed[]; equity: [number, number][];
  juno: { mode: Mode; on: boolean; level: 'vorsichtig' | 'normal' | 'aktiv'; risk: number; maxPos: number; maxDayLoss: number; maxLev: number;
          markets: string[]; tfs: string[]; news: boolean; lastScan: Record<string, number>; };
  watch: string[]; recs: Rec[]; chat: Msg[]; log: { t: number; text: string }[];
  ui: { mkt: string; tf: string; ind: string[] };
  updated: number; lastSeen: number;
}
const KEY = 'pegel_state_v1';
export const DEFAULT_MARKETS = ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'AAPL', 'NVDA', 'TSLA', 'MSFT', 'SPY', 'QQQ', 'XAU', 'XAG', 'CL', 'EURUSD', 'GBPUSD', 'USDJPY'];
export function fresh(): State {
  return {
    v: 1, cash: 10000, start: 10000, positions: [], orders: [], history: [], equity: [],
    juno: { mode: 'berater', on: true, level: 'normal', risk: 1, maxPos: 5, maxDayLoss: 4, maxLev: 10, markets: DEFAULT_MARKETS.slice(), tfs: ['1h', '4h', '1d'], news: true, lastScan: {} },
    watch: ['BTC', 'ETH', 'SOL', 'NVDA', 'AAPL', 'TSLA', 'XAU', 'EURUSD', 'SPY'], recs: [], chat: [], log: [],
    ui: { mkt: 'BTC', tf: '1h', ind: ['ema20', 'ema50', 'vol'] }, updated: Date.now(), lastSeen: Date.now() / 1000,
  };
}
/** Gespeicherte Daten (Browser oder Cloud) streng prüfen: kaputte oder manipulierte Einträge werden verworfen, Grenzen eingehalten. */
const num = (x: any, lo = -Infinity, hi = Infinity) => typeof x === 'number' && isFinite(x) && x >= lo && x <= hi;
const clamp = (x: any, lo: number, hi: number, d: number) => num(x) ? Math.min(hi, Math.max(lo, x)) : d;
const arr = (x: any, n: number) => Array.isArray(x) ? x.slice(0, n) : [];
const okRisk = (p: any) => (p.sl === undefined || p.sl === null || num(p.sl, 1e-12)) && Array.isArray(p.tps) && p.tps.length <= 3 && p.tps.every((t: any) => num(t?.px, 1e-12) && num(t?.pct, 1e-9, 100))
  && (!p.trail || num(p.trail.dist, 1e-12)) && (!p.be || num(p.be.trigger, 1e-12));
const okTrade = (p: any) => p && typeof p.id === 'string' && BY_ID[p.mkt] && (p.side === 1 || p.side === -1) && num(p.qty, 0) && num(p.lev, 1, 50) && okRisk(p);
export function sanitize(raw: any): State {
  const f = fresh();
  if (!raw || typeof raw !== 'object' || raw.v !== 1 || !num(raw.cash, 0) || !num(raw.start, 1)) return f;
  const j = raw.juno || {};
  return {
    ...f,
    cash: raw.cash, start: raw.start, updated: num(raw.updated) ? raw.updated : Date.now(), lastSeen: num(raw.lastSeen) ? Math.min(raw.lastSeen, Date.now() / 1000) : Date.now() / 1000,
    positions: arr(raw.positions, 200).filter((p: any) => okTrade(p) && num(p.entry, 1e-12) && num(p.margin, 0) && num(p.qty0, 0)),
    orders: arr(raw.orders, 200).filter((o: any) => okTrade(o) && num(o.px, 1e-12) && (o.type === 'limit' || o.type === 'stop')),
    history: arr(raw.history, 1000).filter((h: any) => h && num(h.pnl) && BY_ID[h.mkt]),
    equity: arr(raw.equity, 3000).filter((e: any) => Array.isArray(e) && num(e[0]) && num(e[1])),
    juno: {
      ...f.juno,
      mode: ['berater', 'copilot', 'autopilot'].includes(j.mode) ? j.mode : f.juno.mode, on: j.on !== false,
      level: ['vorsichtig', 'normal', 'aktiv'].includes(j.level) ? j.level : f.juno.level,
      risk: clamp(j.risk, 0.25, 3, 1), maxPos: Math.round(clamp(j.maxPos, 1, 10, 5)), maxDayLoss: clamp(j.maxDayLoss, 1, 10, 4), maxLev: Math.round(clamp(j.maxLev, 1, 20, 10)),
      markets: arr(j.markets, 200).filter((m: any) => BY_ID[m]), tfs: arr(j.tfs, 4).filter((t: any) => ['15m', '1h', '4h', '1d'].includes(t)), news: j.news !== false,
      lastScan: j.lastScan && typeof j.lastScan === 'object' ? j.lastScan : {},
    },
    watch: arr(raw.watch, 200).filter((m: any) => BY_ID[m]), recs: arr(raw.recs, 300).filter((r: any) => r && BY_ID[r.mkt] && Array.isArray(r.reasons)),
    chat: arr(raw.chat, 200).filter((m: any) => m && typeof m.text === 'string' && (m.from === 'du' || m.from === 'juno')).map((m: any) => ({ ...m, text: m.text.slice(0, 4000) })),
    log: arr(raw.log, 500).filter((l: any) => l && typeof l.text === 'string'),
    ui: { ...f.ui, ...(raw.ui && typeof raw.ui === 'object' ? { mkt: BY_ID[raw.ui.mkt] ? raw.ui.mkt : f.ui.mkt, tf: typeof raw.ui.tf === 'string' ? raw.ui.tf : f.ui.tf, ind: arr(raw.ui.ind, 10).filter((x: any) => typeof x === 'string') } : {}) },
  };
}
function load(): State {
  try { const s = JSON.parse(localStorage.getItem(KEY) || ''); if (s && s.v === 1) return sanitize(s); } catch { /* neu */ }
  return fresh();
}
let state: State = load();
const ls = new Set<() => void>();
let saveT: any = 0;
export const onSave = new Set<(s: State) => void>();
export function get() { return state; }
export function set(fn: (s: State) => void | State, quiet = false) {
  const next = structuredClone(state); const r = fn(next); state = (r || next) as State; state.updated = Date.now();
  ls.forEach(f => f());
  clearTimeout(saveT); saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* voll */ } if (!quiet) onSave.forEach(f => f(state)); }, 400);
}
export function replace(raw: State) { const s = sanitize(raw); state = s; localStorage.setItem(KEY, JSON.stringify(s)); ls.forEach(f => f()); }
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(cb => { ls.add(cb); return () => ls.delete(cb); }, () => sel(state));
}
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export function addLog(s: State, text: string) { s.log.unshift({ t: Date.now() / 1000, text }); s.log = s.log.slice(0, 300); }
