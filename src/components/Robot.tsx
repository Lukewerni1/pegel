// Juno als kleiner Roboter. Stimmungen: ruhig, denkt, freut sich, aufmerksam, schläft.
export type Mood = 'idle' | 'think' | 'happy' | 'alert' | 'sleep' | 'sad';
export default function Robot({ mood = 'idle', size = 56 }: { mood?: Mood; size?: number }) {
  const eye = (x: number) => {
    switch (mood) {
      case 'happy': return <path d={`M${x - 5} 35 q5 -6 10 0`} fill="none" stroke="var(--juno)" strokeWidth="2.6" strokeLinecap="round" />;
      case 'sleep': return <path d={`M${x - 5} 35 h10`} stroke="var(--juno)" strokeWidth="2.4" strokeLinecap="round" />;
      case 'sad': return <path d={`M${x - 5} 33 q5 5 10 0`} fill="none" stroke="var(--juno)" strokeWidth="2.4" strokeLinecap="round" />;
      case 'alert': return <rect x={x - 4} y={28} width="8" height="12" rx="4" fill="var(--juno)" />;
      case 'think': return <rect className="r-look" x={x - 3.5} y={29} width="7" height="9" rx="3.5" fill="var(--juno)" />;
      default: return <rect className="r-blink" x={x - 3.5} y={30} width="7" height="9" rx="3.5" fill="var(--juno)" />;
    }
  };
  return (
    <svg className={'robot m-' + mood} width={size} height={size} viewBox="0 0 64 64" aria-label="Juno">
      <line x1="32" y1="9" x2="32" y2="16" stroke="#1a1a1a" strokeWidth="2" />
      <circle className="r-ant" cx="32" cy="7" r="3.2" fill={mood === 'alert' ? 'var(--down)' : 'var(--juno)'} />
      <rect x="10" y="16" width="44" height="36" rx="12" fill="#fff" stroke="#1a1a1a" strokeWidth="2" />
      <rect x="16" y="23" width="32" height="21" rx="8" fill="#1a1a1a" />
      {eye(26)}{eye(38)}
      <rect x="5" y="29" width="5" height="10" rx="2.5" fill="#fff" stroke="#1a1a1a" strokeWidth="2" />
      <rect x="54" y="29" width="5" height="10" rx="2.5" fill="#fff" stroke="#1a1a1a" strokeWidth="2" />
      <path d="M24 52 v4 h16 v-4" fill="none" stroke="#1a1a1a" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}
