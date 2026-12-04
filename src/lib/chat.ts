// Junos Chat – ohne Sprachmodell: erkennt Absichten, beantwortet Fachfragen aus einem Wissensspeicher
// und holt sich für Markt-Fragen echte Analysen aus der Chart-KI.
import { MARKETS, BY_ID, CLS_NAME } from './markets';
import { get, set, uid } from './store';
import { analyze, index, LEVEL_TXT } from './juno';
import { equity, upnl } from './paper';
import { last, price } from './data';
import * as news from './news';

const KB: [string[], string][] = [
  [['stop loss', 'stop-loss', 'stoploss', 'sl '], 'Ein **Stop-Loss** ist ein Preis, bei dem eine Position automatisch geschlossen wird, um den Verlust zu begrenzen. Bei Long liegt er unter dem Einstieg, bei Short darüber. Ich setze ihn standardmäßig 1,5 ATR vom Einstieg entfernt – so weit, dass normales Rauschen ihn selten auslöst.'],
  [['take profit', 'take-profit', 'tp '], 'Ein **Take-Profit** schließt eine Position automatisch, sobald ein Zielpreis erreicht ist. Du kannst in Pegel mehrere Ziele staffeln (z. B. 50 % bei Ziel 1, Rest bei Ziel 2).'],
  [['trailing'], 'Ein **Trailing-Stop** wandert mit dem Kurs mit: steigt der Kurs (bei Long), zieht der Stop im festen Abstand nach – fällt der Kurs, bleibt der Stop stehen. So sicherst du Gewinne, ohne den Trend zu früh zu verlassen. Ich aktiviere ihn nach dem ersten Teilgewinn mit 1,2 R Abstand.'],
  [['break even', 'break-even', 'breakeven', 'einstand'], '**Break-even** heißt: Der Stop wird auf den Einstiegskurs gezogen. Danach kann der Trade (bis auf Gebühren) nicht mehr ins Minus laufen. Ich mache das, sobald +1 R erreicht ist.'],
  [['teilgewinn', 'partial', 'teil-gewinn', 'scale out'], 'Ein **Teilgewinn** (Partial Take-Profit) schließt nur einen Teil der Position am Ziel. Ich nehme bei +1 R die Hälfte mit, ziehe den Stop auf Einstand und lasse den Rest mit Trailing-Stop laufen. So ist ein Gewinner selten noch ein Verlierer.'],
  [['was ist r', ' r-multiple', 'r multiple', 'was bedeutet r', 'erwartet r', 'in r'], '**R** ist das Risiko eines Trades: der Abstand zwischen Einstieg und Stop-Loss. +2 R heißt: doppelt so viel gewonnen wie riskiert. Wenn ich „erwartet +0,4 R“ sage, ist das meine Schätzung des durchschnittlichen Ergebnisses solcher Situationen in der Vergangenheit – keine Garantie.'],
  [['atr'], 'Der **ATR** (Average True Range) misst die durchschnittliche Schwankung je Kerze. Ich richte Stops und Ziele daran aus, damit sie zur aktuellen Unruhe des Marktes passen.'],
  [['hebel', 'leverage'], 'Mit **Hebel** bewegst du mehr Kapital, als du einsetzt. 10x Hebel: 1 % Kursbewegung = 10 % auf deinen Einsatz – in beide Richtungen. Sehr hoher Hebel führt schnell zur Liquidation. Ich wähle den Hebel so, dass höchstens 15 % deines Kontos als Sicherheit gebunden sind.'],
  [['liquidation', 'liquidiert'], 'Eine **Liquidation** passiert, wenn der Verlust fast die ganze hinterlegte Marge auffrisst – die Position wird dann zwangsweise geschlossen. In Pegel liegt der Liquidationspreis bei 90 % Verlust der Marge.'],
  [['marge', 'margin'], 'Die **Marge** ist das Geld, das als Sicherheit für eine gehebelte Position gebunden wird: Positionswert ÷ Hebel.'],
  [['long'], '**Long** heißt: Du kaufst und gewinnst, wenn der Kurs steigt.'],
  [['short', 'leerverkauf'], '**Short** heißt: Du verkaufst (leer) und gewinnst, wenn der Kurs fällt.'],
  [['limit order', 'limit-order', 'limitorder'], 'Eine **Limit-Order** wird nur zu deinem Preis oder besser ausgeführt: Kauf-Limit unter dem aktuellen Kurs, Verkauf-Limit darüber.'],
  [['stop order', 'stop-order', 'stoporder', 'stop-buy', 'stop buy'], 'Eine **Stop-Order** wird ausgelöst, wenn der Kurs eine Marke überschreitet – z. B. um bei einem Ausbruch über einen Widerstand einzusteigen.'],
  [['oco'], '**OCO** (One Cancels the Other) verbindet zwei Orders: wird eine ausgeführt, wird die andere gestrichen. In Pegel sind Stop-Loss und Take-Profit einer Position automatisch so verbunden.'],
  [['rsi'], 'Der **RSI** (Relative-Stärke-Index) zeigt von 0 bis 100, wie stark die letzten Bewegungen waren. Über 70 gilt als überkauft, unter 30 als überverkauft – das allein ist aber kein zuverlässiges Signal.'],
  [['macd'], 'Der **MACD** ist die Differenz zweier gleitender Durchschnitte (12 und 26). Das Histogramm zeigt, ob das Momentum zu- oder abnimmt.'],
  [['ema', 'gleitender durchschnitt', 'moving average', 'sma'], 'Ein **gleitender Durchschnitt** glättet den Kurs. EMA gewichtet neue Kerzen stärker. Kurs über EMA 200 = langfristiger Aufwärtstrend (Faustregel).'],
  [['bollinger'], '**Bollinger-Bänder** liegen zwei Standardabweichungen um den 20er-Durchschnitt. Enge Bänder bedeuten Ruhe – oft vor einer größeren Bewegung.'],
  [['unterstützung', 'widerstand', 'support', 'resistance'], '**Unterstützung** ist ein Bereich, an dem Käufer früher eingestiegen sind; **Widerstand** einer, an dem Verkäufer dominierten. Brüche solcher Zonen lösen oft starke Bewegungen aus.'],
  [['volumen', 'volume'], 'Das **Volumen** zeigt, wie viel gehandelt wurde. Bewegungen mit hohem Volumen sind meist aussagekräftiger.'],
  [['spread'], 'Der **Spread** ist der Abstand zwischen Kauf- und Verkaufskurs – versteckte Kosten jedes Trades. Pegel rechnet pauschal 0,05 % Gebühr je Seite (Forex 0,01 %).'],
  [['diversif', 'streuen', 'klumpen'], '**Diversifikation** heißt Risiko streuen. Ich halte höchstens 3 Krypto-Positionen gleichzeitig, weil Kryptos oft gemeinsam fallen.'],
  [['drawdown', 'rückgang'], 'Der **Drawdown** ist der Rückgang vom bisherigen Höchststand des Kontos. Wenn mein Konto mehr als 10 % unter dem Hoch liegt, halbiere ich automatisch das Risiko je Trade.'],
  [['positionsgröße', 'positionsgrösse', 'wie viel investier', 'wieviel investier', 'risiko pro trade', 'risk per trade'], 'Ich bestimme die **Positionsgröße** über das Risiko: Kontostand × Risiko % ÷ Abstand zum Stop. Bei 1 % Risiko verlierst du am Stop also etwa 1 % des Kontos – egal wie volatil der Markt ist.'],
  [['backtest'], 'Ein **Backtest** spielt eine Strategie auf vergangenen Kursen durch. Wichtig: In Pegel benutze ich dabei nur den KI-Stand und die Nachrichten, die es zum jeweiligen Zeitpunkt schon gab. Sonst würde ich „die Zukunft kennen“ und die Ergebnisse wären geschönt.'],
  [['paper', 'spielgeld', 'echtgeld', 'echtes geld'], 'Pegel ist im Moment **Paper Trading**: Du handelst mit Spielgeld zu echten Kursen. Echtes Trading kommt später.'],
  [['funding'], 'Die **Funding-Rate** ist eine Gebühr zwischen Long- und Short-Haltern bei Perpetual-Futures. Im Paper Trading von Pegel wird sie (noch) nicht berechnet.'],
  [['perp', 'future'], 'Ein **Perpetual-Future** (Perp) ist ein Terminkontrakt ohne Ablaufdatum, der dem Kurs des Basiswerts folgt. Aktien und Rohstoffe kommen in Pegel als solche Perps von Binance – deshalb laufen sie auch nachts und am Wochenende.'],
  [['dca', 'sparplan', 'cost average'], '**DCA** (Durchschnittskosten-Effekt): Regelmäßig den gleichen Betrag investieren, egal wie der Kurs steht. Langweilig, aber für langfristige Anleger oft vernünftig.'],
  [['risk reward', 'chance risiko', 'crv', 'chance-risiko'], 'Das **Chance-Risiko-Verhältnis (CRV)** vergleicht möglichen Gewinn mit möglichem Verlust. Ein CRV von 2 heißt: 2 € Chance je 1 € Risiko.'],
  [['candlestick', 'kerze', 'docht'], 'Eine **Kerze** zeigt Eröffnung, Hoch, Tief und Schluss einer Zeiteinheit. Grün: Schluss über Eröffnung. Lange Dochte zeigen, dass eine Seite zurückgedrängt wurde.'],
  [['fibonacci', 'fib'], '**Fibonacci-Retracements** (38,2 %, 50 %, 61,8 %) sind beliebte Rücksetzer-Zonen. Ich benutze sie nicht direkt – meine Analyse ist datengetrieben.'],
  [['divergenz', 'divergence'], 'Eine **Divergenz** liegt vor, wenn der Kurs ein neues Hoch macht, ein Indikator (z. B. RSI) aber nicht – ein Hinweis auf nachlassende Kraft.'],
  [['fomo'], '**FOMO** ist die Angst, etwas zu verpassen. Sie verleitet zu späten, teuren Einstiegen. Mein Rat: Plan vor dem Trade, nicht danach.'],
];
const HELP = 'Du kannst mich zum Beispiel fragen:\n• „Analysiere BTC“ oder „Wie steht Gold auf 4h?“\n• „Was empfiehlst du gerade?“\n• „Wie läuft mein Depot?“\n• „Warum hast du ETH gekauft?“\n• „Was ist ein Trailing-Stop?“\n• „News zu Tesla“\n• „Wie gut bist du?“\n• „Wechsel in den Autopilot“';

