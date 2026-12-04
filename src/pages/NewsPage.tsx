import { useEffect, useState } from 'react';
import { latest, cached, News } from '../lib/news';
import { BY_ID } from '../lib/markets';
import { useNewsV, ago, Disclaimer } from '../ui';
/** Nur echte https-Links (kein javascript: o. Ä. aus fremden Feeds) */
export const safeUrl = (u: string) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : undefined; } catch { return undefined; } };

export default function NewsPage() {
  useNewsV();
  const [f, setF] = useState(''), [loaded, setLoaded] = useState(false);
  useEffect(() => { latest(true).finally(() => setLoaded(true)); const t = setInterval(() => latest(), 300000); return () => clearInterval(t); }, []);
  const items = cached();
  const assets = [...new Set(items.flatMap(n => n.assets))].filter(a => BY_ID[a] || a === 'MAKRO').slice(0, 30);
  const list = items.filter(n => !f || n.assets.includes(f));
  return (
    <div>
      <h1>Nachrichten</h1>
      <p className="ink2" style={{ maxWidth: 760 }}>Pegel sammelt alle 30 Minuten Schlagzeilen aus öffentlichen Finanz-Feeds, ordnet sie Märkten zu und bewertet die Stimmung (Wortlisten-Verfahren, kein Sprachmodell). Juno nutzt das als <b>Risikofilter</b>: kein Trade gegen eine klare Nachrichtenlage und Pause direkt nach wichtigen Wirtschaftsdaten. Alles wird mit Zeitstempel archiviert, damit Backtests nur „damals bekannte“ Nachrichten sehen.</p>
      <div className="row" style={{ gap: 4, margin: '12px 0' }}>
        <button className={'btn sm ' + (!f ? 'dark' : '')} onClick={() => setF('')}>Alle</button>
        {assets.map(a => <button key={a} className={'btn sm ' + (f === a ? 'dark' : '')} onClick={() => setF(a)}>{a === 'MAKRO' ? 'Makro' : a}</button>)}
      </div>
      {!loaded && <div className="empty">Lade …</div>}
      {loaded && !list.length && <div className="empty">Noch keine Nachrichten. Das Archiv füllt sich, sobald der Sammel-Job auf GitHub läuft.</div>}
      {list.slice(0, 150).map(n => <Item key={n.id} n={n} />)}
      <Disclaimer />
    </div>
  );
}
function Item({ n }: { n: News }) {
  const tone = n.s > 0.15 ? ['up', 'positiv'] : n.s < -0.15 ? ['down', 'negativ'] : ['', 'neutral'];
  return (
    <div style={{ borderBottom: '1px solid var(--line)', padding: '10px 0' }}>
      <a href={safeUrl(n.url)} target="_blank" rel="noopener noreferrer nofollow" style={{ textDecoration: 'none', fontWeight: 550 }}>{n.title}</a>
      <div className="row small muted" style={{ gap: 6, marginTop: 4 }}>
        <span>{n.src}</span><span>· {ago(n.t)}</span>
        <span className={'chip ' + tone[0]}>{tone[1]}</span>
        {n.imp >= 2 && <span className="chip dark">wichtig</span>}
        {n.assets.map(a => <a key={a} href={BY_ID[a] ? '#/handel/' + a : undefined} className="chip">{a === 'MAKRO' ? 'Makro' : a}</a>)}
      </div>
    </div>
  );
}
