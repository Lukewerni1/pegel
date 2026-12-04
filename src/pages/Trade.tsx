import { useEffect, useMemo, useRef, useState } from 'react';
import Chart, { fmtPx, Line, Marker } from '../components/Chart';
import { BY_ID, CHART_TFS, TF_SEC, MAX_LEV, CLS_NAME } from '../lib/markets';
import { recent, candles as loadRange, Candle, stats } from '../lib/data';
import { useStore, set, get, Side, TpLevel } from '../lib/store';
import { placeOrder, equity, FEE, liqPrice, closePosition, cancelOrder, upnl } from '../lib/paper';
import { analyze, Signal, sizeFor, fmtHold } from '../lib/juno';
import { IND } from '../lib/indicators';
import { usePrice, go, toast, usd, sgnUsd, cls, Disclaimer, Ava } from '../ui';
import Robot from '../components/Robot';

export default function Trade({ id }: { id: string }) {
  const m = BY_ID[id] || BY_ID.BTC;
  const ui = useStore(s => s.ui), positions = useStore(s => s.positions), orders = useStore(s => s.orders), history = useStore(s => s.history);
  const tf = ui.tf, ind = ui.ind;
  const [cs, setCs] = useState<Candle[]>([]), [err, setErr] = useState('');
  const [chg, setChg] = useState<number | null>(null);
  const px = usePrice(m.id);
  const [sig, setSig] = useState<Signal | null>(null), [asking, setAsking] = useState(false);
  const [plan, setPlan] = useState<Partial<Ticket> | null>(null);
  const loading = useRef(false);
  useEffect(() => { set(s => { s.ui.mkt = m.id; }, true); setSig(null); }, [m.id]);
  useEffect(() => {
    let on = true; setCs([]); setErr('');
    recent(m, tf, 500).then(c => on && setCs(c)).catch(e => on && setErr(e.message));
    stats([m]).then(r => on && setChg(r[m.id]?.chg ?? null));
    const t = setInterval(() => recent(m, tf, 3).then(c => on && setCs(old => merge(old, c))).catch(() => {}), 30000);
    return () => { on = false; clearInterval(t); };
  }, [m.id, tf]);
  // Live: letzte Kerze mit dem aktuellen Preis fortschreiben
  useEffect(() => {
    if (!px) return;
    setCs(old => {
      if (!old.length) return old; const sec = TF_SEC[tf], now = Date.now() / 1000, l = old[old.length - 1];
      if (now < l.t + sec) { const n = old.slice(); n[n.length - 1] = { ...l, c: px, h: Math.max(l.h, px), l: Math.min(l.l, px) }; return n; }
      const t = Math.floor(now / sec) * sec; return [...old, { t, o: l.c, h: Math.max(l.c, px), l: Math.min(l.c, px), c: px, v: 0, tb: NaN }];
    });
  }, [px]);
  const more = () => {
    if (loading.current || !cs.length) return; loading.current = true;
    const sec = TF_SEC[tf], end = cs[0].t;
    loadRange(m, tf, end - sec * 500, end).then(c => { if (c.length) setCs(old => [...c.filter(x => x.t < old[0].t), ...old]); }).finally(() => { setTimeout(() => { loading.current = false; }, 500); });
  };
  const mine = positions.filter(p => p.mkt === m.id), myOrders = orders.filter(o => o.mkt === m.id);
  const lines: Line[] = [];
  for (const p of mine) {
    lines.push({ price: p.entry, color: '#555', label: `${p.side > 0 ? 'Long' : 'Short'} ${p.by === 'juno' ? '(Juno)' : ''}` });
    if (p.sl) lines.push({ price: p.sl, color: '#e2382f', label: 'Stop', dash: true });
    p.tps.filter(t => !t.done).forEach((t, k) => lines.push({ price: t.px, color: '#08965c', label: `TP${k + 1} ${t.pct}%`, dash: true }));
    lines.push({ price: liqPrice(p), color: '#b26b00', label: 'Liquidation', dash: true });
  }
  for (const o of myOrders) lines.push({ price: o.px, color: '#2c5fd6', label: `${o.type === 'limit' ? 'Limit' : 'Stop'} ${o.side > 0 ? 'Kauf' : 'Verkauf'}`, dash: true });
  if (sig?.pass && !mine.length) { lines.push({ price: sig.sl, color: '#e2382f', label: 'Juno: Stop', dash: true }); lines.push({ price: sig.tp1, color: '#08965c', label: 'Juno: Ziel 1', dash: true }); }
  const markers: Marker[] = useMemo(() => history.filter(h => h.mkt === m.id).slice(0, 60).flatMap(h => [
    { t: h.t0, price: h.entry, side: h.side, kind: 'in' as const }, { t: h.t1, price: h.exit, side: h.side, kind: 'out' as const, win: h.pnl > 0 }]), [history, m.id]);
  const ask = async () => {
    const atf = ['15m', '1h', '4h', '1d'].includes(tf) && (tf !== '15m' || m.cls === 'crypto') ? tf : '4h';
    setAsking(true); try { setSig(await analyze(m.id, atf)); } catch (e: any) { toast('Analyse fehlgeschlagen: ' + e.message); } setAsking(false);
  };
  const usePlan = (s: Signal) => {
    const sz = sizeFor(s, get()); if (!sz) return;
    setPlan({ side: s.side, type: 'market', margin: +(sz.margin).toFixed(2), lev: sz.lev, sl: +s.sl.toPrecision(6), tps: [{ px: +s.tp1.toPrecision(6), pct: 50 }], be: true, trail: true, trailPct: +(s.trail / s.price * 100).toFixed(2), trailAfterTp1: true, note: `Juno-Plan ${s.tf}` });
    toast('Junos Plan ist in die Order übernommen – prüfen und bestätigen.');
  };
  return (
    <div>
      <div className="row between" style={{ alignItems: 'flex-end' }}>
        <div>
          <div className="row" style={{ gap: 12, flexWrap: 'nowrap' }}><Ava id={m.id} cls={m.cls} size={48} />
            <div><h1 style={{ margin: 0, fontSize: 24 }}>{m.name}</h1>
              <div className="row small muted" style={{ gap: 6 }}>{m.id} · {CLS_NAME[m.cls]}{!m.trained && <span className="chip" title="Juno hat diesen Markt nicht im Training gesehen">nicht trainiert</span>}</div></div></div>
          <div className="hero" style={{ margin: '14px 0 0' }}>
            <div className="big" style={{ fontSize: 38 }}>{px ? fmtPx(px) : cs.length ? fmtPx(cs[cs.length - 1].c) : '–'}</div>
            {chg !== null && <div className={'chg ' + (chg >= 0 ? 'up' : 'down')}>{chg >= 0 ? '▲' : '▼'} {Math.abs(chg).toFixed(2).replace('.', ',')} % <span className="muted" style={{ fontWeight: 500 }}>heute (24 Std.)</span></div>}
          </div>
        </div>
        <button className="btn dark" style={{ paddingLeft: 8 }} onClick={ask} disabled={asking}><span style={{ background: '#fff', borderRadius: 999, display: 'inline-flex', padding: 1 }}><Robot mood={asking ? 'think' : sig?.pass ? 'alert' : 'idle'} size={30} float={false} /></span>{asking ? 'Juno analysiert …' : 'Juno fragen'}</button>
      </div>
      <div className="trade-grid" style={{ marginTop: 14 }}>
        <div style={{ minWidth: 0 }}>
          <div className="row between" style={{ marginBottom: 8 }}>
            <div className="seg">{CHART_TFS.map(t => <button key={t} className={tf === t ? 'on' : ''} onClick={() => set(s => { s.ui.tf = t; })}>{t}</button>)}</div>
            <div className="row" style={{ gap: 4 }}>{Object.entries(IND).map(([k, n]) => <button key={k} className={'btn sm ' + (ind.includes(k) ? 'dark' : 'ghost')} onClick={() => set(s => { s.ui.ind = ind.includes(k) ? ind.filter(x => x !== k) : [...ind.filter(x => !((k === 'rsi' && x === 'macd') || (k === 'macd' && x === 'rsi'))), k]; })}>{n}</button>)}</div>
          </div>
          {err ? <div className="empty">{err}</div> : <Chart candles={cs} tfSec={TF_SEC[tf]} ind={ind} lines={lines} markers={markers} height={window.innerWidth < 820 ? 380 : 500} onNeedMore={more} />}
          {sig && <SignalCard s={sig} onUse={usePlan} onClose={() => setSig(null)} />}
          <div className="sec">
            <h2>Deine Positionen in {m.id}</h2>
            {!mine.length && !myOrders.length && <p className="small muted">Keine offene Position und keine wartende Order.</p>}
            {mine.map(p => { const pnl = px ? upnl(p, px) : 0; return (
              <div key={p.id} className="row between box" style={{ marginBottom: 8 }}>
                <div><b className={p.side > 0 ? 'up' : 'down'}>{p.side > 0 ? 'Long' : 'Short'} {p.lev}x</b> <span className="small muted">{p.by === 'juno' ? 'von Juno' : 'von dir'} · Einstieg {fmtPx(p.entry)}{p.sl ? ' · Stop ' + fmtPx(p.sl) : ''}</span></div>
                <div className="row"><b className={'num ' + cls(pnl)}>{sgnUsd(pnl)}</b><button className="btn sm" onClick={() => closePosition(p.id, 0.5)}>50 % schließen</button><button className="btn sm dark" onClick={() => closePosition(p.id)}>Schließen</button></div>
              </div>); })}
            {myOrders.map(o => <div key={o.id} className="row between box" style={{ marginBottom: 8 }}><span>{o.type === 'limit' ? 'Limit' : 'Stop'}-Order {o.side > 0 ? 'Long' : 'Short'} @ {fmtPx(o.px)}</span><button className="btn sm" onClick={() => cancelOrder(o.id)}>Streichen</button></div>)}
            {(mine.length > 0) && <a className="small" href="#/depot">Stops und Ziele im Depot bearbeiten →</a>}
          </div>
        </div>
        <OrderTicket mkt={m.id} price={px ?? cs[cs.length - 1]?.c} preset={plan} />
      </div>
      <Disclaimer />
    </div>
  );
}
function merge(old: Candle[], nu: Candle[]) {
  if (!old.length) return nu; const out = old.slice();
  for (const c of nu) { const i = out.findIndex(x => x.t === c.t); if (i >= 0) out[i] = c; else if (c.t > out[out.length - 1].t) out.push(c); }
  return out;
}

