import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, ChevronLeft, ChevronRight } from 'lucide-react';
import { todayISO } from '@mock';
import { starterDue } from '../dates';
import type { Task, MemberId } from '@mock';
import { starterChecklist } from '../data/extra';
import { useStore } from '../store';
import { Page, PageHead, Seg, Chip, Drawer, Avatars, Avatar, CheckBox, Vis, Field, Empty, ScrollHeading } from '../components/ui';
import { Confirm } from '../components/forms';
import { Trash2 } from 'lucide-react';
import { TaskRow, MonthCalendar, dueLabel, useFunctions, offerable } from '../components/shared';
import { useCouple, shortName, useMayPlan } from '../people';
import { parseISO } from '../lib';

type View = 'list' | 'board' | 'event' | 'calendar';
const buckets: Task['bucket'][] = ['6+ months', '3-6 months', '1-3 months', 'Final month', 'Wedding week'];
const cols: { id: Task['status']; label: string }[] = [{ id: 'todo', label: 'To do' }, { id: 'doing', label: 'Doing' }, { id: 'done', label: 'Done' }];

/** Saves as it's typed, but never an empty title: cleared, the task keeps the title it had when the field was entered,
 * and the field shows it again if it's left empty (#53). */
function TaskTitle({ t }: { t: Task }) {
  const patchTask = useStore(s => s.patchTask);
  const [blank, setBlank] = useState<string | null>(null);
  const was = useRef(t.title);
  const change = (title: string) => {
    if (title.trim()) { setBlank(null); patchTask(t.id, { title }); return; }
    setBlank(title);
    if (t.title !== was.current) patchTask(t.id, { title: was.current }); // undoes the letters deleted one by one
  };
  return (
    <Field label="Title" error={blank !== null && 'A task needs a title. Leave this empty to keep the old one.'}>
      <input className="input" aria-label="Task title" value={blank ?? t.title} onFocus={() => { if (blank === null) was.current = t.title; }} onBlur={() => setBlank(null)} onChange={e => change(e.target.value)} />
    </Field>
  );
}

