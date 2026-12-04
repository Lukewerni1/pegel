// Juno – kleiner Roboter mit Gesichts-Bildschirm. Lebt: schwebt, blinzelt unregelmäßig, schaut der Maus/dem Finger nach,
// schaut sich um, wenn nichts passiert, hüpft und winkt beim Antippen. Stimmungen: ruhig, denkt, freut sich, aufmerksam, schläft, traurig.
import { useEffect, useRef, useState } from 'react';
export type Mood = 'idle' | 'think' | 'happy' | 'alert' | 'sleep' | 'sad';

// Ein gemeinsamer Zeiger für alle Roboter
let ptr = { x: -1, y: -1, t: 0 };
const subs = new Set<() => void>();
if (typeof window !== 'undefined') {
  let raf = 0;
  const onMove = (e: PointerEvent) => { ptr = { x: e.clientX, y: e.clientY, t: Date.now() }; if (!raf) raf = requestAnimationFrame(() => { raf = 0; subs.forEach(f => f()); }); };
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerdown', onMove, { passive: true });
}

export default function Robot({ mood = 'idle', size = 56, float = true, shadow = false }: { mood?: Mood; size?: number; float?: boolean; shadow?: boolean }) {
  const ref = useRef<SVGSVGElement>(null);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [blink, setBlink] = useState(false);
  const [act, setAct] = useState<'' | 'hop' | 'wave'>('');
  const moodRef = useRef(mood); moodRef.current = mood;

  // Der Maus nachschauen
  useEffect(() => {
    const f = () => {
      const el = ref.current; if (!el || moodRef.current === 'sleep') return;
      const r = el.getBoundingClientRect(); if (!r.width) return;
      const dx = ptr.x - (r.left + r.width / 2), dy = ptr.y - (r.top + r.height / 2), d = Math.hypot(dx, dy) || 1, k = Math.min(1, d / 260);
      setLook({ x: dx / d * k * 4.5, y: dy / d * k * 3.5 });
    };
    subs.add(f); return () => { subs.delete(f); };
  }, []);
  // Unregelmäßig blinzeln (manchmal doppelt) und sich umschauen, wenn niemand die Maus bewegt
  useEffect(() => {
    let t1: any, t2: any, alive = true;
    const doBlink = () => {
      if (!alive) return;
      if (moodRef.current !== 'sleep' && moodRef.current !== 'happy') {
        setBlink(true); setTimeout(() => alive && setBlink(false), 120);
        if (Math.random() < .25) setTimeout(() => { if (!alive) return; setBlink(true); setTimeout(() => alive && setBlink(false), 110); }, 260);
      }
      t1 = setTimeout(doBlink, 1800 + Math.random() * 4200);
    };
    const glance = () => {
      if (!alive) return;
      const m = moodRef.current;
      if (m === 'think') setLook({ x: 3.5 * (Math.random() < .5 ? 1 : -1), y: -3 });
      else if (m !== 'sleep' && Date.now() - ptr.t > 3500) setLook(Math.random() < .35 ? { x: 0, y: 0 } : { x: (Math.random() * 2 - 1) * 4.5, y: (Math.random() * 2 - 1) * 3 });
      t2 = setTimeout(glance, 1400 + Math.random() * 2600);
    };
    t1 = setTimeout(doBlink, 800 + Math.random() * 2000); t2 = setTimeout(glance, 1200);
    return () => { alive = false; clearTimeout(t1); clearTimeout(t2); };
  }, []);
  // Freut sich -> kleiner Hüpfer, neues Signal -> winkt
  const prev = useRef(mood);
  useEffect(() => { if (prev.current !== mood) { if (mood === 'happy') play('hop'); if (mood === 'alert') play('wave'); prev.current = mood; } }, [mood]);
  const play = (a: 'hop' | 'wave') => { setAct(a); setTimeout(() => setAct(''), a === 'hop' ? 650 : 1300); };

  const lx = mood === 'sleep' ? 0 : look.x, ly = mood === 'sleep' ? 2 : mood === 'sad' ? Math.max(look.y, 1.5) : look.y;
  const O = 'var(--juno)';
  const eye = (x: number) => {
    switch (mood) {
      case 'happy': return <path d={`M${x - 6} 50 q6 -8 12 0`} fill="none" stroke={O} strokeWidth="3.4" strokeLinecap="round" />;
      case 'sleep': return <path d={`M${x - 6} 49 q6 4 12 0`} fill="none" stroke={O} strokeWidth="3" strokeLinecap="round" />;
      case 'sad': return <g><rect x={x - 4.5} y={44} width="9" height="11" rx="4.5" fill={O} /><path d={`M${x - 7} ${x < 50 ? 43 : 40} L${x + 7} ${x < 50 ? 40 : 43}`} stroke="#111" strokeWidth="4" /></g>;
      case 'alert': return <rect x={x - 5} y={40} width="10" height="15" rx="5" fill={O} />;
      default: return <g><rect x={x - 4.5} y={42} width="9" height="12" rx="4.5" fill={O} /><circle cx={x + 1.6} cy={45} r="1.4" fill="#fff" opacity=".85" /></g>;
    }
  };
  const mouth = mood === 'happy' ? <path d="M43 60 q7 7 14 0" fill="none" stroke={O} strokeWidth="2.6" strokeLinecap="round" />
    : mood === 'sad' ? <path d="M44 63 q6 -5 12 0" fill="none" stroke={O} strokeWidth="2.4" strokeLinecap="round" />
    : mood === 'alert' ? <ellipse cx="50" cy="62" rx="3.2" ry="3.6" fill={O} />
    : mood === 'think' ? <path d="M46 62 h7" stroke={O} strokeWidth="2.4" strokeLinecap="round" />
    : mood === 'sleep' ? <ellipse cx="50" cy="62" rx="2.4" ry="1.6" fill={O} opacity=".8" />
    : <path d="M45 60.5 q5 3.5 10 0" fill="none" stroke={O} strokeWidth="2.4" strokeLinecap="round" />;

  return (
    <svg ref={ref} className={`robot m-${mood}${float ? ' fl' : ''}${act ? ' a-' + act : ''}`} width={size} height={size} viewBox="-6 -8 112 112" aria-label="Juno"
      onClick={() => play(Math.random() < .5 ? 'hop' : 'wave')} style={{ cursor: 'pointer', overflow: 'visible' }}>
      {shadow && <ellipse className="r-shadow" cx="50" cy="99" rx="24" ry="3.5" fill="#000" opacity=".08" />}
      <g className="r-body">
        <g className="r-tilt">
          <line x1="50" y1="7" x2="50" y2="19" stroke="#111" strokeWidth="3" strokeLinecap="round" />
          <circle className="r-ant" cx="50" cy="6" r="5.5" fill={mood === 'alert' ? 'var(--down)' : O} />
          <rect x="4" y="44" width="9" height="20" rx="4.5" fill="#fff" stroke="#111" strokeWidth="3" />
          <g className="r-arm"><rect x="87" y="44" width="9" height="20" rx="4.5" fill="#fff" stroke="#111" strokeWidth="3" /></g>
          <rect x="12" y="19" width="76" height="66" rx="24" fill="#fff" stroke="#111" strokeWidth="3" />
          <rect x="20" y="28" width="60" height="46" rx="16" fill="#111" />
          <g transform={`translate(${lx.toFixed(2)} ${ly.toFixed(2)})`} style={{ transition: 'transform .25s' }}>
            <g className="r-eyes" style={{ transform: blink ? 'scaleY(.08)' : 'none' }}>{eye(38)}{eye(62)}</g>
            {(mood === 'happy' || mood === 'idle') && <g opacity={mood === 'happy' ? .5 : .22}><circle cx="29" cy="60" r="3.6" fill={O} /><circle cx="71" cy="60" r="3.6" fill={O} /></g>}
            <g transform={`translate(${(lx * .4).toFixed(2)} 0)`}>{mouth}</g>
          </g>
          <path d="M38 85 v5 h24 v-5" fill="none" stroke="#111" strokeWidth="3" strokeLinejoin="round" />
        </g>
      </g>
      {mood === 'think' && <g className="r-dots" fill="#111"><circle cx="76" cy="10" r="2.6" /><circle cx="85" cy="3" r="3.2" /><circle cx="95" cy="-5" r="3.8" /></g>}
      {mood === 'sleep' && <g className="r-z" fill="#111" fontWeight="800" fontFamily="system-ui, sans-serif"><text x="74" y="16" fontSize="13">z</text><text x="84" y="4" fontSize="10">z</text><text x="92" y="-6" fontSize="8">z</text></g>}
      {mood === 'alert' && <g className="r-ping"><circle cx="50" cy="6" r="5.5" fill="none" stroke="var(--down)" strokeWidth="2" /></g>}
    </svg>
  );
}

/** Text erscheint Buchstabe für Buchstabe, wie gesprochen */
export function Typewriter({ text, speed = 18 }: { text: string; speed?: number }) {
  const [n, setN] = useState(0);
  useEffect(() => {
    setN(0); let i = 0;
    const t = setInterval(() => { i += 1 + (text.length > 140 ? 1 : 0); setN(i); if (i >= text.length) clearInterval(t); }, speed);
    return () => clearInterval(t);
  }, [text]);
  return <span>{text.slice(0, n)}{n < text.length && <span className="caret" />}</span>;
}
