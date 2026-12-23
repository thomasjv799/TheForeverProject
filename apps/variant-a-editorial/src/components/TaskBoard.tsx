/**
 * Tasks as a board (#64): To do, Doing and Done, each sorted by due date, so where a card lands is never a choice.
 * A card is dragged with the mouse, held then dragged by touch (a swipe still scrolls), or moved from the keyboard with
 * its handle; the Move button does the same without dragging. Anyone who can see a task may change its status (docs/access.md).
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useReducedMotion } from 'motion/react';
import { ArrowLeftRight, GripVertical, ListChecks, Plus } from 'lucide-react';
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, pointerWithin, rectIntersection, useDraggable, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import type { Announcements, CollisionDetection, DragEndEvent, KeyboardCoordinateGetter } from '@dnd-kit/core';
import { fmtShort } from '@mock';
import type { Task } from '@mock';
import { useStore } from '../store';
import { Avatars, useSaving } from './ui';
import { dueLabel, dueTone, useFunctions } from './shared';

type Status = Task['status'];
/** `keys`: from the keyboard, so the card is scrolled to as well as focused. */
type Move = (t: Task, to: Status, keys: boolean) => void;
export const statuses: { id: Status; label: string; empty: string }[] = [
  { id: 'todo', label: 'To do', empty: 'Nothing waiting' }, { id: 'doing', label: 'Doing', empty: 'Nothing under way' }, { id: 'done', label: 'Done', empty: 'Nothing finished yet' },
];
const labelOf = (s: unknown) => statuses.find(c => c.id === s)?.label ?? '';
/** Done shows this many until asked for the rest. */
const RECENT = 5;

// The title settles a tie, so a reload never reorders cards (a card moved in the page loses the focus).
const byDue = (a: Task, b: Task) => (a.due || '9999').localeCompare(b.due || '9999') || a.title.localeCompare(b.title);
const doneAt = (t: Task) => Date.parse(t.completedAt ?? t.due) || 0;
const inOrder = (list: Task[], status: Status) => list.filter(t => t.status === status).sort(status === 'done' ? (a, b) => doneAt(b) - doneAt(a) : byDue);

