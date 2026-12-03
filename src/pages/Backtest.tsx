import { useEffect, useMemo, useRef, useState } from 'react';
import { MARKETS, GROUPS, BY_ID, TF_SEC } from '../lib/markets';
import { useStore } from '../lib/store';
import { index, Index } from '../lib/juno';
import Chart, { fmtPx, Marker } from '../components/Chart';
import { candles, Candle } from '../lib/data';
import { usd, pc, cls, dt, Disclaimer } from '../ui';
import type { BtReq, BtTrade } from '../lib/bt.worker';

const PRESETS: [string, string[]][] = [
  ['Top-Krypto', ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'AVAX', 'LINK', 'LTC']],
  ['US-Tech', ['AAPL', 'MSFT', 'NVDA', 'AMZN', 'GOOGL', 'META', 'TSLA', 'AMD', 'NFLX', 'AVGO']],
  ['Rohstoffe', ['XAU', 'XAG', 'XPT', 'COPPER', 'CL', 'BZ', 'NATGAS']],
  ['Forex', ['EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'AUDUSD', 'USDCAD', 'EURGBP', 'EURJPY']],
  ['Junos Märkte', []],
];
const day = (s: string) => Date.parse(s + 'T00:00:00Z') / 1000;
const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);

export default function Backtest() {
  const jm = useStore(s => s.juno.markets), jl = useStore(s => s.juno.level), jr = useStore(s => s.juno.risk);
  const now = Math.floor(Date.now() / 86400000) * 86400;
  const [mk, setMk] = useState<string[]>(PRESETS[0][1]);
  const [tfs, setTfs] = useState(['1h', '4h', '1d']);
  const [from, setFrom] = useState(iso(now - 182 * 86400)), [to, setTo] = useState(iso(now));
  const [cap, setCap] = useState(10000), [level, setLevel] = useState(jl), [risk, setRisk] = useState(jr), [maxPos, setMaxPos] = useState(6), [useNews, setUseNews] = useState(true);
  const [run, setRun] = useState<{ text: string; p: number } | null>(null), [res, setRes] = useState<any>(null), [err, setErr] = useState('');
  const [ix, setIx] = useState<Index | null>(null);
  const wk = useRef<Worker | null>(null);
  useEffect(() => { index().then(setIx).catch(() => {}); return () => wk.current?.terminate(); }, []);
  const start = () => {
    wk.current?.terminate(); setRes(null); setErr('');
    const w = wk.current = new Worker(new URL('../lib/bt.worker.ts', import.meta.url), { type: 'module' });
    const base = new URL((import.meta as any).env.BASE_URL || './', location.href).href;
    const req: BtReq = { markets: mk, tfs, from: day(from), to: Math.min(day(to) + 86400, Date.now() / 1000), capital: cap, level, risk, maxPos, useNews, base };
    w.onmessage = e => { const m = e.data; if (m.type === 'progress') setRun({ text: m.text, p: m.p }); else { setRun(null); if (m.type === 'done') setRes({ ...m.res, req }); else setErr(m.msg); w.terminate(); } };
    w.onerror = e => { setRun(null); setErr(e.message || 'Fehler im Backtest'); };
    setRun({ text: 'Starte …', p: 0 }); w.postMessage(req);
  };
  const first = ix?.snaps[0]?.cutoff;
  return (
    <div>
      <h1>Backtest</h1>
      <p className="ink2" style={{ maxWidth: 780 }}>Spiel Juno auf vergangenen Kursen durch. <b>Ehrlich gerechnet:</b> An jedem Tag benutzt Juno nur den KI-Stand, der damals schon existierte (neu trainiert jedes Halbjahr), nur Kerzen bis zu diesem Moment und – wenn aktiviert – nur Nachrichten, die bis dahin erschienen waren.</p>
      <div className="grid2 sec">
        <div className="box">
          <h2>Märkte <span className="small muted">({mk.length})</span></h2>
          <div className="row" style={{ gap: 6 }}>{PRESETS.map(([n, ids]) => <button key={n} className="btn sm" onClick={() => setMk(n === 'Junos Märkte' ? jm : ids)}>{n}</button>)}<button className="btn sm ghost" onClick={() => setMk([])}>leeren</button></div>
          {GROUPS.map(g => <div key={g} style={{ marginTop: 10 }}><div className="small muted" style={{ marginBottom: 4 }}>{g}</div>
            <div className="row" style={{ gap: 4 }}>{MARKETS.filter(m => m.group === g).map(m => <button key={m.id} className={'btn sm ' + (mk.includes(m.id) ? 'dark' : '')} onClick={() => setMk(mk.includes(m.id) ? mk.filter(x => x !== m.id) : [...mk, m.id])}>{m.id}</button>)}</div></div>)}
        </div>
        <div className="box">
          <h2>Einstellungen</h2>
          <div className="grid2" style={{ gap: 10 }}>
            <div><label className="f">Von</label><input type="date" value={from} min={first ? iso(first) : undefined} onChange={e => setFrom(e.target.value)} /></div>
            <div><label className="f">Bis</label><input type="date" value={to} onChange={e => setTo(e.target.value)} /></div>
          </div>
          <div className="row" style={{ gap: 4, marginTop: 6 }}>{[[30, '1 Monat'], [91, '3 Monate'], [182, '6 Monate'], [365, '1 Jahr'], [730, '2 Jahre']].map(([d, n]) => <button key={n} className="btn sm ghost" onClick={() => { setFrom(iso(now - (d as number) * 86400)); setTo(iso(now)); }}>{n}</button>)}</div>
          <label className="f">Zeiteinheiten</label>
          <div className="row" style={{ gap: 12 }}>{['15m', '1h', '4h', '1d'].map(tf => <label key={tf} className="check"><input type="checkbox" checked={tfs.includes(tf)} onChange={e => setTfs(e.target.checked ? [...tfs, tf] : tfs.filter(x => x !== tf))} />{tf}</label>)}</div>
          <div className="grid2" style={{ gap: 10 }}>
            <div><label className="f">Startkapital ($)</label><input type="number" value={cap} onChange={e => setCap(Math.max(100, +e.target.value))} /></div>
            <div><label className="f">Stufe</label><select value={level} onChange={e => setLevel(e.target.value as any)}><option value="vorsichtig">Vorsichtig</option><option value="normal">Normal</option><option value="aktiv">Aktiv</option></select></div>
            <div><label className="f">Risiko je Trade (%)</label><input type="number" step="0.25" min={0.25} max={5} value={risk} onChange={e => setRisk(+e.target.value)} /></div>
            <div><label className="f">Max. gleichzeitige Positionen</label><input type="number" min={1} max={20} value={maxPos} onChange={e => setMaxPos(+e.target.value)} /></div>
          </div>
          <label className="check" style={{ marginTop: 12 }}><input type="checkbox" checked={useNews} onChange={e => setUseNews(e.target.checked)} />Nachrichten-Filter (nur soweit das Archiv reicht)</label>
          <button className="btn dark full" style={{ marginTop: 14, height: 40 }} disabled={!mk.length || !tfs.length || !!run} onClick={start}>{run ? 'Läuft …' : 'Backtest starten'}</button>
          {first && day(from) < first && <p className="small down" style={{ marginTop: 8 }}>Der erste KI-Stand ist vom {dt(first, false)}. Davor gab es Juno noch nicht – für diese Zeit werden keine Trades simuliert.</p>}
          {run && <div style={{ marginTop: 10 }}><div className="bar"><i style={{ width: `${Math.round(run.p * 100)}%` }} /></div><p className="small muted" style={{ marginTop: 4 }}>{run.text}</p></div>}
          {err && <p className="small down" style={{ marginTop: 8 }}>{err}</p>}
        </div>
      </div>
      {res && <Result r={res} />}
      <Disclaimer />
    </div>
  );
}