function TaskDetail({ id, onClose }: { id: string | null; onClose: () => void }) {
  const members = useStore(s => s.members);
  const couple = useCouple();
  const t = useStore(s => s.tasks.find(x => x.id === id));
  const functions = useFunctions();
  const { patchTask, toggleTask, deleteTask, addSubtask, toggleSubtask, addComment, say } = useStore();
  const mayPlan = useMayPlan();
  const [comment, setComment] = useState(''); const [sub, setSub] = useState(''); const [del, setDel] = useState(false);
  if (!t) return <Drawer open={false} onClose={onClose} title="">{null}</Drawer>;
  const f = functions.find(x => x.id === t.functionId);
  return (
    <Drawer open onClose={onClose} title={t.title} wide label="Task detail">
      {mayPlan && <TaskTitle key={t.id} t={t} />}
      <div className="hstack"><Chip tone={t.status === 'done' ? 'sage' : t.status === 'doing' ? 'gold' : ''}>{t.status === 'todo' ? 'To do' : t.status === 'doing' ? 'Doing' : 'Done'}</Chip>{f && <Chip tone="plum">{f.name}</Chip>}<Chip>{t.module}</Chip><Vis v={t.visibility} /></div>
      <p className="mute">{t.description ?? 'No description yet.'}</p>
      <div className="grid2" style={{ gap: 16 }}>
        <Field label="Status"><select className="select" value={t.status} onChange={e => patchTask(t.id, { status: e.target.value as Task['status'] })}>{cols.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>
        {!mayPlan ? <Field label="Due"><span>{dueLabel(t.due)}</span></Field> : <Field label="Due"><input type="date" className="input" aria-label="Due date" value={t.due} onChange={e => patchTask(t.id, { due: e.target.value })} /></Field>}
      </div>
      <div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Owners</span><div className="hstack">{offerable(members).filter(m => mayPlan || t.owners.includes(m.id)).map(m => <Chip key={m.id} on={t.owners.includes(m.id)} onClick={!mayPlan ? undefined : () => patchTask(t.id, { owners: t.owners.includes(m.id) ? t.owners.filter(o => o !== m.id) : [...t.owners, m.id] })}>{m.short}</Chip>)}</div></div>
      <div>
        <div className="eyebrow">Subtasks · {t.subtasks.filter(s => s.done).length}/{t.subtasks.length}</div>
        <div className="rows">{t.subtasks.map((s, i) => <div className="row" key={i} style={{ minHeight: 40 }}><CheckBox on={s.done} label={`Subtask ${s.title}`} onChange={() => toggleSubtask(t.id, i)} /><span style={{ textDecoration: s.done ? 'line-through' : 'none' }} className="grow">{s.title}</span></div>)}</div>
        {mayPlan && <form className="hstack" style={{ marginTop: 8, flexWrap: 'nowrap' }} onSubmit={e => { e.preventDefault(); if (sub.trim()) { addSubtask(t.id, sub.trim()); setSub(''); } }}><input className="input" placeholder="Add a subtask" aria-label="Add a subtask" value={sub} onChange={e => setSub(e.target.value)} /><button className="btn sm" type="submit">Add</button></form>}
      </div>
      <div>
        <div className="eyebrow">Comments</div>
        <div className="rows">{t.comments.map((c, i) => <div className="row" key={i} style={{ alignItems: 'flex-start' }}><Avatar id={c.by} size="sm" /><div className="grow"><div className="small"><b>{shortName(c.by) ?? 'Someone'}</b> <span className="mute">{c.ago}</span></div><div>{c.text.split(/(@\w+)/g).map((p, k) => p.startsWith('@') ? <span key={k} style={{ color: 'var(--rose)', fontWeight: 500 }}>{p}</span> : p)}</div></div></div>)}{t.comments.length === 0 && <div className="small mute" style={{ padding: '10px 0' }}>No comments yet.</div>}</div>
        <form className="hstack" style={{ marginTop: 8, flexWrap: 'nowrap' }} onSubmit={e => { e.preventDefault(); if (comment.trim()) { addComment(t.id, comment.trim()); setComment(''); say('Comment added'); } }}><input className="input" placeholder={couple.partner ? `Write a comment, @mention ${couple.partner.short}` : 'Write a comment'} aria-label="Write a comment" value={comment} onChange={e => setComment(e.target.value)} /><button className="btn sm" type="submit">Post</button></form>
      </div>
      <div>
        <div className="eyebrow">Activity</div>
        <ul className="small mute" style={{ margin: '6px 0 0', paddingLeft: 18 }}>{[...t.activity, 'Task created'].map((a, i) => <li key={i}>{a}</li>)}</ul>
      </div>
      <div className="hstack"><button className="btn" onClick={() => { toggleTask(t.id); }}>{t.status === 'done' ? 'Reopen task' : 'Mark done'}</button>{mayPlan && <button className="btn danger" onClick={() => setDel(true)}><Trash2 size={15} /> Delete task</button>}</div>
      <Confirm open={del} title="Delete this task?" text={t.title} onYes={() => { deleteTask(t.id); say('Task deleted'); onClose(); }} onClose={() => setDel(false)} />
    </Drawer>
  );
}

export default function TasksPage() {
  const { tasks, patchTask, addTask, say, members, workspace } = useStore();
  const functions = useFunctions();
  const mayPlan = useMayPlan();
  const [view, setView] = useState<View>('list');
  const [owner, setOwner] = useState<MemberId | 'all'>('all');
  const [fn, setFn] = useState('all'); const [mod, setMod] = useState('all');
  const [params, setParams] = useSearchParams();  // /tasks?task=<id> opens that task (a decision's link)
  const [open, setOpen] = useState<string | null>(params.get('task'));
  const close = () => {
    setOpen(null);
    if (params.has('task')) setParams(p => { p.delete('task'); return p; }, { replace: true });  // so a reload doesn't open it again
  };
  const [newTitle, setNewTitle] = useState('');
  const [day, setDay] = useState<string>(todayISO);
  const [adding, setAdding] = useState(false);
  /** Adds a starter bucket one task at a time, and says how many were really saved (addTask has said why for the rest). */
  const addStarters = async (b: (typeof starterChecklist)[number]) => {
    setAdding(true);
    const due = starterDue(b.bucket, workspace.weddingDate);
    let saved = 0;
    for (const title of b.items) if (await addTask({ title, bucket: b.bucket as Task['bucket'], due })) saved++;
    setAdding(false);
    if (saved) say(saved === b.items.length ? `${saved} tasks added` : `${saved} of ${b.items.length} tasks added. The rest weren't saved.`);
  };
  const modules = useMemo(() => Array.from(new Set(tasks.map(t => t.module))), [tasks]);
  const list = tasks.filter(t => (owner === 'all' || t.owners.includes(owner)) && (fn === 'all' || t.functionId === fn || (fn === 'none' && !t.functionId)) && (mod === 'all' || t.module === mod));
  const move = (t: Task, dir: number) => { const i = cols.findIndex(c => c.id === t.status); const n = cols[Math.min(2, Math.max(0, i + dir))]; patchTask(t.id, { status: n.id }); };
  return (
    <Page>
      <PageHead title="Tasks" sub={`Everything on the way to ${workspace.weddingDate ? parseISO(workspace.weddingDate).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : 'the wedding'}, grouped the way you will feel it: months out, final month, wedding week.`}>
        <Seg value={view} onChange={setView} label="View" options={[{ id: 'list', label: 'List' }, { id: 'board', label: 'Board' }, { id: 'event', label: 'By event' }, { id: 'calendar', label: 'Calendar' }]} />
      </PageHead>
      <div className="hstack" style={{ gap: 8 }} aria-label="Filters">
        {(['all', ...members.map(m => m.id)] as const).map(o => <Chip key={o} on={owner === o} onClick={() => setOwner(o)}>{o === 'all' ? 'Everyone' : members.find(m => m.id === o)?.short}</Chip>)}
        <select className="select" style={{ width: 'auto' }} aria-label="Filter by event" value={fn} onChange={e => setFn(e.target.value)}><option value="all">All events</option>{functions.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}<option value="none">No event</option></select>
        <select className="select" style={{ width: 'auto' }} aria-label="Filter by module" value={mod} onChange={e => setMod(e.target.value)}><option value="all">All modules</option>{modules.map(m => <option key={m}>{m}</option>)}</select>
        <span className="spacer" />
        {mayPlan && <form className="hstack" style={{ flexWrap: 'nowrap' }} onSubmit={e => { e.preventDefault(); if (newTitle.trim()) void addTask({ title: newTitle.trim() }).then(ok => { if (ok) { setNewTitle(''); say('Task added'); } }); }}><input className="input" style={{ width: 220 }} aria-label="New task title" placeholder="New task" value={newTitle} onChange={e => setNewTitle(e.target.value)} /><button className="btn primary" type="submit"><Plus size={14} /> Add</button></form>}
      </div>

      {view === 'list' && (
        <div className="stack l">
          {buckets.map(b => { const bl = list.filter(t => t.bucket === b); return bl.length === 0 ? null : (
            <section key={b}><div className="section-title"><h2 style={{ fontSize: 20 }}>{b}</h2><span className="small mute">{bl.filter(t => t.status === 'done').length}/{bl.length} done</span></div><div className="rows">{bl.map(t => <TaskRow key={t.id} t={t} onOpen={x => setOpen(x.id)} />)}</div></section>
          ); })}
          {list.length === 0 && <Empty title="No tasks match" text={mayPlan ? 'Try a different filter, or add a new task above.' : tasks.length ? 'Try a different filter.' : 'Tasks the couple give you show here.'} />}
        </div>
      )}

      {view === 'board' && (
        <div className="kanban" data-testid="board">
          {cols.map(c => (
            <div key={c.id} className="kcol"><div className="hstack" style={{ justifyContent: 'space-between' }}><b>{c.label}</b><span className="tiny mute">{list.filter(t => t.status === c.id).length}</span></div>
              {list.filter(t => t.status === c.id).map(t => (
                <div key={t.id} className="kcard" onClick={() => setOpen(t.id)}>
                  <div className="kt" style={{ fontWeight: 500 }}>{t.title}</div>
                  <div className="hstack" style={{ justifyContent: 'space-between', marginTop: 6 }}><span className="tiny mute">{functions.find(x => x.id === t.functionId)?.name ?? t.module} · {dueLabel(t.due)}</span><Avatars ids={t.owners} /></div>
                  <div className="hstack" style={{ marginTop: 6 }}><button className="btn sm ghost" aria-label="Move left" disabled={c.id === 'todo'} onClick={e => { e.stopPropagation(); move(t, -1); }}><ChevronLeft size={15} /></button><button className="btn sm ghost" aria-label="Move right" disabled={c.id === 'done'} onClick={e => { e.stopPropagation(); move(t, 1); }}><ChevronRight size={13} /></button></div>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {view === 'event' && (
        <div className="stack l">
          {[...functions, { id: 'none', name: 'Not linked to an event', color: 'var(--faint)' } as never].map((f: { id: string; name: string; color: string }) => { const fl = list.filter(t => (f.id === 'none' ? !functions.some(x => x.id === t.functionId) : t.functionId === f.id)); return fl.length === 0 ? null : (
            <section key={f.id}><div className="section-title"><h2 style={{ fontSize: 20 }}><span className="dotc" style={{ background: f.color, marginRight: 8 }} />{f.name}</h2><span className="small mute">{fl.length} tasks</span></div><div className="rows">{fl.map(t => <TaskRow key={t.id} t={t} onOpen={x => setOpen(x.id)} />)}</div></section>
          ); })}
        </div>
      )}

      {view === 'calendar' && (
        <div className="split">
          <MonthCalendar selected={day} onSelect={setDay} events={list.map(t => ({ id: t.id, title: t.title, date: t.due, who: t.owners }))} />
          <div><div className="eyebrow">Due {day}</div><div className="rows" style={{ marginTop: 6 }}>{list.filter(t => t.due === day).map(t => <TaskRow key={t.id} t={t} onOpen={x => setOpen(x.id)} />)}{list.filter(t => t.due === day).length === 0 && <div className="mute" style={{ padding: 16 }}>No tasks due.</div>}</div></div>
        </div>
      )}

      {mayPlan && <section>
        <ScrollHeading title="Starter checklist" />
        <p className="mute small" style={{ marginBottom: 8 }}>Suggested tasks by how far out you are. Add a bucket to your plan in one click.</p>
        <div className="grid3" style={{ gap: 24 }}>
          {starterChecklist.map(b => (
            <div key={b.bucket} className="stack s"><div className="hstack" style={{ justifyContent: 'space-between' }}><b>{b.bucket}</b><button className="btn sm" disabled={adding} onClick={() => void addStarters(b)}>Add to plan</button></div>{b.items.map(i => <div key={i} className="small mute">· {i}</div>)}</div>
          ))}
        </div>
      </section>}
      <TaskDetail id={open} onClose={close} />
    </Page>
  );
}
