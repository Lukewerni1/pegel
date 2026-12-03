// Zentraler App-Zustand: wird lokal gespeichert und – wenn angemeldet – mit Supabase abgeglichen.
import { useSyncExternalStore } from 'react';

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
function load(): State {
  try { const s = JSON.parse(localStorage.getItem(KEY) || ''); if (s && s.v === 1) { const f = fresh(); return { ...f, ...s, juno: { ...f.juno, ...s.juno }, ui: { ...f.ui, ...s.ui } }; } } catch { /* neu */ }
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
export function replace(s: State) { state = s; localStorage.setItem(KEY, JSON.stringify(s)); ls.forEach(f => f()); }
export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(cb => { ls.add(cb); return () => ls.delete(cb); }, () => sel(state));
}
export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
export function addLog(s: State, text: string) { s.log.unshift({ t: Date.now() / 1000, text }); s.log = s.log.slice(0, 300); }