function SignalCard({ s, onUse, onClose }: { s: Signal; onUse: (s: Signal) => void; onClose: () => void }) {
  const m = BY_ID[s.mkt];
  return (
    <div className="box soft" style={{ marginTop: 14, background: s.pass ? 'var(--juno-bg)' : undefined }}>
      <div className="row between">
        <div className="row"><Robot mood={s.pass ? 'alert' : s.q > 0 ? 'idle' : 'sad'} size={52} />
          <div><b>Junos Einschätzung · {s.tf}</b><div className="small muted">KI-Stand {s.snap.slice(6, 8)}.{s.snap.slice(4, 6)}.{s.snap.slice(0, 4)} · nur abgeschlossene Kerzen</div></div></div>
        <button className="btn ghost sm" onClick={onClose}>Schließen</button>
      </div>
      <p style={{ marginTop: 10 }}>
        {s.pass ? <>Ich sehe eine <b className={s.side > 0 ? 'up' : 'down'}>{s.side > 0 ? 'Long' : 'Short'}-Chance</b>: erwartet {s.q >= 0 ? '+' : ''}{s.q.toFixed(2)} R (meine Schwelle: {s.thr.toFixed(2)} R).</>
          : s.q > 0 ? <>Leicht {s.side > 0 ? 'positiv' : 'negativ'} ({s.q >= 0 ? '+' : ''}{s.q.toFixed(2)} R), aber unter meiner Schwelle von {s.thr.toFixed(2)} R. <b>Ich würde hier nicht handeln.</b></>
            : <>Gerade sehe ich in beide Richtungen keinen Vorteil (Long {s.pl.toFixed(2)} R / Short {s.ps.toFixed(2)} R). <b>Abwarten.</b></>}
      </p>
      <ul style={{ margin: '0 0 8px', paddingLeft: 18 }} className="small">{s.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
      {s.news && <p className="small">{s.news.block ? <b className="down">{s.news.block}</b> : s.news.note || 'Keine Nachrichten zu diesem Markt in den letzten 12 Stunden.'}</p>}
      {s.pass && <>
        <div className="kpis" style={{ marginBottom: 10 }}>
          <div className="kpi"><span>Einstieg</span><b>{fmtPx(s.price)}</b></div>
          <div className="kpi"><span>Stop-Loss (1,5 ATR)</span><b className="down">{fmtPx(s.sl)}</b></div>
          <div className="kpi"><span>Teilgewinn 50 % (+1 R)</span><b className="up">{fmtPx(s.tp1)}</b></div>
          <div className="kpi"><span>Danach</span><b style={{ fontSize: 14 }}>Stop auf Einstand + Trailing</b></div>
          <div className="kpi"><span>Geplante Haltedauer</span><b style={{ fontSize: 14 }}>höchstens {fmtHold(s.hold)}</b></div>
        </div>
        <button className="btn dark" onClick={() => onUse(s)}>Plan in die Order übernehmen</button>
      </>}
      {!m.trained && <p className="small muted" style={{ marginTop: 8 }}>Diesen Markt kenne ich nicht aus dem Training – ich übertrage nur Muster ähnlicher Märkte.</p>}
    </div>
  );
}

interface Ticket { side: Side; type: 'market' | 'limit' | 'stop'; px: string; margin: number; lev: number; sl: number | ''; tps: TpLevel[]; be: boolean; trail: boolean; trailPct: number; trailAfterTp1: boolean; note?: string; }
function OrderTicket({ mkt, price, preset }: { mkt: string; price?: number; preset: Partial<Ticket> | null }) {
  const m = BY_ID[mkt], maxLev = MAX_LEV[m.cls];
  const cash = useStore(s => s.cash);
  const [t, setT] = useState<Ticket>({ side: 1, type: 'market', px: '', margin: 500, lev: 1, sl: '', tps: [], be: false, trail: false, trailPct: 2, trailAfterTp1: true });
  useEffect(() => { if (preset) setT(x => ({ ...x, ...preset })); }, [preset]);
  useEffect(() => { setT(x => ({ ...x, sl: '', tps: [], px: '', lev: Math.min(x.lev, maxLev) })); }, [mkt]);
  const up = (ch: Partial<Ticket>) => setT(x => ({ ...x, ...ch }));
  const entry = t.type === 'market' ? price : parseFloat(t.px.replace(',', '.'));
  const notional = t.margin * t.lev, qty = entry ? notional / entry : 0, fee = notional * FEE(mkt);
  const sl = typeof t.sl === 'number' ? t.sl : NaN, risk = isFinite(sl) && entry ? Math.abs(entry - sl) * qty + fee * 2 : NaN;
  const eq = equity(), tp1 = t.tps[0]?.px, crv = isFinite(sl) && tp1 && entry ? Math.abs(tp1 - entry) / Math.abs(entry - sl) : NaN;
  const pctBtn = (p: number) => entry && up({ sl: +(entry * (1 - t.side * p / 100)).toPrecision(6) });
  const tpBtn = (p: number) => entry && up({ tps: [...t.tps, { px: +(entry * (1 + t.side * p / 100)).toPrecision(6), pct: t.tps.length ? 100 - t.tps.reduce((a, x) => a + x.pct, 0) : 50 }].slice(0, 3) });
  const submit = () => {
    if (!entry) return toast('Kein Preis.');
    const tps = t.tps.filter(x => x.px > 0 && x.pct > 0);
    const err = placeOrder({ mkt, side: t.side, qty, lev: t.lev, type: t.type, px: t.type === 'market' ? undefined : entry, sl: isFinite(sl) ? sl : undefined, tps,
      be: t.be && tps[0] ? { trigger: tps[0].px } : undefined,
      trail: t.trail ? { dist: entry * t.trailPct / 100, after: t.trailAfterTp1 && tps[0] ? tps[0].px : undefined } : undefined, by: 'du', note: t.note }, price);
    if (err) toast(err); else { toast(t.type === 'market' ? `${t.side > 0 ? 'Long' : 'Short'} ${mkt} eröffnet` : 'Order aufgegeben'); up({ note: undefined }); }
  };
  return (
    <div className="box" style={{ alignSelf: 'start' }}>
      <div className="seg full ls" style={{ marginBottom: 10 }}>
        <button className={'l' + (t.side > 0 ? ' on' : '')} onClick={() => up({ side: 1, sl: '', tps: [] })}>Long (steigt)</button>
        <button className={'s' + (t.side < 0 ? ' on' : '')} onClick={() => up({ side: -1, sl: '', tps: [] })}>Short (fällt)</button>
      </div>
      <div className="seg full">{(['market', 'limit', 'stop'] as const).map(k => <button key={k} className={t.type === k ? 'on' : ''} onClick={() => up({ type: k, px: k === 'market' ? '' : price ? String(+price.toPrecision(6)) : '' })}>{k === 'market' ? 'Markt' : k === 'limit' ? 'Limit' : 'Stop'}</button>)}</div>
      {t.type !== 'market' && <><label className="f">{t.type === 'limit' ? 'Limit-Preis (Ausführung zu diesem Preis oder besser)' : 'Auslöse-Preis (Einstieg bei Durchbruch)'}</label><input type="text" inputMode="decimal" value={t.px} onChange={e => up({ px: e.target.value })} /></>}
      <label className="f">Einsatz (Marge) – frei: {usd(cash)}</label>
      <input type="number" min={1} value={t.margin} onChange={e => up({ margin: Math.max(0, +e.target.value) })} />
      <div className="row" style={{ gap: 4, marginTop: 6 }}>{[10, 25, 50].map(p => <button key={p} className="btn sm ghost" onClick={() => up({ margin: +(cash * p / 100).toFixed(2) })}>{p} %</button>)}</div>
      <label className="f">Hebel: <b>{t.lev}x</b></label>
      <input type="range" min={1} max={maxLev} value={t.lev} onChange={e => up({ lev: +e.target.value })} />
      <div className="hr" />
      <label className="f">Stop-Loss</label>
      <input type="number" step="any" placeholder="Preis" value={t.sl} onChange={e => up({ sl: e.target.value === '' ? '' : +e.target.value })} />
      <div className="row" style={{ gap: 4, marginTop: 6 }}>{[0.5, 1, 2, 5].map(p => <button key={p} className="btn sm ghost" onClick={() => pctBtn(p)}>{p.toString().replace('.', ',')} %</button>)}</div>
      <label className="f">Take-Profit (gestaffelt, bis zu 3 Ziele)</label>
      {t.tps.map((x, k) => <div key={k} className="row" style={{ gap: 6, marginBottom: 6, flexWrap: 'nowrap' }}>
        <input type="number" step="any" value={x.px} onChange={e => up({ tps: t.tps.map((y, j) => j === k ? { ...y, px: +e.target.value } : y) })} />
        <input type="number" style={{ width: 70 }} value={x.pct} onChange={e => up({ tps: t.tps.map((y, j) => j === k ? { ...y, pct: Math.max(1, Math.min(100, +e.target.value)) } : y) })} /><span className="small muted">%</span>
        <button className="btn sm ghost" onClick={() => up({ tps: t.tps.filter((_, j) => j !== k) })}>✕</button></div>)}
      {t.tps.length < 3 && <div className="row" style={{ gap: 4 }}>{[1, 2, 5, 10].map(p => <button key={p} className="btn sm ghost" onClick={() => tpBtn(p)}>+{p} %</button>)}</div>}
      <div className="hr" />
      <label className="check"><input type="checkbox" checked={t.be} disabled={!t.tps.length} onChange={e => up({ be: e.target.checked })} />Break-even: Stop bei Ziel 1 auf Einstand</label>
      <label className="check" style={{ marginTop: 8 }}><input type="checkbox" checked={t.trail} onChange={e => up({ trail: e.target.checked })} />Trailing-Stop</label>
      {t.trail && <div className="row" style={{ marginTop: 6, flexWrap: 'nowrap' }}><input type="number" step="0.1" style={{ width: 90 }} value={t.trailPct} onChange={e => up({ trailPct: Math.max(0.05, +e.target.value) })} /><span className="small muted">% Abstand</span>
        <label className="check small"><input type="checkbox" checked={t.trailAfterTp1} disabled={!t.tps.length} onChange={e => up({ trailAfterTp1: e.target.checked })} />erst ab Ziel 1</label></div>}
      <div className="hr" />
      <table className="t small"><tbody>
        <tr><td className="muted">Positionswert</td><td className="r">{usd(notional)}</td></tr>
        <tr><td className="muted">Menge</td><td className="r">{qty ? +qty.toPrecision(5) : '–'} {m.id}</td></tr>
        <tr><td className="muted">Gebühren (geschätzt)</td><td className="r">{usd(fee * 2)}</td></tr>
        <tr><td className="muted">Risiko bis Stop</td><td className="r">{isFinite(risk) ? <span className="down">{usd(risk)} ({(risk / eq * 100).toFixed(1).replace('.', ',')} % vom Konto)</span> : <span className="down">ohne Stop: bis {usd(t.margin)}</span>}</td></tr>
        <tr><td className="muted">Chance/Risiko (Ziel 1)</td><td className="r">{isFinite(crv) ? crv.toFixed(2).replace('.', ',') : '–'}</td></tr>
        <tr><td className="muted">Liquidation bei</td><td className="r">{entry ? fmtPx(liqPrice({ side: t.side, entry, lev: t.lev })) : '–'}</td></tr>
      </tbody></table>
      <button className={'btn full ' + (t.side > 0 ? 'long' : 'short')} style={{ marginTop: 12, height: 40 }} onClick={submit}>
        {t.type === 'market' ? (t.side > 0 ? 'Long eröffnen' : 'Short eröffnen') : `${t.type === 'limit' ? 'Limit' : 'Stop'}-Order aufgeben`}</button>
      {isFinite(risk) && risk / eq > 0.03 && <p className="small down" style={{ marginTop: 8 }}>Hinweis: Mehr als 3 % des Kontos auf einem Trade ist sehr riskant.</p>}
      <p className="small muted" style={{ marginTop: 8 }}>Paper Trading mit Spielgeld zu echten Kursen.</p>
      <button className="btn ghost sm" onClick={() => go('depot')}>Zum Depot</button>
    </div>
  );
}
