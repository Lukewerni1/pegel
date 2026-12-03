# Pegel – Paper Trading mit Juno

Pegel ist eine Trading-App (zunächst nur Paper Trading mit Spielgeld) mit **Juno**, einer KI, die Charts analysiert, Nachrichten als Risikofilter nutzt und – je nach Modus – nur berät, innerhalb fester Grenzen handelt oder komplett selbst handelt.

Läuft als installierbare Web-App (PC + Handy, „Zum Home-Bildschirm“) und lässt sich später mit Capacitor als native iOS/Android-App verpacken.

## Was drin ist
- **108 Märkte**: 30 Kryptos (Binance), 50 Aktien + 8 ETFs und 8 Rohstoffe (Binance-Perps), 12 Forex-Paare (Kraken + Archiv) – live per WebSocket
- **Eigene Chart-Engine**: Kerzen, Volumen, EMA 20/50/200, Bollinger, RSI, MACD, Zoomen/Verschieben (Maus + Touch), Positions-/Stop-/Ziel-Linien
- **Paper Trading**: Markt-/Limit-/Stop-Orders, Hebel, Stop-Loss, bis zu 3 gestaffelte Take-Profits, Break-even, Trailing-Stop, Zeitlimit, Liquidation, Gebühren; beim Öffnen werden verpasste Kursbewegungen nachgespielt
- **Juno** (`src/ai/core.js`, `src/lib/juno.ts`): Entscheidungsbaum-Modelle (LightGBM, exportiert) mit 47 Merkmalen; Modi Berater / Co-Pilot / Autopilot; erklärt jede Einschätzung
- **Chat** (`src/lib/chat.ts`): ohne Sprachmodell – Wissensspeicher + Live-Analysen + Depot-Auskunft
- **Ehrlicher Backtest** (`src/lib/bt.worker.ts`): an jedem Zeitpunkt nur der KI-Stand, der damals existierte (ein Stand je Halbjahr), nur damalige Kerzen und archivierte Nachrichten
- **Nachrichten** (`scripts/news.mjs`): GitHub-Job sammelt alle 30 Min. RSS-Schlagzeilen, ordnet sie Märkten zu, bewertet die Stimmung und archiviert sie mit Zeitstempel
- **Konten** über Supabase (optional, sonst Gastmodus)

## Entwickeln
```
npm install
npm run dev        # http://localhost:5173
npm run build      # -> dist/
```

## Juno neu trainieren
Kursdaten (`.npy`, Spalten t,o,h,l,c,v,tb, Dateinamen `<klasse>_<name>_<5m|1h|1d>.npy`) in einen Ordner legen, dann:
```
python scripts/train.py <datenordner> public/models <cache-ordner>
node scripts/check.mjs <cache-ordner> public/models     # Browser rechnet exakt wie das Training?
```
Erzeugt `public/models/snap_<datum>.json` (ein Stand je Halbjahr + aktueller) und `index.json` mit den ehrlichen Halbjahres-Tests.

## Konten einrichten (Supabase)
1. Kostenloses Projekt auf supabase.com anlegen.
2. Im SQL-Editor `supabase/schema.sql` ausführen.
3. Unter *Authentication → URL Configuration* die Seiten-URL als „Site URL“ eintragen.
4. In `public/config.json` Projekt-URL und **anon**-Schlüssel eintragen (beide sind öffentlich, die Daten schützt die Row-Level-Security), committen.

## Hinweis
Simulation mit Spielgeld, keine Anlageberatung, keine Gewinngarantie.
