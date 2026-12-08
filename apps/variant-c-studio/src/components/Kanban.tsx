import { useState, type ReactNode } from 'react';
import { DndContext, DragOverlay, PointerSensor, KeyboardSensor, useSensor, useSensors, useDraggable, useDroppable, closestCorners, type DragEndEvent, type KeyboardCoordinateGetter } from '@dnd-kit/core';

/** Keyboard: Space/Enter lifts a card, ← → jump to the neighbouring column, ↑ ↓ nudge, Space drops, Esc cancels. */
const columnKeyboard: KeyboardCoordinateGetter = (event, { context: { active, droppableRects, droppableContainers, collisionRect } }) => {
  const code = event.code; if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(code)) return undefined;
  event.preventDefault(); if (!active || !collisionRect) return undefined;
  if (code === 'ArrowUp') return { x: collisionRect.left, y: collisionRect.top - 48 };
  if (code === 'ArrowDown') return { x: collisionRect.left, y: collisionRect.top + 48 };
  const cx = collisionRect.left + collisionRect.width / 2;
  const cols = droppableContainers.getEnabled().map(c => droppableRects.get(c.id)).filter((r): r is NonNullable<typeof r> => !!r).map(r => ({ r, mid: r.left + r.width / 2 }));
  const pick = code === 'ArrowRight' ? cols.filter(c => c.mid > cx + 8).sort((a, b) => a.mid - b.mid)[0] : cols.filter(c => c.mid < cx - 8).sort((a, b) => b.mid - a.mid)[0];
  if (!pick) return undefined;
  return { x: pick.r.left + Math.max(0, (pick.r.width - collisionRect.width) / 2), y: Math.max(pick.r.top + 40, Math.min(collisionRect.top, pick.r.top + pick.r.height - collisionRect.height)) };
};

export function DraggableCard({ id, children, onClick, testid }: { id: string; children: ReactNode; onClick?: () => void; testid?: string }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id });
  return <div ref={setNodeRef} {...attributes} {...listeners} data-testid={testid ?? 'kcard'} data-id={id} className={'kcard' + (isDragging ? ' drag' : '')} onClick={onClick}>{children}</div>;
}
export function DropColumn({ id, children, title, count }: { id: string; children: ReactNode; title: ReactNode; count: number }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return <div ref={setNodeRef} data-testid={'col-' + id} data-col={id} className={'col-k' + (isOver ? ' over' : '')}><div className="flex jc-b ai-c mb8" style={{ padding: '2px 4px' }}><span className="h3">{title}</span><span className="tiny muted">{count}</span></div>{children}</div>;
}

/** Generic kanban: items grouped by column; dropping moves the item. */
export function Kanban<T extends { id: string }>({ columns, items, colOf, onMove, render, empty }: {
  columns: { id: string; title: ReactNode }[]; items: T[]; colOf: (t: T) => string; onMove: (item: T, col: string) => void; render: (t: T) => ReactNode; empty?: ReactNode;
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: columnKeyboard }));
  const [active, setActive] = useState<T | null>(null);
  const end = (e: DragEndEvent) => { setActive(null); const it = items.find(i => i.id === e.active.id); if (it && e.over && colOf(it) !== e.over.id) onMove(it, String(e.over.id)); };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={e => setActive(items.find(i => i.id === e.active.id) ?? null)} onDragEnd={end} onDragCancel={() => setActive(null)}>
      <div className="board">
        {columns.map(c => { const its = items.filter(i => colOf(i) === c.id); return <DropColumn key={c.id} id={c.id} title={c.title} count={its.length}>{its.map(i => <DraggableCard key={i.id} id={i.id}>{render(i)}</DraggableCard>)}{!its.length && <div className="small muted" style={{ padding: '14px 6px', textAlign: 'center' }}>{empty ?? 'Nothing here, and that\'s fine'}</div>}</DropColumn>; })}
      </div>
      <DragOverlay>{active ? <div className="kcard ovl">{render(active)}</div> : null}</DragOverlay>
    </DndContext>
  );
}
