import { Suspense, lazy } from 'react';
import { useReducedMotion, hasWebGL } from '../hooks';
import { tables, TABLE_CAP } from '../data/extra';
import type { SeatProps } from '../three/Seating3D';

const Seating3D = lazy(() => import('../three/Seating3D'));

/** 2D top-down plan: also the fallback when WebGL is unavailable. */
export function SeatingPlan2D({ fill, selected, onSelect, highlight }: SeatProps) {
  return (
    <svg viewBox="-9 -7.5 18 14" style={{ width: '100%', height: '100%', display: 'block' }} role="group" aria-label="Seating plan, top-down" data-testid="seating-2d">
      <rect x="-3.5" y="-6.6" width="7" height="1.6" rx=".2" fill="var(--meera)" /><text x="0" y="-5.55" fontSize=".6" fill="#fff" textAnchor="middle">STAGE</text>
      {tables.map(t => {
        const n = fill[t.id] ?? 0; const on = selected === t.id || highlight === t.id;
        return (
          <g key={t.id} onClick={() => onSelect(t.id)} style={{ cursor: 'pointer' }} role="button" aria-label={`Table ${t.n}, ${n} of ${TABLE_CAP} seated`}>
            <circle cx={t.x} cy={t.z} r="1.35" fill={n === 0 ? 'var(--sunk)' : n >= TABLE_CAP ? 'var(--rose)' : 'var(--sage)'} stroke={on ? 'var(--gold)' : 'var(--line2)'} strokeWidth={on ? 0.18 : 0.06} />
            <text x={t.x} y={t.z - 0.1} fontSize=".62" textAnchor="middle" fontWeight="600" fill={n === 0 ? 'var(--ink2)' : '#fff'}>{t.n}</text>
            <text x={t.x} y={t.z + 0.6} fontSize=".48" textAnchor="middle" fill={n === 0 ? 'var(--ink3)' : '#fff'}>{n}/{TABLE_CAP}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function SeatingView(p: SeatProps & { mode: '3d' | '2d' }) {
  const reduced = useReducedMotion();
  const gl = hasWebGL();
  const use3d = p.mode === '3d' && gl;
  return (
    <div className="canvas3d" data-3d={use3d ? 'webgl' : 'static'} style={{ height: 420 }}>
      {use3d ? <Suspense fallback={<div className="empty">Loading the lawns…</div>}><Seating3D {...p} /></Suspense> : <SeatingPlan2D {...p} />}
      {p.mode === '3d' && !gl && <div className="tiny muted" style={{ position: 'absolute', left: 10, bottom: 8 }}>3D needs WebGL; showing the 2D plan.</div>}
      {use3d && <div className="tiny muted" style={{ position: 'absolute', left: 10, bottom: 8 }}>{reduced ? 'Drag to orbit' : 'Drag to orbit · scroll to zoom · click a table'}</div>}
    </div>
  );
}
