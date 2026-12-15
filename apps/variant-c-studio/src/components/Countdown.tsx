import { useEffect, useState } from 'react';
import { workspace } from '../data/live';

const target = () => (workspace.weddingDateTime ? new Date(workspace.weddingDateTime).getTime() : null);
const pad = (n: number) => String(n).padStart(2, '0');

/** Live countdown to the Mass (real clock). After the date it reads "Married · N days ago". */
export function Countdown({ size = 'lg', center }: { size?: 'lg' | 'md' | 'sm'; center?: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const end = target();
  if (end === null) return <div data-testid="countdown" className="small ink2">Set the wedding date to start the countdown</div>;
  const ms = end - now;
  if (ms <= 0) { const d = Math.floor(-ms / 864e5); return <div data-testid="countdown" className="disp" style={{ fontSize: size === 'lg' ? 56 : size === 'md' ? 34 : 22 }}>Married · {d} {d === 1 ? 'day' : 'days'} ago</div>; }
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (
    <div data-testid="countdown" role="timer" aria-label={`${d} days, ${h} hours, ${m} minutes, ${sec} seconds to the wedding`} className={'cd ' + size} style={center ? { justifyContent: 'center' } : undefined}>
      <div><b data-testid="cd-days">{d}</b><span>days</span></div><div><b data-testid="cd-hours">{pad(h)}</b><span>hours</span></div>
      <div><b data-testid="cd-min">{pad(m)}</b><span>min</span></div><div><b data-testid="cd-sec">{pad(sec)}</b><span>sec</span></div>
    </div>
  );
}
export function WeddingLine({ church = true }: { church?: boolean }) {
  return <div className="small ink2">Sat 30 Jan 2027 · 11:00 AM{church ? <> · {workspace.church}, {workspace.place}</> : null}</div>;
}