/** How far past the board's side a card may still be dropped: the page's margin, where a finger ends up at the edge of a phone. */
const MARGIN = 28;
// The pointer decides the column, and let go outside the board the card stays put. From the keyboard, it's the one the card overlaps most.
const collide: CollisionDetection = args => {
  const p = args.pointerCoordinates;
  if (!p) return rectIntersection(args);
  const hit = pointerWithin(args);
  return hit.length ? hit : args.droppableContainers.filter(c => {
    const r = args.droppableRects.get(c.id);
    return r && p.y >= r.top && p.y <= r.bottom && p.x >= r.left - MARGIN && p.x <= r.right + MARGIN;
  }).map(c => ({ id: c.id }));
};
/** Left and right go one column over; the order within a column isn't theirs to change. */
const byColumn: KeyboardCoordinateGetter = (e, { currentCoordinates, context: { active, over, droppableRects } }) => {
  const dir = e.code === 'ArrowRight' ? 1 : e.code === 'ArrowLeft' ? -1 : 0;
  if (['ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (!dir) return;
  e.preventDefault();
  const next = statuses[statuses.findIndex(c => c.id === (over?.id ?? active?.data.current?.status)) + dir];
  const rect = next && droppableRects.get(next.id);
  return rect ? { x: rect.left, y: currentCoordinates.y } : undefined;
};

/** What a card says, on the board and while it is carried. */
function CardText({ t }: { t: Task }) {
  const f = useFunctions().find(x => x.id === t.functionId);
  const done = t.status === 'done', ticked = t.subtasks.filter(s => s.done).length;
  return (
    <>
      <div className="tk-where">{f && <span className="dotc" style={{ background: f.color }} />}<span className="trunc">{f?.name ?? t.module}</span></div>
      <button type="button" className="tk-title">{t.title}</button>
      <div className="tk-meta">
        <span className={`tk-due ${dueTone(t.due, done)}`}>{done ? (t.completedAt ? `Done ${fmtShort(t.completedAt.slice(0, 10))}` : 'Done') : dueLabel(t.due)}</span>
        {t.priority === 'high' && !done && <span className="tk-high">High priority</span>}
        {t.subtasks.length > 0 && <span className="tk-subs" title="Subtasks done"><ListChecks size={14} aria-hidden /> <span aria-label={`${ticked} of ${t.subtasks.length} subtasks done`} role="img">{ticked}/{t.subtasks.length}</span></span>}
        <Avatars ids={t.owners} />
      </div>
    </>
  );
}

function Card({ t, onOpen, onMove }: { t: Task; onOpen: (id: string) => void; onMove: Move }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id: t.id, data: { status: t.status, title: t.title } });
  const [moving, setMoving] = useState(false);
  const { onKeyDown, ...pointer } = listeners ?? {};
  const move = useRef<HTMLButtonElement>(null);
  return (
    <li ref={setNodeRef} className={`tk-card ${isDragging ? 'dragging' : ''}`} data-testid={`task-card-${t.id}`} data-task-card={t.id} data-status={t.status} onClick={() => onOpen(t.id)} {...pointer}>
      <CardText t={t} />
      <div className="tk-tools" onClick={e => e.stopPropagation()}>
        <button type="button" ref={setActivatorNodeRef} className="tk-tool tk-grip" aria-label={`Drag ${t.title}`} {...attributes} onKeyDown={onKeyDown as React.KeyboardEventHandler}><GripVertical size={16} /></button>
        <button type="button" ref={move} className="tk-tool" data-move aria-label={`Move ${t.title}`} aria-expanded={moving} onClick={() => setMoving(m => !m)}><ArrowLeftRight size={16} /></button>
      </div>
      {moving && (
        <div className="tk-moves" role="group" aria-label={`Move ${t.title} to`} onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') { setMoving(false); move.current?.focus(); } }}>
          <span className="tiny mute">Move to</span>
          {statuses.filter(c => c.id !== t.status).map(c => <button key={c.id} type="button" className="btn sm" onClick={e => onMove(t, c.id, e.detail === 0)}>{c.label}</button>)}
        </div>
      )}
    </li>
  );
}

/** "Add task" at the foot of a column: the title, Enter, and it's ready for the next one. */
function AddHere({ to, label, defaults }: { to: Status; label: string; defaults: Partial<Task> }) {
  const { addTask, sayDone } = useStore();
  const [title, setTitle] = useState<string | null>(null);
  const [busy, run] = useSaving();
  /** What's in the box now, for a save that lands while the next title is typed; and titles entered during it. */
  const typed = useRef<string | null>(null), waiting = useRef<string[]>([]);
  const type = (v: string | null) => { typed.current = v; setTitle(v); };
  const save = (text: string) => {
    if (waiting.current.at(-1) !== text) waiting.current.push(text);
    void run(async () => {
      while (waiting.current.length) {
        const next = waiting.current[0];
        const ok = await addTask({ due: '', ...defaults, title: next, status: to });
        waiting.current = waiting.current.slice(1);
        if (!ok) continue;
        if (typed.current?.trim() === next) type('');
        sayDone(`Added to ${label}`, `add:${next}`);
      }
    });
  };
  const button = useRef<HTMLButtonElement>(null), back = useRef(false);
  useEffect(() => { if (title === null && back.current) { back.current = false; button.current?.focus(); } }, [title]);
  if (title === null) return <button type="button" ref={button} className="tk-add" aria-label={`Add task to ${label}`} onClick={() => type('')}><Plus size={16} /> Add task</button>;
  return (
    <form className="tk-addform" onSubmit={e => { e.preventDefault(); const text = title.trim(); if (text) save(text); }}>
      <input className="input" autoFocus aria-label={`Task to add to ${label}`} placeholder="Task title" value={title} onChange={e => type(e.target.value)}
        onKeyDown={e => { if (e.key === 'Escape') { back.current = true; type(null); } }} onBlur={() => { if (!title.trim() && !busy) type(null); }} />
      <button type="submit" className="btn sm" aria-label={`Add to ${label}`}>Add</button>
    </form>
  );
}

