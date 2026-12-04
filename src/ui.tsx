import { useEffect, useState, useSyncExternalStore } from 'react';
import { watch, last } from './lib/data';
import { onLive, live } from './lib/juno';
import { onAuth, auth } from './lib/cloud';
import { onNews } from './lib/news';

export function useRoute(): string[] {
  const [h, setH] = useState(location.hash);
  useEffect(() => { const f = () => { setH(location.hash); window.scrollTo(0, 0); }; window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  return h.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
}
export const go = (p: string) => { location.hash = '#/' + p; };

/** Live-Preis eines Marktes */
export function usePrice(id: string | undefined): number | undefined {
  const [p, setP] = useState(id ? last[id]?.p : undefined);
  useEffect(() => { if (!id) return; setP(last[id]?.p); return watch(id, x => setP(x)); }, [id]);
  return p;
}
/** Live-Preise mehrerer Märkte (gedrosselt) */
export function usePrices(ids: string[]): Record<string, number> {
  const [, force] = useState(0);
  useEffect(() => {
    let dirty = false; const t = setInterval(() => { if (dirty) { dirty = false; force(x => x + 1); } }, 1000);
    const offs = ids.map(id => watch(id, () => { dirty = true; }));
    return () => { clearInterval(t); offs.forEach(f => f()); };
  }, [ids.join()]);
  const out: Record<string, number> = {}; for (const id of ids) if (last[id]) out[id] = last[id].p; return out;
}
let liveV = 0; onLive(() => { liveV++; });
export function useLive() { useSyncExternalStore(f => onLive(f), () => liveV); return live; }
let authV = 0; onAuth(() => { authV++; });
export function useAuth() { useSyncExternalStore(f => onAuth(f), () => authV); return auth; }
let newsV = 0; onNews(() => { newsV++; });
export function useNewsV() { return useSyncExternalStore(f => onNews(f), () => newsV); }

// Kurzmeldungen
let toastFn: (s: string) => void = () => {};
export const toast = (s: string) => toastFn(s);
export function Toasts() {
  const [m, setM] = useState<string | null>(null);
  useEffect(() => { let t: any; toastFn = s => { setM(s); clearTimeout(t); t = setTimeout(() => setM(null), 3200); }; }, []);
  return m ? <div className="toast" role="status">{m}</div> : null;
}

export const usd = (x: number, d = 2) => (x < 0 ? '−' : '') + Math.abs(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' $';
export const sgnUsd = (x: number) => (x > 0 ? '+' : '') + usd(x);
export const pc = (x: number, d = 2) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x * 100).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }) + ' %';
export const cls = (x: number) => x > 0 ? 'up' : x < 0 ? 'down' : '';
export const dt = (t: number, withTime = true) => new Date(t * 1000).toLocaleString('de-DE', withTime ? { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', year: 'numeric' });
export const ago = (t: number) => { const s = Date.now() / 1000 - t; return s < 60 ? 'gerade eben' : s < 3600 ? `vor ${Math.floor(s / 60)} Min.` : s < 86400 ? `vor ${Math.floor(s / 3600)} Std.` : `vor ${Math.floor(s / 86400)} Tg.`; };
export function md(s: string) { // **fett** -> <b>
  return s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p);
}

const P: Record<string, string> = {
  markt: 'M3 3v18h18M7 15l4-4 3 3 6-6',
  handel: 'M7 4v16M7 8h-2v8h2M17 4v16M17 6h-2v6h2',
  juno: 'M12 3v3M6 8h12a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3zM9 13v1M15 13v1',
  depot: 'M3 7h18v13H3zM3 7l2-3h14l2 3M12 11v5',
  backtest: 'M12 8v4l3 2M3 12a9 9 0 1 0 3-6.7M3 4v4h4',
  news: 'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5',
  konto: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  mehr: 'M5 12h.01M12 12h.01M19 12h.01',
};
export function Icon({ n }: { n: string }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={P[n]} /></svg>;
}
export function Disclaimer() {
  return <p className="small muted" style={{ marginTop: 28 }}>Pegel ist eine Lern- und Simulationsumgebung mit Spielgeld. Juno trifft Wahrscheinlichkeitsaussagen auf Basis vergangener Kurse – keine Anlageberatung, keine Gewinngarantie. Vergangene Ergebnisse sind kein verlässlicher Hinweis auf künftige.</p>;
}

// Rundes Markt-Logo (eigene Farbe je Markt, Kürzel statt fremder Markenlogos)
const AVA_COL: Record<string, string[]> = {
  crypto: ['#f2a900', '#6c5ce7', '#1f8ef1', '#00a37a', '#e8590c', '#3b3b3b', '#c2255c', '#0c8599'],
  stock: ['#1c1c1c', '#2f5bd3', '#0b7a5a', '#7a4bd8', '#b3261e', '#3d5a80', '#5f6b00', '#9c4a00'],
  cmd: ['#b8860b', '#8a8f98', '#6b4f2a', '#2e6f40'],
  fx: ['#24527a', '#3f6d4e', '#6d3f5b', '#4b4b8f'],
};
const AVA_FIX: Record<string, string> = { BTC: '#f7931a', ETH: '#627eea', SOL: '#7b3fe4', XRP: '#23292f', BNB: '#e0a800', DOGE: '#c2a633', ADA: '#0033ad', XAU: '#c9a227', XAG: '#8a9099' };
export function Ava({ id, cls = 'crypto', size = 40 }: { id: string; cls?: string; size?: number }) {
  let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const pal = AVA_COL[cls] || AVA_COL.stock, bg = AVA_FIX[id] || pal[h % pal.length];
  const txt = cls === 'fx' ? id.slice(0, 3) : id.replace(/USDT?$/, '').slice(0, id.length > 4 ? 3 : 4);
  return <span className="ava" style={{ width: size, height: size, background: bg, fontSize: size * (txt.length > 3 ? .27 : txt.length > 2 ? .31 : .38) }}>{txt}</span>;
}
/** Schlichte Linie (Depotverlauf) */
export function Spark({ pts, h = 90 }: { pts: number[]; h?: number }) {
  if (pts.length < 3) return null;
  const w = 600, lo = Math.min(...pts), hi = Math.max(...pts), r = hi - lo;
  if (r < Math.abs(hi) * 1e-6) return null;
  const xy = pts.map((p, i) => [i / (pts.length - 1) * w, h - 6 - (p - lo) / r * (h - 12)]);
  const d = xy.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join(' ');
  const col = pts[pts.length - 1] >= pts[0] ? 'var(--up)' : 'var(--down)';
  return <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ height: h }}>
    <path d={d + ` L${w} ${h} L0 ${h} Z`} fill={col} opacity=".07" />
    <path d={d} fill="none" stroke={col} strokeWidth="2.2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
  </svg>;
}
