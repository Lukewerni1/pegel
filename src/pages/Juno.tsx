import { useEffect, useState } from 'react';
import Robot, { Mood, Typewriter } from '../components/Robot';
import { useStore, set, get, Mode, Rec } from '../lib/store';
import { index, Index, scan, LEVEL_TXT, execute, Signal, HOLDS, fmtHold } from '../lib/juno';
import { MARKETS, GROUPS, BY_ID } from '../lib/markets';
import { fmtPx } from '../components/Chart';
import { useLive, toast, ago, pc, go, Disclaimer, dt } from '../ui';
import { equity } from '../lib/paper';
import { price } from '../lib/data';

export const MODES: { id: Mode; name: string; text: string }[] = [
  { id: 'berater', name: 'Berater', text: 'Juno schlägt Trades vor und erklärt sie. Du entscheidest und klickst selbst.' },
  { id: 'copilot', name: 'Co-Pilot', text: 'Juno handelt selbst – aber nur innerhalb deiner Grenzen (Risiko, Anzahl, Tagesverlust, Hebel, Märkte).' },
  { id: 'autopilot', name: 'Autopilot', text: 'Juno handelt komplett selbstständig auf den gewählten Märkten mit Stop, Teilgewinn und Trailing-Stop.' },
];
export function useJunoMood(): [Mood, string] {
  const j = useStore(s => s.juno), recs = useStore(s => s.recs), hist = useStore(s => s.history), live = useLive();
  if (!j.on) return ['sleep', 'Ich mache Pause. Offene Positionen laufen mit ihren Stops weiter.'];
  if (live.busy) return ['think', 'Ich schaue mir gerade die Märkte an …'];
  const fresh = recs.find(r => r.status === 'neu' && Date.now() / 1000 - r.t < 3600);
  if (fresh) return ['alert', `Neues Signal: ${fresh.side > 0 ? 'Long' : 'Short'} ${fresh.mkt} (${fresh.tf}).`];
  const last = hist.find(h => h.by === 'juno');
  if (last && Date.now() / 1000 - last.t1 < 6 * 3600) return last.pnl > 0 ? ['happy', `Mein letzter Trade (${last.mkt}) war im Plus.`] : ['sad', `Mein letzter Trade (${last.mkt}) hat verloren – gehört dazu, das Risiko war begrenzt.`];
  return ['idle', j.mode === 'berater' ? 'Ich beobachte die Märkte und melde mich, wenn ich eine gute Gelegenheit sehe.' : 'Ich beobachte die Märkte und handle, wenn meine Signale stark genug sind.'];
}