function Column({ id, label, empty, list, lands, filtered, onOpen, onMove, add }: {
  id: Status; label: string; empty: string; list: Task[]; /** The carried card, while it would land here. */ lands?: Task; filtered: boolean;
  onOpen: (id: string) => void; onMove: Move; add?: Partial<Task>;
}) {
  const { setNodeRef } = useDroppable({ id });
  const [all, setAll] = useState(false);
  const short = id === 'done' && list.length > RECENT;
  const shown = short && !all ? list.slice(0, RECENT) : list;
  // Just done goes first; elsewhere the due date decides.
  const at = !lands ? -1 : id === 'done' ? 0 : shown.filter(t => byDue(t, lands) <= 0).length;
  const gap = <li key="gap" className="tk-gap" aria-hidden />;
  return (
    <section ref={setNodeRef} className={`tk-col ${lands ? 'over' : ''}`} data-testid={`task-col-${id}`} aria-label={label}>
      <div className="tk-head"><h2>{label}</h2><span className="small mute num" data-testid={`task-count-${id}`}>{list.length}</span></div>
      <ul className="tk-list">
        {shown.map((t, i) => [i === at && gap, <Card key={t.id} t={t} onOpen={onOpen} onMove={onMove} />])}
        {at === shown.length && gap}
      </ul>
      {list.length === 0 && !lands && <p className="small mute tk-none">{filtered ? 'No tasks match' : empty}</p>}
      {short && <button type="button" className="tk-add" aria-expanded={all} onClick={() => setAll(a => !a)}>{all ? 'Show recent only' : `Show all ${list.length}`}</button>}
      {add && <AddHere to={id} label={label} defaults={add} />}
    </section>
  );
}

