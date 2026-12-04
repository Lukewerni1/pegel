import { useEffect, useRef, useState } from 'react';
import Markets from './pages/Markets';
import Trade from './pages/Trade';
import Juno, { useJunoMood } from './pages/Juno';
import Depot from './pages/Depot';
import Backtest from './pages/Backtest';
import NewsPage from './pages/NewsPage';
import Account from './pages/Account';
import Robot from './components/Robot';
import { useRoute, Icon, Toasts, md, usd, go } from './ui';
import { useStore } from './lib/store';
import { ask } from './lib/chat';
import { execute, Signal } from './lib/juno';
import { equity } from './lib/paper';
import { toast } from './ui';

const NAV: [string, string, string][] = [['', 'Märkte', 'markt'], ['handel', 'Handeln', 'handel'], ['juno', 'Juno', 'juno'], ['depot', 'Depot', 'depot'], ['backtest', 'Backtest', 'backtest'], ['news', 'Nachrichten', 'news'], ['konto', 'Konto', 'konto']];

export default function App() {
  const r = useRoute(), page = r[0] || '';
  const [chat, setChat] = useState(false), [more, setMore] = useState(false);
  const mkt = useStore(s => s.ui.mkt), nrec = useStore(s => s.recs.filter(x => x.status === 'neu').length);
  const [mood] = useJunoMood();
  const eq = useStore(s => s) && equity();
  const view = page === 'handel' ? <Trade id={r[1] || mkt} /> : page === 'juno' ? <Juno openChat={() => setChat(true)} /> : page === 'depot' ? <Depot /> : page === 'backtest' ? <Backtest /> :
    page === 'news' ? <NewsPage /> : page === 'konto' ? <Account /> : <Markets />;
  const link = (p: string) => p === 'handel' ? '#/handel/' + mkt : '#/' + p;
  return (
    <div className="app">
      <aside className="side">
        <div className="brand"><i />Pegel<span>Beta</span></div>
        <nav className="nav">{NAV.map(([p, n, ic]) => <a key={p} href={link(p)} className={page === p ? 'on' : ''}><Icon n={ic} />{n}{p === 'juno' && nrec > 0 && <span className="pill-n">{nrec}</span>}</a>)}</nav>
        <div className="juno-mini" onClick={() => setChat(true)}><Robot mood={mood} size={42} /><div><b style={{ fontSize: 13 }}>Juno fragen</b><div className="small muted">immer erreichbar</div></div></div>
        <div className="small muted" style={{ padding: '6px 8px 0' }}>Konto <b className="num" style={{ color: 'var(--ink)' }}>{usd(eq)}</b></div>
      </aside>
      <div>
        <div className="topbar"><div className="brand" style={{ padding: 0 }}><i />Pegel<span>Beta</span></div><span className="num small">{usd(eq)}</span></div>
        <main className="main">{view}</main>
      </div>
      <nav className="tabbar">
        {NAV.slice(0, 4).map(([p, n, ic]) => <a key={p} href={link(p)} className={page === p ? 'on' : ''}><Icon n={ic} />{n}</a>)}
        <a href="#" onClick={e => { e.preventDefault(); setMore(!more); }} className={['backtest', 'news', 'konto'].includes(page) ? 'on' : ''}><Icon n="mehr" />Mehr</a>
      </nav>
      {more && <div className="drawer" style={{ height: 'auto', top: 'auto', bottom: 0 }} onClick={() => setMore(false)}>
        <header><b className="grow">Mehr</b><button className="btn ghost sm">Schließen</button></header>
        <nav className="nav" style={{ padding: 10 }}>{NAV.slice(4).map(([p, n, ic]) => <a key={p} href={'#/' + p}><Icon n={ic} />{n}</a>)}</nav>
      </div>}
      {!chat && <button className="fab" onClick={() => setChat(true)} aria-label="Juno fragen"><Robot mood={mood} size={44} /><span className="fab-l">Juno fragen</span>{nrec > 0 && <span className="pill-n">{nrec}</span>}</button>}
      {chat && <ChatDrawer onClose={() => setChat(false)} />}
      <Toasts />
    </div>
  );
}

const SUGG = ['Was empfiehlst du?', 'Analysiere BTC', 'Wie läuft mein Depot?', 'Wie gut bist du?', 'Was ist ein Trailing-Stop?', 'News zu Gold'];
function ChatDrawer({ onClose }: { onClose: () => void }) {
  const msgs = useStore(s => s.chat), [q, setQ] = useState(''), [busy, setBusy] = useState(false), end = useRef<HTMLDivElement>(null);
  const [mood] = useJunoMood(), [glad, setGlad] = useState(false);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end', behavior: 'smooth' }); }, [msgs.length, busy]);
  const send = async (text: string) => {
    if (!text.trim() || busy) return; setQ(''); setBusy(true);
    await ask(text.trim());
    setBusy(false); setGlad(true); setTimeout(() => setGlad(false), 1800);
  };
  const take = (s: Signal) => { const err = execute({ ...s }, 'du'); toast(err || `${s.side > 0 ? 'Long' : 'Short'} ${s.mkt} nach Junos Plan eröffnet`); };
  return (
    <div className="drawer" role="dialog" aria-label="Chat mit Juno">
      <header><Robot mood={busy ? 'think' : glad ? 'happy' : mood === 'sleep' ? 'idle' : mood} size={44} /><div className="grow"><b>Juno</b><div className="small muted">{busy ? 'schreibt …' : <><span className="status-dot" style={{ width: 6, height: 6, marginRight: 5, verticalAlign: 1 }} />immer für dich da</>}</div></div><button className="btn ghost sm" onClick={onClose}>Schließen</button></header>
      <div className="msgs">
        {!msgs.length && <div className="msg juno">Hallo, ich bin Juno! Frag mich zu Märkten, deinem Depot oder Trading-Begriffen. Ich analysiere Charts mit meinem trainierten Modell und beachte aktuelle Nachrichten.</div>}
        {msgs.map(m => <div key={m.id} className={'msg ' + m.from}>{md(m.text)}
          {m.card?.sig && <div style={{ marginTop: 8 }}><button className="btn sm dark" onClick={() => take(m.card.sig)}>Plan übernehmen ({m.card.sig.side > 0 ? 'Long' : 'Short'})</button> <button className="btn sm" onClick={() => go('handel/' + m.card.sig.mkt)}>Chart</button></div>}
          <span className="ts">{new Date(m.t * 1000).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span></div>)}
        {busy && <div className="msg juno"><span className="typing"><i /><i /><i /></span></div>}
        <div ref={end} />
      </div>
      <div className="sugg">{SUGG.map(s => <button key={s} onClick={() => send(s)}>{s}</button>)}</div>
      <form className="chatin" onSubmit={e => { e.preventDefault(); send(q); }}><input type="text" placeholder="Frag Juno …" maxLength={500} value={q} onChange={e => setQ(e.target.value)} autoFocus /><button className="btn dark" disabled={busy || !q.trim()} aria-label="Senden">↑</button></form>
    </div>
  );
}
