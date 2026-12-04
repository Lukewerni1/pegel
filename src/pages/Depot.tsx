import { useState } from 'react';
import { useStore, set, fresh, Position } from '../lib/store';
import { equity, upnl, closePosition, cancelOrder, modifyPosition, liqPrice } from '../lib/paper';
import { fmtPx } from '../components/Chart';
import Chart from '../components/Chart';
import { usePrices, usd, sgnUsd, pc, cls, dt, toast, Disclaimer, Ava } from '../ui';
import { BY_ID } from '../lib/markets';

export default function Depot() {
  const s = useStore(x => x);
  const prices = usePrices([...new Set([...s.positions.map(p => p.mkt)])]);
  const [tab, setTab] = useState('pos'), [who, setWho] = useState<'alle' | 'du' | 'juno'>('alle'), [edit, setEdit] = useState<Position | null>(null);
  const eq = equity(s), open = s.positions.reduce((a, p) => a + upnl(p, prices[p.mkt] ?? p.entry), 0), used = s.positions.reduce((a, p) => a + p.margin, 0);
  const hist = s.history.filter(h => who === 'alle' || h.by === who);
  const st = (by: 'du' | 'juno') => { const h = s.history.filter(x => x.by === by), w = h.filter(x => x.pnl > 0), g = w.reduce((a, x) => a + x.pnl, 0), l = -h.filter(x => x.pnl < 0).reduce((a, x) => a + x.pnl, 0);
    return { n: h.length, win: h.length ? w.length / h.length : 0, pnl: g - l, pf: l ? g / l : 0 }; };
  const curve = s.equity.map(([t, e]) => ({ t, o: e, h: e, l: e, c: e, v: 0, tb: NaN }));
  return (
    <div>
      <div className="hero">
        <div className="lbl">Depot · Paper Trading</div>
        <div className="big">{usd(eq)}</div>
        <div className={'chg ' + cls(eq - s.start)}>{eq >= s.start ? '▲' : '▼'} {sgnUsd(eq - s.start)} ({pc(eq / s.start - 1)}) <span className="muted" style={{ fontWeight: 500 }}>seit Start mit {usd(s.start, 0)}</span></div>
      </div>
      <div className="kpis" style={{ marginTop: 18 }}>
        <div className="kpi"><span>Frei verfügbar</span><b>{usd(s.cash)}</b></div>
        <div className="kpi"><span>Als Marge gebunden</span><b>{usd(used)}</b></div>
        <div className="kpi"><span>Offene Gewinne/Verluste</span><b className={cls(open)}>{sgnUsd(open)}</b></div>
      </div>
      {curve.length > 2 && <div className="sec"><Chart candles={curve} tfSec={3600} equity height={200} decimals={2} /></div>}
      <div className="sec grid2">
        {(['juno', 'du'] as const).map(by => { const x = st(by); return <div key={by} className="box soft"><h3>{by === 'juno' ? 'Junos Trades' : 'Deine Trades'}</h3>
          <div className="row small" style={{ gap: 18 }}><span>{x.n} Abschlüsse</span><span>Treffer {(x.win * 100).toFixed(0)} %</span><span className={cls(x.pnl)}>{sgnUsd(x.pnl)}</span><span>Profit-Faktor {x.pf ? x.pf.toFixed(2).replace('.', ',') : '–'}</span></div></div>; })}
      </div>
      <div className="sec">
        <div className="tabs">
          <button className={tab === 'pos' ? 'on' : ''} onClick={() => setTab('pos')}>Positionen ({s.positions.length})</button>
          <button className={tab === 'ord' ? 'on' : ''} onClick={() => setTab('ord')}>Orders ({s.orders.length})</button>
          <button className={tab === 'his' ? 'on' : ''} onClick={() => setTab('his')}>Verlauf</button>
        </div>
        {tab === 'pos' && (s.positions.length ? <div className="scroll"><table className="t">
          <thead><tr><th>Markt</th><th>Richtung</th><th className="r">Einstieg</th><th className="r">Aktuell</th><th className="r">Stop</th><th className="r">Ziele</th><th className="r">G/V</th><th /></tr></thead>
          <tbody>{s.positions.map(p => { const px = prices[p.mkt] ?? p.entry, u = upnl(p, px); return (
            <tr key={p.id}><td><a href={'#/handel/' + p.mkt} className="row" style={{ gap: 10, flexWrap: 'nowrap' }}><Ava id={p.mkt} cls={BY_ID[p.mkt]?.cls} size={34} /><span><b>{p.mkt}</b><div className="small muted">{p.by === 'juno' ? 'Juno' : 'Du'} · {dt(p.t)}</div></span></a></td>
              <td><span className={p.side > 0 ? 'up' : 'down'}>{p.side > 0 ? 'Long' : 'Short'}</span> {p.lev}x<div className="small muted">{+p.qty.toPrecision(5)} · Liq. {fmtPx(liqPrice(p))}</div></td>
              <td className="r">{fmtPx(p.entry)}</td><td className="r">{fmtPx(px)}</td>
              <td className="r">{p.sl ? fmtPx(p.sl) : <span className="down small">kein Stop</span>}<div className="small muted">{p.trail?.on ? 'Trailing aktiv' : p.trail ? 'Trailing ab Ziel' : ''}{p.be?.done ? ' · Einstand' : ''}</div></td>
              <td className="r small">{p.tps.length ? p.tps.map((t, i) => <div key={i} className={t.done ? 'muted' : ''}>{fmtPx(t.px)} ({t.pct} %){t.done ? ' ✓' : ''}</div>) : '–'}</td>
              <td className={'r ' + cls(u)}><b>{sgnUsd(u)}</b><div className="small">{pc(u / p.margin)}</div></td>
              <td className="r"><div className="row" style={{ justifyContent: 'flex-end', gap: 4, flexWrap: 'nowrap' }}><button className="btn sm" onClick={() => setEdit(p)}>Ändern</button><button className="btn sm" onClick={() => closePosition(p.id, 0.5)}>½</button><button className="btn sm dark" onClick={() => closePosition(p.id)}>Schließen</button></div></td></tr>); })}</tbody></table></div>
          : <div className="empty">Keine offenen Positionen.</div>)}
        {tab === 'ord' && (s.orders.length ? <table className="t"><tbody>{s.orders.map(o => <tr key={o.id}><td><b>{o.mkt}</b></td><td>{o.type === 'limit' ? 'Limit' : 'Stop'} {o.side > 0 ? 'Long' : 'Short'} {o.lev}x</td><td className="r">{fmtPx(o.px)}</td><td className="r">{dt(o.t)}</td><td className="r"><button className="btn sm" onClick={() => cancelOrder(o.id)}>Streichen</button></td></tr>)}</tbody></table> : <div className="empty">Keine wartenden Orders.</div>)}
        {tab === 'his' && <>
          <div className="seg" style={{ marginBottom: 10 }}>{(['alle', 'juno', 'du'] as const).map(w => <button key={w} className={who === w ? 'on' : ''} onClick={() => setWho(w)}>{w === 'alle' ? 'Alle' : w === 'juno' ? 'Juno' : 'Du'}</button>)}</div>
          {hist.length ? <div className="scroll"><table className="t"><thead><tr><th>Markt</th><th>Richtung</th><th className="r">Einstieg</th><th className="r">Ausstieg</th><th>Grund</th><th className="r">Ergebnis</th><th className="r">Geschlossen</th></tr></thead>
            <tbody>{hist.slice(0, 200).map(h => <tr key={h.id}><td><b>{h.mkt}</b> <span className="small muted">{h.by === 'juno' ? 'Juno' : 'Du'}</span></td><td className={h.side > 0 ? 'up' : 'down'}>{h.side > 0 ? 'Long' : 'Short'} {h.lev}x</td>
              <td className="r">{fmtPx(h.entry)}</td><td className="r">{fmtPx(h.exit)}</td><td className="small">{h.why}</td><td className={'r ' + cls(h.pnl)}>{sgnUsd(h.pnl)}</td><td className="r small muted">{dt(h.t1)}</td></tr>)}</tbody></table></div>
            : <div className="empty">Noch keine abgeschlossenen Trades.</div>}
        </>}
      </div>
      <div className="sec box soft">
        <h3>Konto zurücksetzen</h3>
        <p className="small ink2">Schließt alles und startet neu mit Spielgeld. Junos Einstellungen und deine Favoriten bleiben.</p>
        <div className="row">{[1000, 10000, 100000].map(v => <button key={v} className="btn sm" onClick={() => { if (confirm(`Konto wirklich auf ${usd(v, 0)} zurücksetzen? Alle Positionen und der Verlauf werden gelöscht.`)) { set(x => { const f = fresh(); x.cash = v; x.start = v; x.positions = []; x.orders = []; x.history = []; x.equity = []; x.recs = x.recs.map(r => ({ ...r, status: r.status === 'neu' ? 'abgelaufen' : r.status })); void f; }); toast('Konto zurückgesetzt'); } }}>{usd(v, 0)}</button>)}</div>
      </div>
      {edit && <EditPos p={edit} onClose={() => setEdit(null)} />}
      <Disclaimer />
    </div>
  );
}
function EditPos({ p, onClose }: { p: Position; onClose: () => void }) {
  const [sl, setSl] = useState(p.sl ? String(p.sl) : ''), [tps, setTps] = useState(p.tps.filter(t => !t.done).map(t => ({ ...t })));
  const [trail, setTrail] = useState(p.trail ? +(p.trail.dist / p.entry * 100).toFixed(2) : 0);
  const save = () => {
    const s = sl ? +sl.replace(',', '.') : undefined;
    if (s !== undefined && !(s > 0)) return toast('Ungültiger Stop-Preis');
    if (!BY_ID[p.mkt]) return;
    const err = modifyPosition(p.id, { sl: s, tps: [...p.tps.filter(t => t.done), ...tps.filter(t => t.px > 0)], trail: trail > 0 ? { ...(p.trail || {}), dist: p.entry * trail / 100 } : undefined });
    if (err) return toast(err);
    toast('Position angepasst'); onClose();
  };
  return (
    <div className="drawer" style={{ height: 'auto', maxHeight: '90vh' }}>
      <header><b className="grow">{p.mkt} {p.side > 0 ? 'Long' : 'Short'} ändern</b><button className="btn ghost sm" onClick={onClose}>Schließen</button></header>
      <div style={{ padding: 14, overflowY: 'auto' }}>
        <label className="f">Stop-Loss (leer = keiner)</label><input type="text" inputMode="decimal" value={sl} onChange={e => setSl(e.target.value)} />
        <div className="row" style={{ marginTop: 6 }}><button className="btn sm" onClick={() => setSl(String(p.entry))}>Auf Einstand</button></div>
        <label className="f">Take-Profit-Ziele</label>
        {tps.map((t, k) => <div key={k} className="row" style={{ flexWrap: 'nowrap', marginBottom: 6 }}><input type="number" step="any" value={t.px} onChange={e => setTps(tps.map((x, j) => j === k ? { ...x, px: +e.target.value } : x))} />
          <input type="number" style={{ width: 70 }} value={t.pct} onChange={e => setTps(tps.map((x, j) => j === k ? { ...x, pct: +e.target.value } : x))} /><button className="btn sm ghost" onClick={() => setTps(tps.filter((_, j) => j !== k))}>✕</button></div>)}
        {tps.length < 3 && <button className="btn sm" onClick={() => setTps([...tps, { px: +(p.entry * (1 + p.side * 0.03)).toPrecision(6), pct: 50 }])}>Ziel hinzufügen</button>}
        <label className="f">Trailing-Stop Abstand in % (0 = aus)</label><input type="number" step="0.1" value={trail} onChange={e => setTrail(+e.target.value)} />
        <button className="btn dark full" style={{ marginTop: 14 }} onClick={save}>Speichern</button>
      </div>
    </div>
  );
}
