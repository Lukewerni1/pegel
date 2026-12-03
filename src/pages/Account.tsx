import { useState } from 'react';
import { useAuth, toast, Disclaimer, ago } from '../ui';
import { signIn, signUp, signOut, resetPw } from '../lib/cloud';
import { get } from '../lib/store';

export default function Account() {
  const a = useAuth();
  const [mode, setMode] = useState<'in' | 'up'>('in'), [email, setEmail] = useState(''), [pw, setPw] = useState(''), [busy, setBusy] = useState(false), [msg, setMsg] = useState('');
  const go = async () => {
    setBusy(true); setMsg('');
    try {
      if (mode === 'in') { await signIn(email, pw); toast('Angemeldet'); }
      else { const r = await signUp(email, pw); setMsg(r === 'confirm' ? 'Fast geschafft: Wir haben dir eine E-Mail geschickt. Bitte bestätige den Link darin.' : 'Konto erstellt.'); }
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
          <p className="small muted">{a.syncing ? 'Gleiche ab …' : a.lastSync ? `In der Cloud gespeichert (${ago(a.lastSync / 1000)})` : ''}{a.err ? ' · Fehler: ' + a.err : ''}</p>
        </div>
      ) : (
        <div className="box">
          <div className="seg full" style={{ marginBottom: 6 }}><button className={mode === 'in' ? 'on' : ''} onClick={() => setMode('in')}>Anmelden</button><button className={mode === 'up' ? 'on' : ''} onClick={() => setMode('up')}>Registrieren</button></div>
          <label className="f">E-Mail</label><input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} />
          <label className="f">Passwort</label><input type="password" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} value={pw} onChange={e => setPw(e.target.value)} onKeyDown={e => e.key === 'Enter' && go()} />
          <button className="btn dark full" style={{ marginTop: 14 }} disabled={busy || !email || pw.length < 6} onClick={go}>{mode === 'in' ? 'Anmelden' : 'Konto erstellen'}</button>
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