function Result({ r }: { r: any }) {
  const [view, setView] = useState<string>('');
  const trades: BtTrade[] = r.trades;
  const curve = useMemo(() => r.curve.map(([t, e]: [number, number]) => ({ t, o: e, h: e, l: e, c: e, v: 0, tb: NaN })), [r]);
  const mkts = [...new Set(trades.map(t => t.mkt))];
  const byMkt = mkts.map(m => { const x = trades.filter(t => t.mkt === m); return { m, n: x.length, pnl: x.reduce((a, t) => a + t.pnl, 0) }; }).sort((a, b) => b.pnl - a.pnl);
  const why: Record<string, number> = {}; trades.forEach(t => why[t.why] = (why[t.why] || 0) + 1);
  const WHY: Record<string, string> = { sl: 'Stop-Loss', be: 'Break-even', trail: 'Trailing-Stop', tp: 'Ziel', time: 'Zeitlimit' };
  return (
    <div className="sec">
      <h2>Ergebnis</h2>
      <div className="kpis">
        <div className="kpi"><span>Endkapital</span><b>{usd(r.end)}</b></div>
        <div className="kpi"><span>Rendite</span><b className={cls(r.ret)}>{pc(r.ret)}</b></div>
        <div className="kpi"><span>Kaufen & Halten Ø</span><b className={cls(r.bh)}>{pc(r.bh)}</b></div>
        <div className="kpi"><span>Max. Rückgang</span><b className="down">{pc(-r.dd)}</b></div>
        <div className="kpi"><span>Trades</span><b>{r.n}</b></div>
        <div className="kpi"><span>Trefferquote</span><b>{(r.win * 100).toFixed(0)} %</b></div>
        <div className="kpi"><span>Ø Ergebnis</span><b className={cls(r.avgR)}>{r.avgR >= 0 ? '+' : ''}{r.avgR.toFixed(2).replace('.', ',')} R</b></div>
        <div className="kpi"><span>Profit-Faktor</span><b>{r.pf ? r.pf.toFixed(2).replace('.', ',') : '–'}</b></div>
      </div>
      <div className="note" style={{ marginTop: 10 }}>
        Benutzte KI-Stände: {r.snaps.length ? r.snaps.map((s: string) => `${s.slice(6, 8)}.${s.slice(4, 6)}.${s.slice(0, 4)}`).join(', ') : '–'} (jeweils nur mit Daten bis zu diesem Datum trainiert).
        {r.noSnap > 0 && ' Für einen Teil des Zeitraums gab es noch keinen KI-Stand – dort wurde nicht gehandelt.'}
        {r.req.useNews && (r.newsFrom ? ` Nachrichten-Archiv ab ${dt(r.newsFrom, false)}: ${r.newsN} Meldungen im Zeitraum, ${r.blocked} Signale wegen der Nachrichtenlage ausgelassen.` : ' Für diesen Zeitraum gibt es noch kein Nachrichten-Archiv (es wird ab dem Start von Pegel aufgebaut) – der Nachrichten-Filter war daher nicht aktiv.')}
        {' '}Ausstiege: {Object.entries(why).map(([k, n]) => `${WHY[k] || k} ${n}`).join(' · ') || '–'}.
      </div>
      {curve.length > 1 && <div className="sec"><h3>Kontoverlauf</h3><Chart candles={curve} tfSec={3600} equity height={220} decimals={0} /></div>}
      <div className="sec grid2">
        <div>
          <h3>Nach Markt</h3>
          {byMkt.length ? <div className="scroll"><table className="t"><tbody>{byMkt.map(x => <tr key={x.m} className="click" onClick={() => setView(x.m)}><td><b>{x.m}</b> <span className="small muted">{BY_ID[x.m]?.name}</span></td><td className="r">{x.n} Trades</td><td className={'r ' + cls(x.pnl)}>{usd(x.pnl)}</td><td className="r small muted">Halten {r.bhBy[x.m] !== undefined ? pc(r.bhBy[x.m], 1) : '–'}</td></tr>)}</tbody></table></div> : <div className="empty">Keine Trades – Juno hat in diesem Zeitraum kein Signal stark genug gefunden.</div>}
        </div>
        <div>
          <h3>Trades im Chart ansehen</h3>
          <select value={view} onChange={e => setView(e.target.value)}><option value="">Markt wählen …</option>{mkts.map(m => <option key={m} value={m}>{m}</option>)}</select>
          {view && <TradeChart mkt={view} trades={trades.filter(t => t.mkt === view)} from={r.req.from} to={r.req.to} />}
        </div>
      </div>
      {trades.length > 0 && <div className="sec"><h3>Alle Trades ({trades.length})</h3><div className="scroll" style={{ maxHeight: 420, overflowY: 'auto' }}><table className="t small">
        <thead><tr><th>Einstieg</th><th>Markt</th><th>Richtung</th><th className="r">Kurs</th><th>Ausstieg</th><th>Grund</th><th className="r">R</th><th className="r">Ergebnis</th><th>KI-Stand</th></tr></thead>
        <tbody>{trades.slice().reverse().map((t, i) => <tr key={i}><td>{dt(t.t0)}</td><td><b>{t.mkt}</b> {t.tf}</td><td className={t.side > 0 ? 'up' : 'down'}>{t.side > 0 ? 'Long' : 'Short'}</td><td className="r">{fmtPx(t.entry)}</td><td>{dt(t.t1)}</td><td>{WHY[t.why] || t.why}</td>
          <td className={'r ' + cls(t.R)}>{t.R.toFixed(2).replace('.', ',')}</td><td className={'r ' + cls(t.pnl)}>{usd(t.pnl)}</td><td className="muted">{t.snap.slice(0, 4)}-{t.snap.slice(4, 6)}</td></tr>)}</tbody></table></div></div>}
    </div>
  );
}
function TradeChart({ mkt, trades, from, to }: { mkt: string; trades: BtTrade[]; from: number; to: number }) {
  const tf = trades.some(t => t.tf === '1d') && !trades.some(t => t.tf !== '1d') ? '1d' : trades.some(t => t.tf === '4h' || t.tf === '1d') ? '4h' : '1h';
  const [cs, setCs] = useState<Candle[]>([]);
  useEffect(() => { setCs([]); candles(BY_ID[mkt], tf, from - 50 * TF_SEC[tf], to).then(setCs).catch(() => {}); }, [mkt, tf]);
  const marks: Marker[] = trades.flatMap(t => [{ t: t.t0 - TF_SEC[t.tf], price: t.entry, side: t.side, kind: 'in' as const }, { t: t.t1 - TF_SEC[t.tf], price: t.exit, side: t.side, kind: 'out' as const, win: t.pnl > 0 }]);
  return <div style={{ marginTop: 8 }}><Chart candles={cs} tfSec={TF_SEC[tf]} markers={marks} height={300} ind={['ema50']} /><p className="small muted">Dreiecke = Einstiege, Punkte = Ausstiege (grün Gewinn, rot Verlust). Chart in {tf}.</p></div>;
}