// Wenn nichts Besonderes passiert, erzählt Juno ab und zu etwas (Lage im Depot, Tipps) – statt immer denselben Satz.
const TIPS = [
  'Tipp: Ein Stop-Loss ist kein Zeichen von Schwäche, sondern der Grund, warum man morgen noch handeln kann.',
  'Ich riskiere pro Trade nur einen kleinen Teil des Kontos. Viele kleine Verluste sind normal – wichtig ist, dass die Gewinne größer sind.',
  'Wusstest du? Ich nehme bei Ziel 1 die Hälfte mit und lasse den Rest mit einem Trailing-Stop laufen.',
  'Bei wichtigen Wirtschaftsdaten (Zinsen, Inflation) mache ich kurz Pause – da springen die Kurse oft wild.',
  'Ich wurde nur mit Kursen aus der Vergangenheit trainiert und auf Zeiträumen getestet, die ich nie gesehen habe. Ehrlich ist mir wichtig.',
  'Frag mich ruhig Dinge wie „Analysiere Gold“ oder „Was ist ein Hebel?“.',
  'Gegen eine klar schlechte Nachrichtenlage handle ich nicht – auch wenn der Chart gut aussieht.',
  'Kein Signal ist auch ein Signal: Ich warte lieber, als einen mittelmäßigen Trade zu machen.',
];
function useThought(mood: Mood, say: string) {
  const s = useStore(x => x);
  const [k, setK] = useState(0);
  useEffect(() => { setK(0); if (mood !== 'idle') return; const t = setInterval(() => setK(x => x + 1), 11000); return () => clearInterval(t); }, [mood, say]);
  if (mood !== 'idle' || k === 0) return say;
  const mine = s.positions.filter(p => p.by === 'juno'), eq = equity(s);
  const facts = [
    mine.length ? `Ich halte gerade ${mine.length} Position${mine.length > 1 ? 'en' : ''}: ${mine.map(p => (p.side > 0 ? 'Long ' : 'Short ') + p.mkt).join(', ')}. Die Stops passen darauf auf.` : '',
    s.positions.length && !mine.length ? `Du hast ${s.positions.length} offene Position${s.positions.length > 1 ? 'en' : ''}. Soll ich sie mir ansehen? Frag mich im Chat.` : '',
    `Dein Konto steht bei ${eq.toLocaleString('de-DE', { maximumFractionDigits: 0 })} $ – ${eq >= s.start ? 'im Plus' : 'im Minus'} seit dem Start.`,
    `Ich beobachte ${s.juno.markets.length} Märkte auf ${s.juno.tfs.join(', ')}.`,
  ].filter(Boolean);
  const all = [...facts, ...TIPS];
  return all[(k - 1) % all.length];
}