/** `add`: what a task added here starts with, so it matches the filters; left out when the viewer may not add. */
export function TaskBoard({ list, filtered, onOpen, add }: { list: Task[]; filtered: boolean; onOpen: (id: string) => void; add?: Partial<Task> }) {
  const { patchTask, sayDone } = useStore();
  const reduce = useReducedMotion();
  const [active, setActive] = useState<string | null>(null);
  const [over, setOver] = useState<Status | null>(null);
  const [at, setAt] = useState<Status>('todo');
  const board = useRef<HTMLDivElement>(null);
  const refocus = useRef<(() => void) | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: byColumn, scrollBehavior: 'auto' }),
  );
  const carried = list.find(t => t.id === active);
  // The card is a new element in its new column: whoever moved it from the keyboard stays with it.
  useEffect(() => { refocus.current?.(); refocus.current = null; });
  const focusOn = (id: string, control: '[data-move]' | '.tk-grip', scroll: boolean) => {
    const card = board.current?.querySelector<HTMLElement>(`[data-task-card="${CSS.escape(id)}"]`);
    card?.querySelector<HTMLElement>(control)?.focus({ preventScroll: true });
    if (scroll) card?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  /** `control`: the one that moved it, which keeps the focus; a mouse or finger has none to keep. */
  const move = (t: Task, to: Status, control?: '[data-move]' | '.tk-grip', keys = false) => {
    if (t.status === to) return;
    void patchTask(t.id, { status: to }).then(ok => {
      if (ok) sayDone(`Moved to ${labelOf(to)}`, t.id);
      // It went back to its old column, and the focus went with the card that was in the new one.
      else if (control) requestAnimationFrame(() => { if (document.activeElement === document.body) focusOn(t.id, control, keys); });
    });
  };
  const drop = (e: DragEndEvent) => {
    setActive(null); setOver(null);
    const t = list.find(x => x.id === e.active.id);
    const keys = e.activatorEvent instanceof KeyboardEvent;
    if (t && e.over) move(t, e.over.id as Status, keys ? '.tk-grip' : undefined, keys);
  };
  type Picked = { data: { current?: Record<string, unknown> } };
  const title = (a: Picked) => String(a.data.current?.title ?? 'The task');
  const pickedUp = (a: Picked) => `Picked up ${title(a)}, in ${labelOf(a.data.current?.status)}.`;
  const announcements: Announcements = {
    onDragStart: ({ active: a }) => pickedUp(a),
    // Said again over its own column, or that would cut off "Picked up" the moment it was.
    onDragOver: ({ active: a, over: o }) => o ? o.id === a.data.current?.status ? pickedUp(a) : `${title(a)} is over ${labelOf(o.id)}.` : `${title(a)} is outside the board.`,
    onDragEnd: ({ active: a, over: o }) => o && o.id !== a.data.current?.status ? `${title(a)} dropped in ${labelOf(o.id)}.` : `${title(a)} stays in ${labelOf(a.data.current?.status)}.`,
    onDragCancel: ({ active: a }) => `Cancelled. ${title(a)} stays in ${labelOf(a.data.current?.status)}.`,
  };
  const cols = () => Array.from(board.current?.children ?? []) as HTMLElement[];
  const left = (el: HTMLElement) => el.offsetLeft - (cols()[0]?.offsetLeft ?? 0);
  const onScroll = () => {
    const b = board.current; if (!b) return;
    const end = b.scrollLeft + b.clientWidth >= b.scrollWidth - 2;
    const i = end ? 2 : cols().reduce((best, el, k) => Math.abs(left(el) - b.scrollLeft) < Math.abs(left(cols()[best]) - b.scrollLeft) ? k : best, 0);
    setAt(statuses[i].id);
  };
  const jump = (i: number) => board.current?.scrollTo({ left: left(cols()[i]), behavior: reduce ? 'auto' : 'smooth' });
  return (
    <div className="tk-wrap">
      {/* Phones show one column at a time: which one this is, how many are in the others, and a way there. */}
      <div className="tk-jump" role="group" aria-label="Go to column">
        {statuses.map((c, i) => <button key={c.id} type="button" className={at === c.id ? 'on' : ''} aria-current={at === c.id} onClick={() => jump(i)}>{c.label} <span className="num">{list.filter(t => t.status === c.id).length}</span></button>)}
      </div>
      <DndContext sensors={sensors} collisionDetection={collide}
        accessibility={{ announcements, screenReaderInstructions: { draggable: 'Press space to pick up the task, the left and right arrows to choose a column, space to drop it, or escape to cancel.' } }}
        onDragStart={e => setActive(String(e.active.id))} onDragOver={e => setOver((e.over?.id as Status | undefined) ?? null)} onDragEnd={drop} onDragCancel={() => { setActive(null); setOver(null); }}>
        <div className={`tk-board ${active ? 'carrying' : ''}`} ref={board} data-testid="board" onScroll={onScroll}>
          {statuses.map(c => <Column key={c.id} {...c} list={inOrder(list, c.id)} lands={carried && over === c.id && carried.status !== c.id ? carried : undefined} filtered={filtered}
            onOpen={onOpen} onMove={(t, to, keys) => { refocus.current = () => focusOn(t.id, '[data-move]', keys); move(t, to, '[data-move]', keys); }} add={add} />)}
        </div>
        {createPortal(
          <DragOverlay dropAnimation={reduce ? null : { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' }}>{carried ? <div className="tk-card tk-carried" aria-hidden><CardText t={carried} /></div> : null}</DragOverlay>,
          document.body,
        )}
      </DndContext>
    </div>
  );
}