const norm = (s: string) => ' ' + s.toLowerCase().replace(/[?!.,;:„“"()]/g, ' ').replace(/\s+/g, ' ') + ' ';
const ALIAS: Record<string, string> = { bitcoin: 'BTC', ethereum: 'ETH', ether: 'ETH', solana: 'SOL', ripple: 'XRP', gold: 'XAU', silber: 'XAG', öl: 'CL', oel: 'CL', rohöl: 'CL', brent: 'BZ', gas: 'NATGAS', erdgas: 'NATGAS',
  kupfer: 'COPPER', platin: 'XPT', euro: 'EURUSD', 'eur/usd': 'EURUSD', pfund: 'GBPUSD', yen: 'USDJPY', 'sp500': 'SPY', 's&p': 'SPY', nasdaq: 'QQQ', dogecoin: 'DOGE', cardano: 'ADA' };
export function findMarket(text: string): string | null {
  const t = norm(text);
  for (const [k, v] of Object.entries(ALIAS)) if (t.includes(' ' + k + ' ')) return v;
  for (const m of MARKETS) if (t.includes(' ' + m.id.toLowerCase() + ' ') || (m.id.length > 3 && t.includes(' ' + m.id.toLowerCase()))) return m.id;
  for (const m of MARKETS) if (m.name.length > 3 && t.includes(' ' + m.name.toLowerCase().split(' ')[0] + ' ')) return m.id;
  return null;
}
const findTf = (t: string) => /\b(15 ?m|15 ?min)/.test(t) ? '15m' : /\b(4 ?h|4 ?std|vier stunden)/.test(t) ? '4h' : /\b(1 ?d|tag|daily|täglich)/.test(t) ? '1d' : /\b(1 ?h|stunde)/.test(t) ? '1h' : null;
const eur = (x: number) => (x >= 0 ? '' : '−') + Math.abs(x).toLocaleString('de-DE', { maximumFractionDigits: 2, minimumFractionDigits: 2 }) + ' $';
const fp = (x: number) => (+x.toPrecision(6)).toLocaleString('de-DE', { maximumFractionDigits: 8 });
const de = (x: number, d = 2) => (x > 0 ? '+' : '') + x.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

async function answer(q: string): Promise<{ text: string; card?: any }> {
  const t = norm(q), st = get();
  if (/^ ?(hi|hallo|hey|moin|servus|guten (morgen|tag|abend)) /.test(t)) return { text: `Hallo! Ich bin Juno. ${st.juno.mode === 'berater' ? 'Ich bin gerade im Berater-Modus und gebe dir nur Empfehlungen.' : st.juno.mode === 'copilot' ? 'Ich bin im Co-Pilot-Modus und handle innerhalb deiner Grenzen selbst.' : 'Ich bin im Autopilot und handle selbstständig.'}\n\n${HELP}` };
  if (/ (hilfe|help|was kannst du|wie funktionierst du) /.test(t)) return { text: HELP };
  if (/ (danke|dankeschön|thx) /.test(t)) return { text: 'Gern! Ich bin immer hier, wenn du Fragen hast.' };
  // Modus wechseln
  const mode = / autopilot /.test(t) ? 'autopilot' : / (co-pilot|copilot|co pilot) /.test(t) ? 'copilot' : / berater /.test(t) ? 'berater' : null;
  if (mode && / (wechsel|stell|schalt|aktivier|mach|geh|setz|änder)/.test(t)) {
    set(s => { s.juno.mode = mode as any; });
    return { text: mode === 'autopilot' ? 'Okay, Autopilot ist an. Ich handle jetzt selbstständig auf deinen ausgewählten Märkten – mit Stop-Loss, Teilgewinn und Trailing-Stop. Du kannst jederzeit eingreifen oder mich pausieren.' :
      mode === 'copilot' ? `Co-Pilot ist an. Ich handle selbst, aber nur innerhalb deiner Grenzen: ${st.juno.risk} % Risiko je Trade, höchstens ${st.juno.maxPos} Positionen, Tagesverlust-Stopp bei ${st.juno.maxDayLoss} %.` :
      'Berater-Modus ist an. Ich handle nicht mehr selbst, sondern schlage dir Trades vor – du entscheidest.' };
  }
  if (/ (pause|pausier|stopp dich|halt an|aus schalten|ausschalten) /.test(t)) { set(s => { s.juno.on = false; }); return { text: 'Ich pausiere. Offene Positionen laufen mit ihren Stops und Zielen weiter.' }; }
  if (/ (weiter machen|weitermachen|fortsetzen|starte dich|wieder an|aufwachen) /.test(t)) { set(s => { s.juno.on = true; }); return { text: 'Bin wieder da und beobachte die Märkte.' }; }
  // Depot
  if (/ (depot|konto|portfolio|kontostand|wie läuft|wie laeuft|gewinn|verlust|bilanz) /.test(t) && !findMarket(q)) {
    const eq = equity(st), pos = st.positions;
    const lines = pos.map(p => { const px = last[p.mkt]?.p ?? p.entry; return `• ${p.mkt} ${p.side > 0 ? 'Long' : 'Short'} ${p.lev}x: ${eur(upnl(p, px))} (${p.by === 'juno' ? 'von mir' : 'von dir'})`; });
    const closed = st.history.slice(0, 50), won = closed.filter(h => h.pnl > 0).length;
    return { text: `Dein Konto steht bei **${eur(eq)}** (Start ${eur(st.start)}, ${de((eq / st.start - 1) * 100)} %).\n` +
      (pos.length ? `Offene Positionen:\n${lines.join('\n')}` : 'Keine offenen Positionen.') + (closed.length ? `\nVon den letzten ${closed.length} Abschlüssen waren ${won} im Plus.` : '') };
  }
  // Warum gehandelt
  if (/ (warum|wieso|weshalb) /.test(t) && (/ (gekauft|verkauft|eröffnet|gehandelt|short|long|trade|position) /.test(t))) {
    const mk = findMarket(q), r = st.recs.find(x => (!mk || x.mkt === mk) && (x.status === 'ausgeführt' || x.status === 'übernommen')) || st.recs.find(x => !mk || x.mkt === mk);
    if (!r) return { text: mk ? `Zu ${mk} habe ich zuletzt nichts gehandelt oder empfohlen.` : 'Ich habe zuletzt nichts gehandelt.' };
    return { text: `${r.side > 0 ? 'Long' : 'Short'} ${r.mkt} (${r.tf}) – meine Gründe:\n${r.reasons.map(x => '• ' + x).join('\n')}${r.news ? '\n• ' + r.news : ''}\n\nErwartet habe ich im Schnitt ${de(r.q)} R. Das ist eine Wahrscheinlichkeitsaussage – einzelne Trades können trotzdem verlieren.` };
  }
  // Wie gut bist du
  if (/ (wie gut|trefferquote|erfolgsquote|performance|backtest ergebnis|vertrauen|zuverlässig|bist du gut) /.test(t)) {
    const ix = await index(); const ts = ix.snaps.filter(s => s.test);
    const lv = st.juno.level, rs = ts.map(s => s.test.levels[lv].alle.ret);
    const pos = rs.filter(r => r > 0).length, avg = rs.reduce((a, b) => a + b, 0) / Math.max(1, rs.length);
    return { text: `Ehrliche Antwort: Ich wurde für jedes Halbjahr nur mit älteren Daten trainiert und dann im folgenden Halbjahr getestet, das ich nie gesehen hatte. Auf Stufe „${lv}“ war ich in ${pos} von ${rs.length} Halbjahren im Plus, im Schnitt ${de(avg * 100, 1)} % je Halbjahr (bei 1 % Risiko je Trade).\n\n${ts.map(s => `• ab ${new Date(s.cutoff * 1000).toLocaleDateString('de-DE')}: ${de(s.test.levels[lv].alle.ret * 100, 1)} % (${s.test.levels[lv].alle.trades} Trades)`).join('\n')}\n\nVergangene Ergebnisse sind keine Garantie für die Zukunft.` };
  }
  // Empfehlung
  if (/ (empfiehl|empfehlung|was soll ich|tipp|signal|was kaufen|chance|gelegenheit) /.test(t) && !findMarket(q)) {
    const recs = st.recs.filter(r => r.status === 'neu').slice(0, 4);
    if (!recs.length) return { text: `Gerade habe ich kein Signal, das stark genug ist (Stufe „${st.juno.level}“). Das ist normal – auf „Vorsichtig“ melde ich mich nur, wenn die Lage wirklich überzeugt. Du kannst mich nach einem bestimmten Markt fragen, z. B. „Analysiere ETH“.` };
    return { text: 'Meine aktuellen Empfehlungen:\n' + recs.map(r => `• ${r.side > 0 ? 'Long' : 'Short'} ${r.mkt} (${r.tf}) bei ${fp(r.entry)}, Stop ${fp(r.sl)}, Ziel 1 ${fp(r.tp1)} – erwartet ${de(r.q)} R`).join('\n') + '\n\nDu findest sie mit „Übernehmen“-Knopf im Juno-Bereich.' };
  }
  // News
  if (/ (news|nachricht|meldung|schlagzeile) /.test(t)) {
    const mk = findMarket(q), items = await news.latest();
    const rel = (mk ? items.filter(n => n.assets.includes(mk)) : items).slice(0, 5);
    if (!rel.length) return { text: mk ? `Zu ${BY_ID[mk].name} habe ich in den letzten Tagen keine Meldungen gesammelt.` : 'Gerade liegen keine Nachrichten vor.' };
    const md = mk ? news.mood(items, mk, Date.now() / 1000, 24) : null;
    return { text: (md ? `Stimmung zu ${BY_ID[mk!].name} (24 Std.): ${md.score > 0.15 ? 'positiv' : md.score < -0.15 ? 'negativ' : 'neutral'} (${md.n} Meldungen)\n` : 'Neueste Meldungen:\n') +
      rel.map(n => `• ${n.title} (${n.src}, ${new Date(n.t * 1000).toLocaleString('de-DE', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })})`).join('\n') };
  }
  // Wissensfragen
  if (/ (was ist|was sind|was bedeutet|erklär|erklaer|wie funktioniert|was heißt|was heisst|unterschied) /.test(t) || q.trim().split(' ').length <= 3) {
    const hit = KB.find(([ks]) => ks.some(k => t.includes(k.trim().length <= 3 ? ' ' + k.trim() + ' ' : k)));
    if (hit) return { text: hit[1] };
  }
  // Marktanalyse
  const mk = findMarket(q);
  if (mk) {
    const tf = findTf(t) || '4h', m = BY_ID[mk];
    if (tf === '15m' && m.cls !== 'crypto') return { text: '15-Minuten-Analysen mache ich nur für Kryptos. Frag mich nach 1h, 4h oder 1d.' };
    const sig = await analyze(mk, tf).catch(() => null);
    if (!sig) return { text: `Für ${m.name} bekomme ich gerade nicht genug Kursdaten für ${tf}.` };
    const dir = sig.side > 0 ? 'steigende' : 'fallende', str = sig.q >= sig.thr ? 'stark genug für ein Signal' : sig.q > 0 ? 'leicht positiv, aber unter meiner Schwelle' : 'nicht vorteilhaft';
    const p = await price(mk).catch(() => sig.price);
    return {
      text: `**${m.name}** (${CLS_NAME[m.cls]}, ${tf}) – Kurs ${fp(p)}\nIch sehe eher ${dir} Kurse. Erwartung: ${de(sig.q)} R (Long ${de(sig.pl)} / Short ${de(sig.ps)}) – ${str} (Schwelle ${de(sig.thr)} R auf „${st.juno.level}“).\n\nWas ich sehe:\n${sig.reasons.map(x => '• ' + x).join('\n')}` +
        (sig.news ? `\n\nNachrichten: ${sig.news.block || sig.news.note || 'keine relevanten Meldungen'}` : '') +
        (sig.pass ? `\n\nPlan: ${sig.side > 0 ? 'Long' : 'Short'} bei ${fp(sig.price)}, Stop ${fp(sig.sl)}, Teilgewinn bei ${fp(sig.tp1)}, danach Trailing-Stop.` : '') +
        (!m.trained ? '\n\nHinweis: Diesen Markt kenne ich nicht aus meinem Training – ich übertrage nur, was ich bei ähnlichen Märkten gelernt habe.' : ''),
      card: sig.pass ? { sig } : undefined };
  }
  if (/ (stufe|level|vorsichtig|aggressiv|aktiv) /.test(t)) return { text: `Ich arbeite gerade auf Stufe „${LEVEL_TXT[st.juno.level]}“. Du kannst das im Juno-Bereich unter Einstellungen ändern.` };
  const hit = KB.find(([ks]) => ks.some(k => t.includes(k)));
  if (hit) return { text: hit[1] };
  return { text: `Das habe ich nicht ganz verstanden. Ich bin (noch) kein Sprachmodell, sondern verstehe vor allem Fragen zu Märkten, deinem Depot und Trading-Begriffen.\n\n${HELP}` };
}
export async function ask(q: string) {
  q = String(q).slice(0, 500);
  set(s => { s.chat.push({ id: uid(), from: 'du', text: q, t: Date.now() / 1000 }); s.chat = s.chat.slice(-200); });
  let a: { text: string; card?: any };
  const t0 = Date.now();
  try { a = await answer(q); } catch (e: any) { a = { text: 'Da ist etwas schiefgelaufen: ' + (e?.message || e) }; }
  // kurze, natürliche „Tipp“-Pause, länger bei längeren Antworten
  const wait = Math.min(1600, 450 + a.text.length * 3) - (Date.now() - t0); if (wait > 0) await new Promise(r => setTimeout(r, wait));
  set(s => { s.chat.push({ id: uid(), from: 'juno', text: a.text, card: a.card, t: Date.now() / 1000 }); s.chat = s.chat.slice(-200); });
}
