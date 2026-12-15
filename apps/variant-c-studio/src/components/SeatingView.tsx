import { hall } from '../data/extra';
import { tables } from '../data/live';
export type SeatProps = { fill: Record<string, number>; selected: string | null; onSelect: (id: string) => void; highlight?: string | null };

/** 2D top-down plan: also the fallback when WebGL is unavailable. */
export function SeatingPlan2D({ fill, selected, onSelect, highlight }: SeatProps) {
  return (
    <svg viewBox="-9 -8 18 15" style={{ width: '100%', height: '100%', display: 'block' }} role="group" aria-label="Seating plan, top-down" data-testid="seating-2d">
      <rect x={hall.stage.x - hall.stage.w / 2} y={hall.stage.z - 0.7} width={hall.stage.w} height="1.5" rx=".2" fill="var(--accent-t)" stroke="var(--line2)" strokeWidth=".05" /><text x="0" y={hall.stage.z + 0.2} fontSize=".5" fill="var(--ink2)" textAnchor="middle" letterSpacing=".08em">STAGE</text>
      <rect x={hall.head.x - hall.head.w / 2} y={hall.head.z - 0.5} width={hall.head.w} height="1" rx=".15" fill="var(--gold)" /><text x={hall.head.x} y={hall.head.z + 0.18} fontSize=".48" fill="#fff" textAnchor="middle">Head table</text>
      <circle cx={hall.cake.x} cy={hall.cake.z} r=".75" fill="var(--surface)" stroke="var(--gold)" strokeWidth=".1" /><text x={hall.cake.x} y={hall.cake.z + 0.17} fontSize=".42" fill="var(--ink2)" textAnchor="middle">Cake</text>
      {tables.map(t => {
        const n = fill[t.id] ?? 0; const on = selected === t.id || highlight === t.id;
        return (
          <g key={t.id} onClick={() => onSelect(t.id)} style={{ cursor: 'pointer' }} role="button" aria-label={`Table ${t.n}, ${n} of ${t.cap} seated`}>
            <circle cx={t.x} cy={t.z} r="1.35" fill={n === 0 ? 'var(--surface)' : n >= t.cap ? 'var(--gold)' : 'var(--sage)'} stroke={on ? 'var(--gold)' : 'var(--line2)'} strokeWidth={on ? 0.18 : 0.06} />
            <text x={t.x} y={t.z - 0.1} fontSize=".62" textAnchor="middle" fontWeight="600" fill={n === 0 ? 'var(--ink2)' : '#fff'}>{t.n}</text>
            <text x={t.x} y={t.z + 0.6} fontSize=".48" textAnchor="middle" fill={n === 0 ? 'var(--ink3)' : '#fff'}>{n}/{t.cap}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function SeatingView(p: SeatProps) {
  return (
    <div className="canvas3d" data-seating="2d" style={{ height: 420 }}>
      <SeatingPlan2D {...p} />
    </div>
  );
}