export default function Juno({ openChat }: { openChat: () => void }) {
  const j = useStore(s => s.juno), recs = useStore(s => s.recs), log = useStore(s => s.log), live = useLive();
  const [mood, say] = useJunoMood();
  const line = useThought(mood, say);
  const [ix, setIx] = useState<Index | null>(null), [tab, setTab] = useState('empf');
  useEffect(() => { index().then(setIx).catch(() => {}); }, []);
  const upd = (f: (x: typeof j) => void) => set(s => { f(s.juno); });
  const open = recs.filter(r => r.status === 'neu');
  return (
    <div>
      <div className="juno-stage">
        <div className="juno-hero">
          <Robot mood={mood} size={128} shadow />
          <div className="grow">
            <div className="row" style={{ gap: 8, marginBottom: 8 }}><h1 style={{ margin: 0 }}>Juno</h1>
              <span className="chip" style={{ background: '#fff' }}><span className={'status-dot' + (j.on ? '' : ' off')} />{j.on ? 'wach' : 'pausiert'}</span></div>
            <div className="say anim" key={line}><Typewriter text={line} /></div>
            <div className="row small muted" style={{ marginTop: 8 }}>
              <span>{MODES.find(x => x.id === j.mode)!.name} · Stufe {j.level}</span>
              <span>{live.lastRun ? 'zuletzt geprüft ' + ago(live.lastRun / 1000) : ''}</span>
            </div>
          </div>
        </div>
        <div className="row" style={{ marginTop: 18 }}>
          <button className="btn dark" onClick={openChat}>Mit Juno chatten</button>
          <button className="btn white" onClick={() => { toast('Juno prüft jetzt alle gewählten Märkte …'); scan(true); }} disabled={live.busy || !j.on}>Jetzt prüfen</button>
          <button className="btn white" onClick={() => upd(x => { x.on = !x.on; })}>{j.on ? 'Pausieren' : 'Aufwecken'}</button>
        </div>
      </div>
      {live.err && <p className="small down" style={{ marginTop: 8 }}>Fehler beim letzten Durchlauf: {live.err}</p>}

      <div className="sec"><h2>Wie viel darf Juno?</h2>
        <div className="modes">{MODES.map(md => <button key={md.id} className={'mode' + (j.mode === md.id ? ' on' : '')} onClick={() => upd(x => { x.mode = md.id; })}><b>{md.name}</b><span>{md.text}</span></button>)}</div>
        {j.mode === 'autopilot' && <p className="note" style={{ marginTop: 10 }}>Im Autopilot handelt Juno, solange Pegel geöffnet ist (Browser-Tab oder App). Wenn du die App schließt, laufen Stops und Ziele beim nächsten Öffnen nach – neue Trades eröffnet Juno dann erst wieder. Ein Server-Betrieb rund um die Uhr kommt mit dem Abo.</p>}
      </div>

      <div className="sec grid2">
        <div className="box">
          <h2>Einstellungen</h2>
          <label className="f">Signal-Stufe</label>
          <div className="seg full">{Object.keys(LEVEL_TXT).map(l => <button key={l} className={j.level === l ? 'on' : ''} onClick={() => upd(x => { x.level = l as any; })}>{l[0].toUpperCase() + l.slice(1)}</button>)}</div>
          <p className="small muted" style={{ marginTop: 6 }}>{LEVEL_TXT[j.level]}. Siehe Bilanz unten.</p>
          <label className="f">Risiko je Trade: <b>{String(j.risk).replace('.', ',')} %</b> des Kontos</label>
          <input type="range" min={0.25} max={3} step={0.25} value={j.risk} onChange={e => upd(x => { x.risk = +e.target.value; })} />
          <label className="f">Höchstens gleichzeitig offene Juno-Positionen: <b>{j.maxPos}</b></label>
          <input type="range" min={1} max={10} value={j.maxPos} onChange={e => upd(x => { x.maxPos = +e.target.value; })} />
          <label className="f">Tagesverlust-Grenze: <b>{j.maxDayLoss} %</b> (danach pausiert Juno bis morgen)</label>
          <input type="range" min={1} max={10} value={j.maxDayLoss} onChange={e => upd(x => { x.maxDayLoss = +e.target.value; })} />
          <label className="f">Höchster Hebel: <b>{j.maxLev}x</b></label>
          <input type="range" min={1} max={20} value={j.maxLev} onChange={e => upd(x => { x.maxLev = +e.target.value; })} />
          <label className="f">Wie lange soll Juno Trades halten?</label>
          <div className="holds">{HOLDS.map(h => { const on = j.tfs.includes(h.tf); return <button type="button" key={h.tf} className={'hold' + (on ? ' on' : '')} aria-pressed={on}
            onClick={() => upd(x => { x.tfs = on ? (x.tfs.length > 1 ? x.tfs.filter(y => y !== h.tf) : x.tfs) : [...x.tfs, h.tf]; })}>
            <b>{h.name}</b><span>bis {fmtHold(h.sec)}</span><small>{h.tf}-Charts{h.hint ? ' · ' + h.hint : ''}</small></button>; })}</div>
          <p className="small muted" style={{ marginTop: 6 }}>Du kannst mehrere wählen. Juno schließt einen Trade spätestens nach dieser Zeit, oft früher durch Stop, Ziel oder Trailing-Stop. Im Test über 9 Halbjahre kam fast der ganze Gewinn aus „Lang“; „Sehr kurz“ und „Kurz“ brachten unterm Strich kaum etwas.</p>
          <label className="check" style={{ marginTop: 10 }}><input type="checkbox" checked={j.news} onChange={e => upd(x => { x.news = e.target.checked; })} />Nachrichten als Filter nutzen (kein Trade gegen eine klar negative/positive Nachrichtenlage, Pause bei wichtigen Wirtschaftsdaten)</label>
        </div>
        <MarketPick />
      </div>

      <div className="sec">
        <div className="tabs">
          <button className={tab === 'empf' ? 'on' : ''} onClick={() => setTab('empf')}>Empfehlungen {open.length > 0 && <span className="chip juno">{open.length}</span>}</button>
          <button className={tab === 'bilanz' ? 'on' : ''} onClick={() => setTab('bilanz')}>Ehrliche Bilanz</button>
          <button className={tab === 'log' ? 'on' : ''} onClick={() => setTab('log')}>Protokoll</button>
        </div>
        {tab === 'empf' && <Recs recs={recs} />}
        {tab === 'bilanz' && <Track ix={ix} level={j.level} />}
        {tab === 'log' && (log.length ? <table className="t small"><tbody>{log.slice(0, 120).map((l, i) => <tr key={i}><td className="muted" style={{ width: 120 }}>{dt(l.t)}</td><td style={{ whiteSpace: 'normal' }}>{l.text}</td></tr>)}</tbody></table> : <div className="empty">Noch keine Einträge.</div>)}
      </div>
      <Disclaimer />
    </div>
  );
}

