import { useEffect, useMemo, useState } from 'react';
import { MARKETS, GROUPS, Market } from '../lib/markets';
import { stats, Stat } from '../lib/data';
import { useStore, set } from '../lib/store';
import { fmtPx } from '../components/Chart';
import { usePrices, go, Ava, Spark, usd, sgnUsd, pc, cls } from '../ui';
import Robot, { Typewriter } from '../components/Robot';
import { useJunoMood } from './Juno';
import { equity } from '../lib/paper';

export default function Markets() {
  const watchl = useStore(s => s.watch), recs = useStore(s => s.recs), all = useStore(s => s);
  const [mood, say] = useJunoMood();
  const eq = equity(all), dif = eq - all.start;
  const [tab, setTab] = useState('Favoriten'), [q, setQ] = useState('');
  const active = new Set(recs.filter(r => r.status === 'neu').map(r => r.mkt));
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
  return (
    <div>
      <div className="hero">
        <div className="lbl">Depot · Spielgeld</div>
        <div className="big">{usd(eq)}</div>
        <div className={'chg ' + cls(dif)}>{dif >= 0 ? '▲' : '▼'} {sgnUsd(dif)} ({pc(eq / all.start - 1)}) <span className="muted" style={{ fontWeight: 500 }}>seit Start</span></div>
        <Spark pts={[all.start, ...all.equity.map(e => e[1]), eq]} />
      </div>
      <div className="juno-strip" onClick={() => go('juno')}>
        <Robot mood={mood} size={46} />
        <div className="grow"><div className="small muted" style={{ fontWeight: 600 }}>Juno</div><div style={{ fontWeight: 550 }}><Typewriter text={say} /></div></div>
        {active.size > 0 && <span className="chip juno">{active.size} Signal{active.size > 1 ? 'e' : ''}</span>}
      </div>
      <div className="row between sec" style={{ marginBottom: 12 }}><h2 style={{ margin: 0 }}>Märkte</h2><span className="small muted">{MARKETS.length} Märkte · live</span></div>
      <input type="text" placeholder="Suchen: Bitcoin, Apple, Gold, EURUSD …" value={q} onChange={e => setQ(e.target.value)} style={{ marginBottom: 14 }} />
      {!q && <div className="tabs">{['Favoriten', 'Bewegung', ...GROUPS].map(g => <button key={g} className={tab === g ? 'on' : ''} onClick={() => setTab(g)}>{g}</button>)}</div>}
      {list.map(m => <Row key={m.id} m={m} st={st[m.id]} p={live[m.id]} fav={watchl.includes(m.id)} sig={active.has(m.id)} />)}
      {!list.length && <div className="empty">{tab === 'Favoriten' ? 'Noch keine Favoriten – tippe auf den Stern bei einem Markt.' : 'Nichts gefunden.'}</div>}
    </div>
  );
}
function Row({ m, st, p, fav, sig }: { m: Market; st?: Stat; p?: number; fav: boolean; sig: boolean }) {
  const px = p ?? st?.last, chg = st ? (p && st.last ? (p / (st.last / (1 + st.chg / 100)) - 1) * 100 : st.chg) : undefined;
  return (
    <div className="mrow" onClick={() => go('handel/' + m.id)}>
      <Ava id={m.id} cls={m.cls} />
      <div style={{ minWidth: 0 }}>
        <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}><span style={{ fontWeight: 650, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{m.name}</span>{sig && <span className="chip juno">Signal</span>}</div>
        <div className="small muted">{m.id}</div>
      </div>
      <div><div className="px">{px ? fmtPx(px) : '–'}</div><div className={'pc ' + (chg === undefined ? 'muted' : chg >= 0 ? 'up' : 'down')}>{chg === undefined ? '–' : (chg >= 0 ? '▲ ' : '▼ ') + Math.abs(chg).toFixed(2).replace('.', ',') + ' %'}</div></div>
      <button className={'star' + (fav ? ' on' : '')} aria-label="Favorit" onClick={e => { e.stopPropagation(); set(s => { s.watch = fav ? s.watch.filter(x => x !== m.id) : [...s.watch, m.id]; }); }}>{fav ? '★' : '☆'}</button>
    </div>
  );
}
