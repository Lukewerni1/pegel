// Eigene Canvas-Chart-Engine: Kerzen, Volumen, Indikatoren, Linien (Einstieg/Stop/Ziel), Trade-Markierungen, Verschieben + Zoomen (Maus und Touch).
import { useEffect, useMemo, useRef } from 'react';
import type { Candle } from '../lib/data';
import { compute } from '../lib/indicators';

export interface Line { price: number; color: string; label: string; dash?: boolean; }
export interface Marker { t: number; price: number; side: 1 | -1; kind: 'in' | 'out'; label?: string; win?: boolean; }
interface Props { candles: Candle[]; tfSec: number; ind?: string[]; lines?: Line[]; markers?: Marker[]; height?: number; onNeedMore?: () => void; equity?: boolean; decimals?: number; }

const C = { up: '#08965c', down: '#e2382f', grid: '#f3f3f1', axis: '#8a8a86', text: '#1a1a1a', cross: '#9a9a96', e20: '#e07b00', e50: '#2c5fd6', e200: '#7a3fbf', bb: '#9aa3ad' };
const FONT = '11px -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export function fmtPx(p: number, dec?: number) {
  if (!isFinite(p)) return '–';
  const d = dec ?? (p >= 1000 ? 2 : p >= 10 ? 3 : p >= 1 ? 4 : p >= 0.01 ? 5 : 8);
  return p.toLocaleString('de-DE', { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d });
}
function fmtTime(t: number, sec: number) {
  const d = new Date(t * 1000);
  if (sec >= 86400) return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
  return d.toLocaleString('de-DE', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

export default function Chart({ candles, tfSec, ind = [], lines = [], markers = [], height = 420, onNeedMore, equity, decimals }: Props) {
  const ref = useRef<HTMLCanvasElement>(null), wrap = useRef<HTMLDivElement>(null);
  const v = useRef({ right: 0, bw: 8, follow: true, mx: -1, my: -1, n: 0, drag: null as null | { x: number; right: number }, pinch: null as null | { d: number; bw: number } });
  const data = useMemo(() => compute(candles, ind), [candles, ind.join()]);
  const sub = ind.includes('rsi') ? 'rsi' : ind.includes('macd') ? 'macd' : null;
  const props = useRef({ candles, data, lines, markers, sub, tfSec, equity, decimals, ind, height });
  props.current = { candles, data, lines, markers, sub, tfSec, equity, decimals, ind, height };
  const dr = useRef<() => void>(() => {});
  const needMore = useRef(onNeedMore); needMore.current = onNeedMore;

  // Bei neuen Daten: am rechten Rand bleiben, wenn man ihm folgte; bei vorne angehängter Historie die Ansicht halten
  useEffect(() => {
    const s = v.current, n = candles.length;
    if (s.n && n > s.n && candles.length && !s.follow) { /* Historie vorne angehängt? */ s.right += n - s.n; }
    if (s.follow || !s.n) s.right = n - 1 + 3;
    if (props.current.equity && wrap.current) { s.bw = Math.max(1.5, Math.min(40, (wrap.current.clientWidth - 64) / Math.max(2, n + 1))); s.right = n - 1 + 0.5; }
    s.n = n; dr.current();
  }, [candles]);
  useEffect(() => { draw(); }, [lines, markers, data, sub]);

  function draw() {
    const cv = ref.current, w = wrap.current; if (!cv || !w) return;
    const dpr = window.devicePixelRatio || 1, W = w.clientWidth, H = props.current.height;
    if (cv.width !== W * dpr || cv.height !== H * dpr) { cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    const g = cv.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.font = FONT;
    const { candles: cs, data: D, lines: L, markers: M, sub: S, tfSec: sec, equity: eqMode, decimals: dec } = props.current;
    const s = v.current, AX = 64, TX = 20, subH = S ? Math.round(H * 0.2) : 0, PW = W - AX, PH = H - TX - subH;
    if (!cs.length) { g.fillStyle = C.axis; g.fillText('Lade Kurse …', 12, 20); return; }
    const vis = PW / s.bw, i1 = Math.min(cs.length - 1, Math.floor(s.right)), i0 = Math.max(0, Math.ceil(s.right - vis));
    let lo = Infinity, hi = -Infinity;
    for (let i = i0; i <= i1; i++) { lo = Math.min(lo, cs[i].l); hi = Math.max(hi, cs[i].h); }
    if (!isFinite(lo)) { lo = cs[cs.length - 1].l; hi = cs[cs.length - 1].h; }
    for (const l of L) if (l.price > lo - (hi - lo) * 0.25 && l.price < hi + (hi - lo) * 0.25) { lo = Math.min(lo, l.price); hi = Math.max(hi, l.price); }
    const pad = (hi - lo) * 0.08 || hi * 0.01; lo -= pad; hi += pad;
    const volH = props.current.ind.includes('vol') && !eqMode ? PH * 0.16 : 0;
    const y = (p: number) => 6 + (hi - p) / (hi - lo) * (PH - 12 - volH);
    const x = (i: number) => PW - (s.right - i) * s.bw - s.bw / 2;
    // Raster + Preisachse
    const step = niceStep((hi - lo) / Math.max(3, PH / 60));
    g.fillStyle = C.axis; g.strokeStyle = C.grid; g.lineWidth = 1; g.textBaseline = 'middle';
    for (let p = Math.ceil(lo / step) * step; p <= hi; p += step) { const yy = Math.round(y(p)) + 0.5; g.beginPath(); g.moveTo(0, yy); g.lineTo(PW, yy); g.stroke(); g.fillText(fmtPx(p, dec), PW + 6, yy); }
    // Zeitachse
    const every = Math.max(1, Math.round(110 / s.bw)); g.textBaseline = 'top';
    for (let i = i0 - (i0 % every); i <= i1; i += every) { if (i < i0) continue; const xx = Math.round(x(i)) + 0.5; g.strokeStyle = C.grid; g.beginPath(); g.moveTo(xx, 0); g.lineTo(xx, PH + subH); g.stroke(); g.fillStyle = C.axis; g.fillText(fmtTime(cs[i].t, sec), xx - 30, H - TX + 4); }
    g.save(); g.beginPath(); g.rect(0, 0, PW, PH); g.clip();
    // Volumen
    if (volH) {
      let vm = 0; for (let i = i0; i <= i1; i++) vm = Math.max(vm, cs[i].v);
      for (let i = i0; i <= i1; i++) { const h = vm ? cs[i].v / vm * volH : 0; g.fillStyle = cs[i].c >= cs[i].o ? 'rgba(18,128,92,.18)' : 'rgba(200,56,44,.18)'; g.fillRect(x(i) - s.bw * 0.35, PH - h, Math.max(1, s.bw * 0.7), h); }
    }
    if (eqMode) { // Linienchart (z. B. Kontoverlauf)
      g.strokeStyle = C.text; g.lineWidth = 1.6; g.beginPath(); for (let i = i0; i <= i1; i++) { i === i0 ? g.moveTo(x(i), y(cs[i].c)) : g.lineTo(x(i), y(cs[i].c)); } g.stroke();
    } else {
      // Kerzen
      const bw = Math.max(1, s.bw * 0.7);
      for (let i = i0; i <= i1; i++) {
        const k = cs[i], up = k.c >= k.o, xx = Math.round(x(i)); g.strokeStyle = g.fillStyle = up ? C.up : C.down;
        g.beginPath(); g.moveTo(xx + 0.5, y(k.h)); g.lineTo(xx + 0.5, y(k.l)); g.stroke();
        const yo = y(k.o), yc = y(k.c), top = Math.min(yo, yc), hh = Math.max(1, Math.abs(yo - yc));
        if (bw >= 3) g.fillRect(Math.round(xx - bw / 2) + 0.5, top, Math.round(bw), hh); else g.fillRect(xx, top, 1, hh);
      }
    }
    // Indikatoren
    const line = (arr: number[], col: string, wd = 1.3) => { g.strokeStyle = col; g.lineWidth = wd; g.beginPath(); let on = false; for (let i = i0; i <= i1; i++) { const p = arr[i]; if (!isFinite(p)) { on = false; continue; } on ? g.lineTo(x(i), y(p)) : g.moveTo(x(i), y(p)); on = true; } g.stroke(); };
    if (D.bb) { line(D.bb.up, C.bb, 1); line(D.bb.lo, C.bb, 1); line(D.bb.m, C.bb, 1); }
    if (D.ema20) line(D.ema20, C.e20); if (D.ema50) line(D.ema50, C.e50); if (D.ema200) line(D.ema200, C.e200);
    // Markierungen
    for (const m of M) {
      const i = idxOf(cs, m.t); if (i < i0 - 1 || i > i1 + 1) continue;
      const xx = x(i), yy = y(m.price), col = m.kind === 'in' ? (m.side > 0 ? C.up : C.down) : (m.win ? C.up : C.down);
      g.fillStyle = col; g.beginPath();
      if (m.kind === 'in') { const d = m.side > 0 ? 1 : -1; g.moveTo(xx, yy + d * 3); g.lineTo(xx - 5, yy + d * 11); g.lineTo(xx + 5, yy + d * 11); }
      else { g.arc(xx, yy, 3.5, 0, 7); }
      g.fill();
    }
    g.restore();
    // Linien (Einstieg, Stop, Ziel …)
    for (const l of L) {
      const yy = Math.round(y(l.price)) + 0.5; if (yy < 0 || yy > PH) continue;
      g.strokeStyle = l.color; g.lineWidth = 1; g.setLineDash(l.dash ? [5, 4] : []); g.beginPath(); g.moveTo(0, yy); g.lineTo(PW, yy); g.stroke(); g.setLineDash([]);
      g.font = FONT; const tw = g.measureText(l.label).width + 8; g.fillStyle = '#fff'; g.fillRect(PW - tw - 4, yy - 9, tw, 16); g.strokeRect(PW - tw - 4 + 0.5, yy - 9 + 0.5, tw - 1, 15);
      g.fillStyle = l.color; g.textBaseline = 'middle'; g.fillText(l.label, PW - tw, yy);
      g.fillStyle = l.color; g.fillRect(PW, yy - 8, AX, 16); g.fillStyle = '#fff'; g.fillText(fmtPx(l.price, dec), PW + 6, yy);
    }
    // Letzter Kurs
    const lk = cs[cs.length - 1], ly = Math.round(y(lk.c)) + 0.5;
    if (ly > 0 && ly < PH) { g.strokeStyle = lk.c >= lk.o ? C.up : C.down; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(0, ly); g.lineTo(PW, ly); g.stroke(); g.setLineDash([]);
      g.fillStyle = lk.c >= lk.o ? C.up : C.down; g.fillRect(PW, ly - 9, AX, 18); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.font = '600 ' + FONT; g.fillText(fmtPx(lk.c, dec), PW + 6, ly); g.font = FONT; }
    // Unteres Fenster: RSI / MACD
    if (S) {
      const top = PH + 1, sh = subH - 2; g.strokeStyle = '#e4e4e0'; g.beginPath(); g.moveTo(0, top + 0.5); g.lineTo(W, top + 0.5); g.stroke();
      g.save(); g.beginPath(); g.rect(0, top, PW, sh); g.clip();
      if (S === 'rsi') {
        const yr = (r: number) => top + 4 + (100 - r) / 100 * (sh - 8);
        g.fillStyle = 'rgba(0,0,0,.03)'; g.fillRect(0, yr(70), PW, yr(30) - yr(70));
        g.strokeStyle = '#d0d0cc'; g.setLineDash([3, 3]); [30, 70].forEach(r => { g.beginPath(); g.moveTo(0, yr(r)); g.lineTo(PW, yr(r)); g.stroke(); }); g.setLineDash([]);
        g.strokeStyle = '#6b4fbb'; g.lineWidth = 1.3; g.beginPath(); let on = false; for (let i = i0; i <= i1; i++) { const r = D.rsi[i]; if (!isFinite(r)) continue; on ? g.lineTo(x(i), yr(r)) : g.moveTo(x(i), yr(r)); on = true; } g.stroke();
        g.restore(); g.fillStyle = C.axis; g.textBaseline = 'middle'; g.fillText('RSI ' + (D.rsi[i1]?.toFixed(1) ?? ''), 6, top + 10); [30, 70].forEach(r => g.fillText(String(r), PW + 6, yr(r)));
      } else {
        let mx = 0; for (let i = i0; i <= i1; i++) mx = Math.max(mx, Math.abs(D.macd.m[i] || 0), Math.abs(D.macd.s[i] || 0));
        const ym = (q: number) => top + sh / 2 - q / (mx || 1) * (sh / 2 - 4);
        for (let i = i0; i <= i1; i++) { const h = D.macd.h[i]; if (!isFinite(h)) continue; g.fillStyle = h >= 0 ? 'rgba(18,128,92,.45)' : 'rgba(200,56,44,.45)'; const y0 = ym(0), y1 = ym(h); g.fillRect(x(i) - s.bw * 0.3, Math.min(y0, y1), Math.max(1, s.bw * 0.6), Math.abs(y1 - y0)); }
        const ln = (arr: number[], col: string) => { g.strokeStyle = col; g.lineWidth = 1.2; g.beginPath(); let on = false; for (let i = i0; i <= i1; i++) { if (!isFinite(arr[i])) continue; on ? g.lineTo(x(i), ym(arr[i])) : g.moveTo(x(i), ym(arr[i])); on = true; } g.stroke(); };
        ln(D.macd.m, C.e50); ln(D.macd.s, C.e20); g.restore(); g.fillStyle = C.axis; g.textBaseline = 'middle'; g.fillText('MACD 12/26/9', 6, top + 10);
      }
    }
    // Fadenkreuz + Werte
    const hi_ = s.mx >= 0 && s.mx < PW && s.my >= 0 && s.my < PH + subH;
    const ii = hi_ ? Math.round(s.right - (PW - s.mx - s.bw / 2) / s.bw) : i1;
    const k = cs[Math.max(0, Math.min(cs.length - 1, ii))];
    if (hi_) {
      g.strokeStyle = C.cross; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(Math.round(x(ii)) + 0.5, 0); g.lineTo(Math.round(x(ii)) + 0.5, PH + subH); g.moveTo(0, s.my + 0.5); g.lineTo(PW, s.my + 0.5); g.stroke(); g.setLineDash([]);
      if (s.my < PH) { const p = hi - (s.my - 6) / (PH - 12 - volH) * (hi - lo); g.fillStyle = '#1a1a1a'; g.fillRect(PW, s.my - 9, AX, 18); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.fillText(fmtPx(p, dec), PW + 6, s.my); }
      const tl = fmtTime(k.t, sec), tw = g.measureText(tl).width + 10; g.fillStyle = '#1a1a1a'; g.fillRect(x(ii) - tw / 2, H - TX, tw, TX); g.fillStyle = '#fff'; g.textBaseline = 'top'; g.fillText(tl, x(ii) - tw / 2 + 5, H - TX + 4);
    }
    if (k && !eqMode) {
      const ch = (k.c / k.o - 1) * 100; g.textBaseline = 'top'; g.font = FONT;
      const parts: [string, string][] = [['O', fmtPx(k.o, dec)], ['H', fmtPx(k.h, dec)], ['T', fmtPx(k.l, dec)], ['S', fmtPx(k.c, dec)], ['', (ch >= 0 ? '+' : '') + ch.toFixed(2) + ' %']];
      let xx = 8; g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(4, 4, 330, 16);
      for (const [a, b] of parts) { if (a) { g.fillStyle = C.axis; g.fillText(a, xx, 7); xx += g.measureText(a).width + 3; } g.fillStyle = a ? C.text : ch >= 0 ? C.up : C.down; g.fillText(b, xx, 7); xx += g.measureText(b).width + 10; }
    }
    if (i0 === 0 && cs.length && needMore.current) { const f = needMore.current; needMore.current = undefined; f(); }
  }
  dr.current = draw;
  useEffect(() => {
    const cv = ref.current!, s = v.current;
    const pos = (e: { clientX: number; clientY: number }) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const clampR = () => { const n = props.current.candles.length; s.right = Math.max(10, Math.min(n - 1 + Math.floor((cv.clientWidth - 64) / s.bw * 0.6), s.right)); s.follow = s.right >= n - 1; };
    const zoom = (f: number, ax: number) => { const PW = cv.clientWidth - 64, nb = Math.max(1.5, Math.min(40, s.bw * f)); const iAt = s.right - (PW - ax) / s.bw; s.bw = nb; s.right = iAt + (PW - ax) / nb; clampR(); dr.current(); };
    const md = (e: MouseEvent) => { s.drag = { x: e.clientX, right: s.right }; };
    const mm = (e: MouseEvent) => { const [px, py] = pos(e); s.mx = px; s.my = py; if (s.drag) { s.right = s.drag.right - (e.clientX - s.drag.x) / s.bw; clampR(); } dr.current(); };
    const mu = () => { s.drag = null; };
    const ml = () => { s.mx = -1; s.drag = null; dr.current(); };
    const wh = (e: WheelEvent) => { e.preventDefault(); const [px] = pos(e); if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { s.right += e.deltaX / s.bw; clampR(); dr.current(); } else zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, px); };
    const ts = (e: TouchEvent) => { if (e.touches.length === 1) { s.drag = { x: e.touches[0].clientX, right: s.right }; const [px, py] = pos(e.touches[0]); s.mx = px; s.my = py; }
      else if (e.touches.length === 2) { s.drag = null; s.pinch = { d: Math.abs(e.touches[0].clientX - e.touches[1].clientX), bw: s.bw }; } };
    const tm = (e: TouchEvent) => { e.preventDefault();
      if (e.touches.length === 2 && s.pinch) { const d = Math.abs(e.touches[0].clientX - e.touches[1].clientX); const [ax] = pos({ clientX: (e.touches[0].clientX + e.touches[1].clientX) / 2, clientY: 0 }); zoom((s.pinch.bw * d / Math.max(20, s.pinch.d)) / s.bw, ax); }
      else if (e.touches.length === 1 && s.drag) { s.right = s.drag.right - (e.touches[0].clientX - s.drag.x) / s.bw; clampR(); const [px, py] = pos(e.touches[0]); s.mx = px; s.my = py; dr.current(); } };
    const te = () => { s.drag = null; s.pinch = null; s.mx = -1; dr.current(); };
    cv.addEventListener('mousedown', md); window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu); cv.addEventListener('mouseleave', ml);
    cv.addEventListener('wheel', wh, { passive: false }); cv.addEventListener('touchstart', ts, { passive: true }); cv.addEventListener('touchmove', tm, { passive: false }); cv.addEventListener('touchend', te);
    const ro = new ResizeObserver(() => dr.current()); ro.observe(wrap.current!);
    return () => { cv.removeEventListener('mousedown', md); window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); cv.removeEventListener('mouseleave', ml);
      cv.removeEventListener('wheel', wh); cv.removeEventListener('touchstart', ts); cv.removeEventListener('touchmove', tm); cv.removeEventListener('touchend', te); ro.disconnect(); };
  }, [height]);
  return <div ref={wrap} className="chart" style={{ height }}><canvas ref={ref} /></div>;
}
function niceStep(raw: number) { const p = 10 ** Math.floor(Math.log10(raw || 1)), f = raw / p; return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; }
function idxOf(cs: Candle[], t: number) { let a = 0, b = cs.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (cs[m].t <= t) a = m; else b = m - 1; } return a; }