function MarketPick() {
  const mk = useStore(s => s.juno.markets);
  const tog = (ids: string[], on: boolean) => set(s => { const st = new Set(s.juno.markets); ids.forEach(i => on ? st.add(i) : st.delete(i)); s.juno.markets = [...st]; });
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="box">
      <h2>Märkte für Juno <span className="muted small">({mk.length} gewählt)</span></h2>
      <p className="small muted">Juno beobachtet nur diese Märkte. Mehr Märkte = mehr Chancen, aber auch mehr Datenabrufe.</p>
      {GROUPS.map(g => { const ids = MARKETS.filter(m => m.group === g).map(m => m.id), n = ids.filter(i => mk.includes(i)).length; return (
        <div key={g} style={{ borderTop: '1px solid var(--line)', padding: '8px 0' }}>
          <div className="row between"><button className="btn ghost sm" onClick={() => setOpen(open === g ? null : g)}>{open === g ? '▾' : '▸'} {g}</button>
            <div className="row" style={{ gap: 6 }}><span className="small muted">{n}/{ids.length}</span><button className="btn sm" onClick={() => tog(ids, n < ids.length)}>{n < ids.length ? 'alle' : 'keine'}</button></div></div>
          {open === g && <div className="row" style={{ gap: 6, marginTop: 6 }}>{ids.map(i => <button key={i} className={'btn sm ' + (mk.includes(i) ? 'dark' : '')} onClick={() => tog([i], !mk.includes(i))}>{i}</button>)}</div>}
        </div>); })}
    </div>
  );
}

function Recs({ recs }: { recs: Rec[] }) {
  if (!recs.length) return <div className="empty">Noch keine Empfehlungen. Juno prüft die Märkte bei jedem Kerzenschluss (alle paar Minuten). Auf „Normal“ kommen typischerweise einige Signale pro Woche – nicht jeden Tag.</div>;
  const take = async (r: Rec) => {
    const p = await price(r.mkt).catch(() => r.entry);
    // Abstände von der aktuellen Kursbasis aus übernehmen
    const d = Math.abs(r.entry - r.sl), sig: Signal = { mkt: r.mkt, tf: r.tf, t: r.t, side: r.side, q: r.q, pl: 0, ps: 0, price: p, atr: d / 1.5, sl: p - r.side * d, tp1: p + r.side * d, trail: r.trail, hold: r.hold, pass: true, thr: 0, reasons: r.reasons, snap: '' };
    const err = execute(sig, 'du');
    if (err) toast(err); else { set(s => { const x = s.recs.find(y => y.id === r.id); if (x) x.status = 'übernommen'; }); toast(`${r.side > 0 ? 'Long' : 'Short'} ${r.mkt} eröffnet (Junos Plan, ${get().juno.risk} % Risiko)`); }
  };
  return <div>{recs.slice(0, 40).map(r => (
    <div key={r.id} className="rec">
      <div className="row between">
        <div className="row" style={{ gap: 8 }}><b className={r.side > 0 ? 'up' : 'down'}>{r.side > 0 ? 'Long' : 'Short'}</b><a href={'#/handel/' + r.mkt} className="ticker">{r.mkt}</a><span className="chip">{r.tf}</span>
          <span className="small muted">{BY_ID[r.mkt]?.name} · {ago(r.t)}</span></div>
        <span className={'chip ' + (r.status === 'neu' ? 'juno' : r.status === 'ausgeführt' || r.status === 'übernommen' ? 'dark' : '')}>{r.status}</span>
      </div>
      <div className="small num" style={{ marginTop: 6 }}>Einstieg {fmtPx(r.entry)} · Stop <span className="down">{fmtPx(r.sl)}</span> · Ziel 1 <span className="up">{fmtPx(r.tp1)}</span> · erwartet {r.q >= 0 ? '+' : ''}{r.q.toFixed(2)} R · hält bis {fmtHold(r.hold)}</div>
      <ul>{r.reasons.slice(0, 4).map((x, i) => <li key={i}>{x}</li>)}{r.news && <li>{r.news}</li>}</ul>
      {r.status === 'neu' && <div className="row" style={{ marginTop: 8 }}>
        <button className="btn sm dark" onClick={() => take(r)}>Übernehmen</button>
        <button className="btn sm" onClick={() => go('handel/' + r.mkt)}>Chart ansehen</button>
        <button className="btn sm ghost" onClick={() => set(s => { const x = s.recs.find(y => y.id === r.id); if (x) x.status = 'verworfen'; })}>Verwerfen</button></div>}
    </div>))}</div>;
}

