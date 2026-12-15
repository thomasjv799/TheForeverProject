import { useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { List, Columns3, CalendarRange, CalendarDays, Plus, MessageSquare, GripVertical, Search, Lock } from 'lucide-react';
import { DndContext, closestCenter, PointerSensor, KeyboardSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy, useSortable, arrayMove, sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { members, member, fmtShort, type Task, type MemberId } from '@mock';
import { functions, me, partner, short } from '../data/live';
import { daysUntil } from '../data/source';
import { useStore } from '../store';
import { Avatar, AvatarStack, Check_, Drawer, Empty, PageHeader, Pill, Seg, Vis } from '../components/ui';
import { Kanban } from '../components/Kanban';
import { done } from '../hooks';
import { isOverdue } from '../lib';

type View = 'list' | 'board' | 'event' | 'cal';
const prioColor = { high: 'var(--rose)', medium: 'var(--gold)', low: 'var(--sage)' };
const buckets: Task['bucket'][] = ['6+ months', '3-6 months', '1-3 months', 'Final month', 'Wedding week'];

function Mention({ text }: { text: string }) {
  return <>{text.split(/(@\w+)/g).map((p, i) => p.startsWith('@') ? <b key={i} style={{ color: 'var(--rose)' }}>{p}</b> : <span key={i}>{p}</span>)}</>;
}

function TaskRow({ t, open }: { t: Task; open: () => void }) {
  const updateTask = useStore(s => s.updateTask);
  const f = functions.find(x => x.id === t.functionId);
  return (
    <div className="row-line small" style={{ cursor: 'pointer' }} onClick={open} data-testid="task-row">
      <Check_ on={t.status === 'done'} label={'Toggle ' + t.title} onChange={v => { updateTask(t.id, { status: v ? 'done' : 'todo' }, v ? `${short(me)} marked this done` : `${short(me)} reopened this`); if (v) done('Task done', () => updateTask(t.id, { status: 'todo' })); }} />
      <i style={{ width: 7, height: 7, borderRadius: '50%', background: prioColor[t.priority], flex: 'none' }} title={t.priority + ' priority'} />
      <span className="grow ell" style={{ textDecoration: t.status === 'done' ? 'line-through' : undefined, color: t.status === 'done' ? 'var(--ink3)' : undefined }}>{t.title}</span>
      {f && <span className="pill hide-m" style={{ background: 'transparent', border: `1px solid ${f.color}`, color: f.color }}>{f.name}</span>}
      {t.comments.length > 0 && <span className="muted flex ai-c g4 tiny"><MessageSquare size={12} />{t.comments.length}</span>}
      <AvatarStack ids={t.owners} size={20} />
      <span className="nowrap tiny" style={{ width: 70, textAlign: 'right', color: isOverdue(t) ? 'var(--rose)' : 'var(--ink3)', fontWeight: isOverdue(t) ? 600 : 400 }}>{isOverdue(t) ? 'Overdue' : fmtShort(t.due)}</span>
    </div>
  );
}

function SortableSub({ id, title, done: d, onToggle }: { id: string; title: string; done: boolean; onToggle: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id });
  return <div ref={setNodeRef} className="sortable-i" style={{ transform: CSS.Transform.toString(transform), transition }} data-testid="subtask"><span className="grip" {...attributes} {...listeners} aria-label={'Reorder ' + title}><GripVertical size={14} /></span><Check_ on={d} onChange={onToggle} label={title} /><span className="small" style={{ textDecoration: d ? 'line-through' : undefined }}>{title}</span></div>;
}

function Detail({ id, close }: { id: string; close: () => void }) {
  const t = useStore(s => s.tasks.find(x => x.id === id)); const updateTask = useStore(s => s.updateTask);
  const [c, setC] = useState(''); const [sub, setSub] = useState('');
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  if (!t) return null;
  const subs = t.subtasks.map((s, i) => ({ ...s, id: 's' + i + s.title }));
  const reorder = (e: DragEndEvent) => { if (!e.over || e.active.id === e.over.id) return; const a = subs.findIndex(s => s.id === e.active.id), b = subs.findIndex(s => s.id === e.over!.id); updateTask(t.id, { subtasks: arrayMove(t.subtasks, a, b) }, `${short(me)} reordered the checklist`); };
  return (
    <div className="flex col g16" data-testid="task-detail">
      <div><div className="eyebrow">{t.module} · {t.bucket}</div><div className="h2 mt4">{t.title}</div><div className="mt8 flex g8 ai-c wrap"><Vis v={t.visibility} /><Pill kind={t.status === 'done' ? 'sage' : t.status === 'doing' ? 'gold' : ''}>{t.status}</Pill><Pill>{t.priority}</Pill></div></div>
      <div className="grid g2" style={{ gap: 10 }}>
        <div className="field"><label>Due date</label><input className="input" type="date" value={t.due} onChange={e => { const n = e.target.value; if (n) updateTask(t.id, { due: n }, `${short(me)} moved due date from ${fmtShort(t.due)} to ${fmtShort(n)}`); }} /></div>
        <div className="field"><label>Status</label><select className="select" value={t.status} onChange={e => updateTask(t.id, { status: e.target.value as Task['status'] }, `${short(me)} moved this to ${e.target.value}`)}><option value="todo">To do</option><option value="doing">Doing</option><option value="done">Done</option></select></div>
      </div>
      <div className="flex ai-c g8 small"><span className="muted">Owners</span><AvatarStack ids={t.owners} />{t.owners.map(o => member(o)?.short).join(', ')}</div>
      {t.description && <p className="small ink2">{t.description}</p>}
      <div><div className="eyebrow mb8">Checklist · {t.subtasks.filter(s => s.done).length}/{t.subtasks.length}</div>
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={reorder}><SortableContext items={subs.map(s => s.id)} strategy={verticalListSortingStrategy}>{subs.map((s, i) => <SortableSub key={s.id} id={s.id} title={s.title} done={s.done} onToggle={() => updateTask(t.id, { subtasks: t.subtasks.map((x, j) => j === i ? { ...x, done: !x.done } : x) })} />)}</SortableContext></DndContext>
        <form className="flex g8 mt8" onSubmit={e => { e.preventDefault(); if (sub.trim()) { updateTask(t.id, { subtasks: [...t.subtasks, { title: sub.trim(), done: false }] }); setSub(''); } }}><input className="input" placeholder="Add a subtask" aria-label="Add a subtask" value={sub} onChange={e => setSub(e.target.value)} /><button className="btn">Add</button></form></div>
      <div><div className="eyebrow mb8">Comments</div>
        {t.comments.map((cm, i) => <div key={i} className="flex g8 mb8"><Avatar id={cm.by} size={24} /><div className="small"><b>{member(cm.by)?.short}</b> <span className="muted">{cm.ago}</span><div><Mention text={cm.text} /></div></div></div>)}
        <form className="flex g8" onSubmit={e => { e.preventDefault(); if (c.trim()) { updateTask(t.id, { comments: [...t.comments, { by: me, text: c.trim(), ago: 'just now' }] }, `${short(me)} commented`); setC(''); done('Comment posted'); } }}><input className="input" placeholder={`Comment, @${short(partner)} to mention`} aria-label="Comment" value={c} onChange={e => setC(e.target.value)} /><button className="btn">Post</button></form>
        <div className="flex g6 mt8">{members.filter(m => m.id !== me).map(m => <button key={m.id} className="chip" onClick={() => setC(x => x + '@' + m.short + ' ')}>@{m.short}</button>)}</div></div>
      <div><div className="eyebrow mb8">Activity</div>{t.activity.length ? t.activity.map((a, i) => <div key={i} className="small muted row-line">{a}</div>) : <div className="small muted">No changes yet.</div>}</div>
    </div>
  );
}

export function Tasks() {
  const [sp, setSp] = useSearchParams();
  const { tasks, updateTask } = useStore();
  const [view, setView] = useState<View>('list'); const [owner, setOwner] = useState<string>('all'); const [ev, setEv] = useState('all'); const [q, setQ] = useState(''); const [showDone, setShowDone] = useState(true);
  const openId = sp.get('open'); const setOpen = (id: string | null) => setSp(id ? { open: id } : {}, { replace: true });
  const filtered = useMemo(() => tasks.filter(t => (owner === 'all' || t.owners.includes(owner as MemberId)) && (ev === 'all' || t.functionId === ev || (ev === 'none' && !t.functionId)) && (showDone || t.status !== 'done') && t.title.toLowerCase().includes(q.toLowerCase())), [tasks, owner, ev, q, showDone]);
  const Row = (t: Task) => <TaskRow key={t.id} t={t} open={() => setOpen(t.id)} />;
  const group = (title: ReactNode, list: Task[], key: string) => <div key={key} className="mb16"><div className="flex ai-c g8 mb8"><span className="h3">{title}</span><span className="tiny muted">{list.length}</span></div>{list.map(Row)}</div>;
  const body = () => {
    if (!filtered.length) return <Empty title="Nothing here, and that’s fine" sub="No tasks match these filters." action={<button className="btn" onClick={() => { setOwner('all'); setEv('all'); setQ(''); }}>Clear filters</button>} />;
    if (view === 'list') return <div className="card">{buckets.map(b => { const l = filtered.filter(t => t.bucket === b); return l.length ? group(b, l, b) : null; })}</div>;
    if (view === 'board') return <Kanban columns={[{ id: 'todo', title: 'To do' }, { id: 'doing', title: 'Doing' }, { id: 'done', title: 'Done' }]} items={filtered} colOf={t => t.status} onMove={(t, col) => { updateTask(t.id, { status: col as Task['status'] }, `${short(me)} moved this to ${col}`); done(`Moved to ${col === 'todo' ? 'To do' : col === 'doing' ? 'Doing' : 'Done'}`, () => updateTask(t.id, { status: t.status })); }} render={t => <div onClick={() => setOpen(t.id)}><div className="small med">{t.title}</div><div className="flex jc-b ai-c mt8"><span className="tiny" style={{ color: isOverdue(t) ? 'var(--rose)' : 'var(--ink3)' }}>{fmtShort(t.due)}</span><AvatarStack ids={t.owners} size={18} /></div></div>} />;
    if (view === 'event') return <div className="card">{[...functions.filter(f => f.status === 'upcoming').map(f => ({ id: f.id, name: f.name })), { id: 'none', name: 'No event' }].map(f => { const l = filtered.filter(t => (t.functionId ?? 'none') === f.id); return l.length ? group(f.name, l, f.id) : null; })}</div>;
    const dates = [...new Set(filtered.map(t => t.due))].sort();
    return <div className="card">{dates.map(d => group(<>{fmtShort(d)} <span className="muted">· {daysUntil(d) < 0 ? 'overdue' : daysUntil(d) === 0 ? 'today' : `in ${daysUntil(d)}d`}</span></>, filtered.filter(t => t.due === d), d))}</div>;
  };
  return (
    <div className="page">
      <PageHeader title="Tasks" sub="Grouped by how close the wedding Mass is." actions={<><Seg value={view} onChange={setView} options={[{ v: 'list', label: <><List size={13} />List</> }, { v: 'board', label: <><Columns3 size={13} />Board</> }, { v: 'event', label: <><CalendarDays size={13} />By event</> }, { v: 'cal', label: <><CalendarRange size={13} />Calendar</> }]} /><button className="btn primary" onClick={() => useStore.getState().setUI({ quick: 'task' })}><Plus size={14} />New task</button></>} />
      <div className="flex g8 wrap ai-c mb16">
        <div style={{ position: 'relative', width: 220 }}><Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--ink3)' }} /><input data-search className="input" style={{ paddingLeft: 30 }} placeholder="Filter tasks ( / )" aria-label="Filter tasks" value={q} onChange={e => setQ(e.target.value)} /></div>
        <select className="select" style={{ width: 150 }} aria-label="Owner" value={owner} onChange={e => setOwner(e.target.value)}><option value="all">All owners</option>{members.map(m => <option key={m.id} value={m.id}>{m.short}</option>)}</select>
        <select className="select" style={{ width: 150 }} aria-label="Event" value={ev} onChange={e => setEv(e.target.value)}><option value="all">All events</option>{functions.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}<option value="none">No event</option></select>
        <button className={'chip' + (showDone ? '' : ' on')} onClick={() => setShowDone(s => !s)}>{showDone ? 'Hide done' : 'Showing open'}</button>
        <span className="small muted">{filtered.length} tasks</span>
      </div>
      {body()}
      <Drawer open={!!openId} onClose={() => setOpen(null)}>{openId && <Detail id={openId} close={() => setOpen(null)} />}</Drawer>
    </div>
  );
}
void Lock;
