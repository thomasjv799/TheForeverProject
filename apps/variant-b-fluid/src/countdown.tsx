import { AnimatePresence, motion } from 'motion/react';
import * as M from '@mock';
import { live } from './store';
import { useNow } from './ui';
import { reduced } from './physics';

/** The wedding's start, from the store (the API's in api mode). */
const target = () => { const at = live.workspace.weddingDateTime; return at ? Date.parse(at) : null; };

function Digit({ ch, size }: { ch: string; size: number }) {
  const rm = reduced();
  return (
    <span className="digit" style={{ fontSize: size }}>
      <AnimatePresence initial={false} mode="popLayout">
        <motion.span key={ch} initial={rm ? false : { y: '65%', opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={rm ? { opacity: 0, transition: { duration: 0 } } : { y: '-65%', opacity: 0 }} transition={rm ? { duration: 0 } : { type: 'spring', duration: 0.38, bounce: 0 }}>{ch}</motion.span>
      </AnimatePresence>
    </span>
  );
}
function Unit({ value, label, size, pad, testId }: { value: number; label: string; size: number; pad: number; testId?: string }) {
  const s = String(value).padStart(pad, '0');
  return (
    <div className="unit">
      <div className="digits" data-testid={testId} aria-label={`${value} ${label}`}>{s.split('').map((c, i) => <Digit key={s.length - i} ch={c} size={size} />)}</div>
      <div className="lab">{label}</div>
    </div>
  );
}

/** Live countdown to workspace.weddingDateTime against the real clock. After the date: "Married · N days ago". */
export function Countdown({ size = 56 }: { size?: number }) {
  const now = useNow(1000);
  const at = target();
  if (at === null) return <div data-testid="countdown-live" className="sub">Set the wedding date to start the countdown</div>;
  const diff = at - now;
  if (diff <= 0) {
    const d = Math.floor(-diff / 864e5);
    return <div data-testid="countdown-live"><div className="num" style={{ fontSize: size * 0.7, lineHeight: 1 }}>Married</div><div className="sub" style={{ marginTop: 6, fontSize: 16 }}>{d} {d === 1 ? 'day' : 'days'} ago</div></div>;
  }
  const t = Math.floor(diff / 1000); const days = Math.floor(t / 86400); const h = Math.floor((t % 86400) / 3600); const m = Math.floor((t % 3600) / 60); const s = t % 60;
  const colon = <span className="colon" style={{ fontSize: size * 0.7, lineHeight: 1.05 }}>:</span>;
  return (
    <div className="cd" data-testid="countdown-live" role="timer" aria-label={`${days} days ${h} hours ${m} minutes ${s} seconds to the wedding`}>
      <Unit value={days} label="days" size={size} pad={1} testId="cd-days" />{colon}
      <Unit value={h} label="hours" size={size} pad={2} />{colon}
      <Unit value={m} label="minutes" size={size} pad={2} />{colon}
      <Unit value={s} label="seconds" size={size} pad={2} testId="cd-seconds" />
    </div>
  );
}

/** Lily + church-arch line mark, used sparingly. */
export function ArchMark({ size = 28, color = 'var(--kasavu)' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M6 28V14a10 10 0 0 1 20 0v14" /><path d="M11 28V15a5 5 0 0 1 10 0v13" /><path d="M16 4v4M14 6h4" /><path d="M3 28h26" />
    </svg>
  );
}
export function LilyMark({ size = 22, color = 'var(--kasavu)' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M16 28V16" /><path d="M16 16c-5-1-8-5-8-10 4 0 7 3 8 7 1-4 4-7 8-7 0 5-3 9-8 10z" /><path d="M16 22c-3 0-5-1-7-3M16 22c3 0 5-1 7-3" />
    </svg>
  );
}