function Track({ ix, level }: { ix: Index | null; level: string }) {
  if (!ix) return <div className="empty">Lade …</div>;
  const rows = ix.snaps.filter(s => s.test);
  const lv = ['vorsichtig', 'normal', 'aktiv'];
  const avg = (l: string) => rows.reduce((a, s) => a + s.test.levels[l].alle.ret, 0) / rows.length;
  const pos = (l: string) => rows.filter(s => s.test.levels[l].alle.ret > 0).length;
  return (
    <div>
      <p className="ink2" style={{ maxWidth: 760 }}>So wurde Juno getestet: Für jedes Halbjahr wurde ein eigener KI-Stand <b>nur mit Kursen davor</b> trainiert und dann im folgenden Halbjahr auf Kursen getestet, die er nie gesehen hatte – über alle trainierten Märkte, mit max. 6 Positionen, 1 % Risiko je Trade und Gebühren. Genau diese Stände benutzt auch der Backtest.</p>
      <div className="scroll"><table className="t">
        <thead><tr><th>Test-Halbjahr</th>{lv.map(l => <th key={l} className="r">{l}{l === level ? ' ●' : ''}</th>)}<th className="r">Kaufen & Halten Ø</th></tr></thead>
        <tbody>{rows.map(s => <tr key={s.id}><td>{dt(s.test.start, false)} – {dt(s.test.end, false)}</td>
          {lv.map(l => { const r = s.test.levels[l].alle; return <td key={l} className={'r ' + (r.ret > 0 ? 'up' : 'down')}>{pc(r.ret, 1)} <span className="muted small">({r.trades})</span></td>; })}
          <td className="r muted">{pc(s.test.bh.alle, 1)}</td></tr>)}
          <tr><td><b>Durchschnitt / im Plus</b></td>{lv.map(l => <td key={l} className="r"><b>{pc(avg(l), 1)}</b> <span className="muted small">{pos(l)}/{rows.length}</span></td>)}<td /></tr>
        </tbody></table></div>
      <p className="small muted" style={{ marginTop: 8 }}>In Klammern: Anzahl Trades. Ehrlicher Hinweis: Die Stufen wurden vor diesen Tests festgelegt; dass „Normal“ hier am stabilsten aussieht, ist eine Beobachtung im Nachhinein. Die jüngsten Halbjahre waren schwächer als die älteren. Kurz gesagt: kein Gelddrucker, sondern ein diszipliniertes System mit leichtem Vorteil.</p>
      <p className="small muted">KI-Stand aktuell: Daten bis {dt(ix.dataEnd, false)} · {rows.length + 1} Stände insgesamt.</p>
    </div>
  );
}
export { equity };
