import { useEffect, useMemo, useState } from 'react';
import { MARKETS, GROUPS, Market } from '../lib/markets';
import { stats, Stat } from '../lib/data';
import { useStore, set } from '../lib/store';
import { fmtPx } from '../components/Chart';
import { usePrices, go } from '../ui';

export default function Markets() {
  const watchl = useStore(s => s.watch), recs = useStore(s => s.recs);
  const [tab, setTab] = useState('Favoriten'), [q, setQ] = useState('');
  const [st, setSt] = useState<Record<string, Stat>>({});
  useEffect(() => { let on = true; const f = () => stats(MARKETS).then(r => on && setSt(r)); f(); const t = setInterval(f, 60000); return () => { on = false; clearInterval(t); }; }, []);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (s) return MARKETS.filter(m => m.id.toLowerCase().includes(s) || m.name.toLowerCase().includes(s));
    if (tab === 'Favoriten') return watchl.map(id => MARKETS.find(m => m.id === id)!).filter(Boolean);
    if (tab === 'Bewegung') return MARKETS.filter(m => st[m.id]).sort((a, b) => Math.abs(st[b.id].chg) - Math.abs(st[a.id].chg)).slice(0, 25);
    return MARKETS.filter(m => m.group === tab);
  }, [tab, q, watchl, st]);
  const live = usePrices(list.slice(0, 40).map(m => m.id));
  const active = new Set(recs.filter(r => r.status === 'neu').map(r => r.mkt));
  return (
    <div>
      <div className="row between"><h1>Märkte</h1><span className="small muted">{MARKETS.length} Märkte · Kurse live</span></div>
      <input type="text" placeholder="Suchen: Bitcoin, Apple, Gold, EURUSD …" value={q} onChange={e => setQ(e.target.value)} style={{ margin: '10px 0 12px' }} />
      {!q && <div className="tabs">{['Favoriten', 'Bewegung', ...GROUPS].map(g => <button key={g} className={tab === g ? 'on' : ''} onClick={() => setTab(g)}>{g}</button>)}</div>}
      <div className="mrow small muted" style={{ cursor: 'default', paddingTop: 0, paddingBottom: 6 }}><span /><span>Markt</span><span style={{ textAlign: 'right' }}>Kurs</span><span style={{ textAlign: 'right' }}>24 Std.</span></div>
      {list.map(m => <Row key={m.id} m={m} st={st[m.id]} p={live[m.id]} fav={watchl.includes(m.id)} sig={active.has(m.id)} />)}
      {!list.length && <div className="empty">{tab === 'Favoriten' ? 'Noch keine Favoriten – tippe auf den Stern bei einem Markt.' : 'Nichts gefunden.'}</div>}
    </div>
  );
}
function Row({ m, st, p, fav, sig }: { m: Market; st?: Stat; p?: number; fav: boolean; sig: boolean }) {
  const px = p ?? st?.last, chg = st ? (p && st.last ? (p / (st.last / (1 + st.chg / 100)) - 1) * 100 : st.chg) : undefined;
  return (
    <div className="mrow" onClick={() => go('handel/' + m.id)}>
      <button className={'star' + (fav ? ' on' : '')} aria-label="Favorit" onClick={e => { e.stopPropagation(); set(s => { s.watch = fav ? s.watch.filter(x => x !== m.id) : [...s.watch, m.id]; }); }}>{fav ? '★' : '☆'}</button>
      <div style={{ minWidth: 0 }}>
        <div className="row" style={{ gap: 6 }}><span className="ticker">{m.id}</span>{sig && <span className="chip juno">Juno-Signal</span>}</div>
        <div className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</div>
      </div>
      <div className="num" style={{ textAlign: 'right', fontWeight: 550 }}>{px ? fmtPx(px) : '–'}</div>
      <div className={'num ' + (chg === undefined ? 'muted' : chg >= 0 ? 'up' : 'down')} style={{ textAlign: 'right' }}>{chg === undefined ? '–' : (chg >= 0 ? '+' : '') + chg.toFixed(2).replace('.', ',') + ' %'}</div>
    </div>
  );
}
