import { useState } from 'react';
import { useAuth, toast, Disclaimer, ago } from '../ui';
import { signIn, signUp, signOut, resetPw, backupInfo, restoreBackup, pull } from '../lib/cloud';
import { get } from '../lib/store';

/** Mindestens 10 Zeichen, nicht nur eine Zeichenart, keine offensichtlichen Passwörter */
const WEAK = ['passwort', 'password', '12345678', 'qwertz', 'qwerty', 'pegel', 'trading', 'bitcoin', 'hallo', 'iloveyou'];
function pwProblem(pw: string, email: string) {
  if (pw.length < 10) return 'Das Passwort braucht mindestens 10 Zeichen.';
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(pw)).length;
  if (kinds < 3) return 'Nutze mindestens drei Arten: Kleinbuchstaben, Großbuchstaben, Zahlen, Sonderzeichen.';
  const low = pw.toLowerCase(); if (WEAK.some(w => low.includes(w))) return 'Das Passwort enthält ein zu leicht zu erratendes Wort.';
  const user = email.split('@')[0].toLowerCase(); if (user.length >= 4 && low.includes(user)) return 'Das Passwort darf nicht deinen E-Mail-Namen enthalten.';
  if (/(.)\1{3,}/.test(pw)) return 'Bitte keine langen Wiederholungen (z. B. aaaa).';
  return '';
}
export default function Account() {
  const a = useAuth();
  const [mode, setMode] = useState<'in' | 'up'>('in'), [email, setEmail] = useState(''), [pw, setPw] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const [fails, setFails] = useState(0), [waitUntil, setWaitUntil] = useState(0);
  const pwErr = mode === 'up' ? pwProblem(pw, email) : '';
  const go = async () => {
    if (Date.now() < waitUntil) return setMsg(`Zu viele Versuche – bitte ${Math.ceil((waitUntil - Date.now()) / 1000)} s warten.`);
    if (pwErr) return setMsg(pwErr);
    setBusy(true); setMsg('');
    try {
      if (mode === 'in') { try { await signIn(email.trim().toLowerCase(), pw); setFails(0); toast('Angemeldet'); } catch (e) { const f = fails + 1; setFails(f); if (f >= 3) setWaitUntil(Date.now() + Math.min(300, 15 * 2 ** (f - 3)) * 1000); throw e; } }
      else { const r = await signUp(email.trim().toLowerCase(), pw); setMsg(r === 'confirm' ? 'Fast geschafft: Wir haben dir eine E-Mail geschickt. Bitte bestätige den Link darin.' : 'Konto erstellt.'); }
    } catch (e: any) { setMsg(e.message); }
    setBusy(false);
  };
  const exportData = () => { const b = new Blob([JSON.stringify(get(), null, 1)], { type: 'application/json' }); const u = URL.createObjectURL(b); const l = document.createElement('a'); l.href = u; l.download = 'pegel-daten.json'; l.click(); URL.revokeObjectURL(u); };
  return (
    <div style={{ maxWidth: 640 }}>
      <h1>Konto</h1>
      {!a.ready ? <p className="muted">Lade …</p> : !a.configured ? (
        <div className="box soft">
          <h3>Gastmodus</h3>
          <p className="small ink2">Konten sind noch nicht freigeschaltet. Bis dahin speichert Pegel alles nur auf diesem Gerät (im Browser). Sobald die Anmeldung aktiv ist, kannst du dein Depot auf alle Geräte mitnehmen.</p>
        </div>
      ) : a.user ? (
        <div className="box">
          <div className="row between"><div><b>{a.user.email}</b><div className="small muted">Plan: {a.plan === 'gratis' ? 'Gratis (Beta)' : a.plan}</div></div><button className="btn" onClick={() => signOut()}>Abmelden</button></div>
          <div className="hr" />
          <p className="small muted">{a.syncing ? 'Gleiche ab …' : a.lastSync ? `In der Cloud gespeichert (${ago(a.lastSync / 1000)})` : ''}{a.err ? ' · Fehler: ' + a.err : ''} <button className="btn" disabled={a.syncing} onClick={() => pull()}>Jetzt abgleichen</button></p>
          {(() => { const b = backupInfo(); return b && (b.pos || b.hist) ? <p className="small muted">Auf diesem Gerät liegt ein älterer Stand ({b.pos} Positionen, {b.hist} abgeschlossene Trades, gesichert {ago(b.at / 1000)}). <button className="btn" onClick={() => { if (confirm('Diesen älteren Stand wiederherstellen? Der aktuelle Stand wird dafür gesichert.')) restoreBackup(); }}>Wiederherstellen</button></p> : null; })()}
        </div>
      ) : (
        <div className="box">
          <div className="seg full" style={{ marginBottom: 6 }}><button className={mode === 'in' ? 'on' : ''} onClick={() => setMode('in')}>Anmelden</button><button className={mode === 'up' ? 'on' : ''} onClick={() => setMode('up')}>Registrieren</button></div>
          <label className="f">E-Mail</label><input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
          <label className="f">Passwort</label><input type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={e => setPw(e.target.value)} onKeyDown={e => e.key === 'Enter' && go()} maxLength={128} />
          {mode === 'up' && pw && <p className={'small ' + (pwErr ? 'down' : 'up')} style={{ marginTop: 6 }}>{pwErr || 'Starkes Passwort ✓'}</p>}
          <button className="btn dark full" style={{ marginTop: 14 }} disabled={busy || !email || pw.length < (mode === 'up' ? 10 : 6)} onClick={go}>{mode === 'in' ? 'Anmelden' : 'Konto erstellen'}</button>
          {mode === 'in' && <button className="btn ghost sm" style={{ marginTop: 6 }} onClick={async () => { try { await resetPw(email); setMsg('Link zum Zurücksetzen ist unterwegs.'); } catch (e: any) { setMsg(e.message); } }} disabled={!email}>Passwort vergessen?</button>}
          {msg && <p className="small" style={{ marginTop: 8 }}>{msg}</p>}
          <p className="small muted" style={{ marginTop: 8 }}>Dein bisheriges Depot auf diesem Gerät wird beim ersten Anmelden übernommen.</p>
        </div>
      )}
      <div className="sec box soft">
        <h3>Pläne</h3>
        <p className="small ink2"><b>Gratis (Beta):</b> alle Funktionen, Juno handelt solange die App offen ist.<br /><b>Pro (kommt):</b> Juno handelt rund um die Uhr auf unserem Server, Benachrichtigungen aufs Handy, später echtes Trading.</p>
      </div>
      <div className="sec box">
        <h3>App installieren</h3>
        <p className="small ink2"><b>iPhone:</b> In Safari auf „Teilen“ → „Zum Home-Bildschirm“.<br /><b>Android:</b> In Chrome Menü ⋮ → „App installieren“.<br /><b>PC:</b> In Chrome/Edge das Installieren-Symbol in der Adresszeile.</p>
      </div>
      <div className="sec row"><button className="btn" onClick={exportData}>Meine Daten exportieren</button></div>
      <Disclaimer />
    </div>
  );
}
