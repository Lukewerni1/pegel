import { createRoot } from 'react-dom/client';
import App from './App';
import './styles.css';
import { catchUp, ensureWatch } from './lib/paper';
import { startJuno } from './lib/juno';
import { initCloud } from './lib/cloud';
import { latest } from './lib/news';

createRoot(document.getElementById('root')!).render(<App />);
initCloud().finally(() => {
  catchUp().catch(() => {}).finally(() => ensureWatch());
  latest().catch(() => {});
  startJuno();
});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(() => {});
