import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { catchUp, ensureWatch } from './lib/paper';
import { startJuno } from './lib/juno';
import { initCloud } from './lib/cloud';
import { latest } from './lib/news';

// Pegel darf nicht unsichtbar in fremden Seiten laufen (Schutz vor untergeschobenen Klicks)
if (window.top !== window.self) { let same = false; try { same = window.top!.location.origin === location.origin; } catch { /* fremde Seite */ }
  if (!same) { document.body.innerHTML = '<p style="font:15px system-ui;padding:20px"><a href="' + location.href.replace(/"/g, '') + '" target="_top">Pegel öffnen</a></p>'; throw new Error('Pegel kann nicht eingebettet werden.'); } }

createRoot(document.getElementById('root')!).render(<App />);
initCloud().finally(() => {
  catchUp().catch(() => {}).finally(() => ensureWatch());
  latest().catch(() => {});
  startJuno();
});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
