import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion, LayoutGroup } from 'motion/react';
import { CalendarCheck, AlertCircle, ListTodo, User, UserRound, Heart, Plus, Send } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, Check, Avatar, Avatars, Split, useIsMobile, Sheet, Empty } from '../ui';
import { useStore, newId } from '../store';
import { useUI } from '../uistate';
import { TaskRow, Chip, fnName, fnColor, relDue, urgencyColor } from '../components';
import { TODAY, TODAY_YM } from '../data/source';

type Smart = 'today' | 'overdue' | 'all' | 'mine' | 'helena' | 'week';
const BUCKETS: M.Task['bucket'][] = ['6+ months', '3-6 months', '1-3 months', 'Final month', 'Wedding week'];
const smartFilter: Record<Smart, (t: M.Task) => boolean> = {
  today: t => t.status !== 'done' && M.daysUntil(t.due) <= 0, overdue: t => t.status !== 'done' && M.daysUntil(t.due) < 0, all: () => true,
  mine: t => t.status !== 'done' && t.owners.includes('thomas'), helena: t => t.status !== 'done' && t.owners.includes('helena'), week: t => t.bucket === 'Wedding week',
};

export default function TasksPage() {
  const { id } = useParams(); const nav = useNavigate(); const mobile = useIsMobile(); const ui = useUI(); const tasks = useStore(s => s.tasks);
  const [smart, setSmart] = useState<Smart>('all'); const [view, setView] = useState<'list' | 'board' | 'calendar'>('list'); const [group, setGroup] = useState<'due' | 'checklist'>('due');
  const sel = tasks.find(t => t.id === id);
  const tiles: { k: Smart; label: string; I: typeof User; c: string }[] = [
    { k: 'today', label: 'Today', I: CalendarCheck, c: '#3D8FD1' }, { k: 'overdue', label: 'Overdue', I: AlertCircle, c: '#C0392B' }, { k: 'all', label: 'All', I: ListTodo, c: '#6F6A63' },
    { k: 'mine', label: 'Mine', I: User, c: '#2F6F73' }, { k: 'helena', label: "Helena's", I: UserRound, c: '#7B4B7A' }, { k: 'week', label: 'Wedding week', I: Heart, c: '#B08D57' },
  ];
  const filtered = useMemo(() => tasks.filter(smartFilter[smart]).sort((a, b) => a.due.localeCompare(b.due)), [tasks, smart]);
  const open = (tid: string) => nav('/tasks/' + tid);

  const listPane = (
    <Page title="Tasks" eyebrow="Our space" testId="tasks-list" right={<button className="btn sm press" onClick={() => ui.set({ taskSheet: true })}><Plus size={14} />New</button>}>
      <div className="grid" style={{ gridTemplateColumns: mobile || (view === 'list' && sel) ? '1fr 1fr' : 'repeat(6, 1fr)', gap: 10, marginBottom: 16 }} data-testid="smart-tiles">
        {tiles.map(t => { const n = tasks.filter(smartFilter[t.k]).length; const on = smart === t.k; return (
          <button key={t.k} className={`tile press ${on ? 'sel' : ''}`} data-testid={'tile-' + t.k} aria-pressed={on} onClick={() => setSmart(t.k)}>
            <div className="hstack"><span className="rule-tile" style={{ background: t.c, width: 30, height: 30, borderRadius: '50%' }}><t.I size={16} /></span><span className="grow" /><span className="num" style={{ fontSize: 26 }}>{n}</span></div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>{t.label}</div>
          </button>); })}
      </div>
      <div className="hstack" style={{ marginBottom: 14, justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <Segmented value={view} onChange={v => { setView(v); if (id && !mobile && v !== 'list') nav('/tasks'); }} testId="task-view" options={[{ value: 'list', label: 'List' }, { value: 'board', label: 'Board' }, { value: 'calendar', label: 'Calendar' }]} />
        {view === 'list' && <Segmented value={group} onChange={setGroup} testId="task-group" options={[{ value: 'due', label: 'By date' }, { value: 'checklist', label: 'Checklist' }]} />}
      </div>
      {view === 'list' && <TaskList tasks={filtered} all={tasks} group={group} onOpen={open} selId={id} />}
      {view === 'board' && <Board tasks={filtered} onOpen={open} />}
      {view === 'calendar' && <TaskCalendar tasks={filtered} onOpen={open} />}
    </Page>
  );
  const inspector = sel ? <Page title={sel.title} eyebrow={sel.module} testId="task-detail" back={mobile ? 'Tasks' : undefined} onBack={mobile ? () => nav('/tasks') : undefined}><Inspector t={sel} /></Page> : null;

  if (!mobile && view !== 'list') return <>{listPane}<Sheet open={!!sel} onClose={() => nav('/tasks')} title="Task" size="side" testId="task-sheet">{sel && <Inspector t={sel} />}</Sheet></>;
  return <Split list={listPane} detail={inspector} hasDetail={!!sel} onBack={() => nav('/tasks')} />;
}

function TaskList({ tasks, all, group, onOpen, selId }: { tasks: M.Task[]; all: M.Task[]; group: 'due' | 'checklist'; onOpen: (id: string) => void; selId?: string }) {
  if (!tasks.length) return <Empty>Nothing here. Enjoy it.</Empty>;
  if (group === 'checklist') return <>{BUCKETS.map(b => { const g = tasks.filter(t => t.bucket === b); if (!g.length) return null; const done = all.filter(t => t.bucket === b && t.status === 'done').length; const tot = all.filter(t => t.bucket === b).length; return <div key={b}><GroupTitle right={<span className="tiny">{done}/{tot} done</span>}>{b}</GroupTitle><Group>{g.map(t => <TaskRow key={t.id} t={t} selected={selId === t.id} onOpen={() => onOpen(t.id)} />)}</Group></div>; })}</>;
  const secs: [string, M.Task[]][] = [
    ['Overdue', tasks.filter(t => t.status !== 'done' && M.daysUntil(t.due) < 0)],
    ['This week', tasks.filter(t => t.status !== 'done' && M.daysUntil(t.due) >= 0 && M.daysUntil(t.due) <= 7)],
    ['Later', tasks.filter(t => t.status !== 'done' && M.daysUntil(t.due) > 7)],
    ['Completed', tasks.filter(t => t.status === 'done')],
  ];
  return <>{secs.map(([n, g]) => g.length ? <div key={n}><GroupTitle>{n}</GroupTitle><Group testId={'sec-' + n}>{g.map(t => <TaskRow key={t.id} t={t} selected={selId === t.id} onOpen={() => onOpen(t.id)} />)}</Group></div> : null)}</>;
}

function Board({ tasks, onOpen }: { tasks: M.Task[]; onOpen: (id: string) => void }) {
  const patch = useStore(s => s.patchTask); const cols: [M.Task['status'], string][] = [['todo', 'To do'], ['doing', 'Doing'], ['done', 'Done']];
  return (
    <LayoutGroup>
      <div className="scrollx" style={{ alignItems: 'flex-start', paddingLeft: 0, paddingRight: 0, margin: 0 }} data-testid="board">
        {cols.map(([k, label]) => (
          <div key={k} data-col={k} style={{ width: 280, background: 'var(--fill)', borderRadius: 18, padding: 10, minHeight: 200 }}>
            <div className="hstack" style={{ padding: '2px 6px 8px', fontWeight: 600 }}><span className="grow">{label}</span><span className="chip">{tasks.filter(t => t.status === k).length}</span></div>
            <div className="stack" style={{ gap: 8 }}>
              {tasks.filter(t => t.status === k).map(t => (
                <motion.div key={t.id} layout layoutId={'bc-' + t.id} drag dragSnapToOrigin dragElastic={0.2} whileDrag={{ scale: 1.04, zIndex: 20, boxShadow: '0 12px 30px rgba(0,0,0,.18)' }} whileTap={{ scale: 0.97 }}
                  onDragEnd={(_, info) => { const el = document.elementFromPoint(info.point.x - window.scrollX, info.point.y - window.scrollY)?.closest('[data-col]'); const to = el?.getAttribute('data-col') as M.Task['status'] | undefined; if (to && to !== t.status) patch(t.id, { status: to }); }}
                  onTap={() => onOpen(t.id)} data-testid={'board-card-' + t.id} style={{ background: 'var(--surface)', borderRadius: 14, padding: 12, cursor: 'grab', touchAction: 'none' }}>
                  <div style={{ fontWeight: 500, fontSize: 14.5 }}>{t.title}</div>
                  <div className="hstack" style={{ marginTop: 8, gap: 6 }}>{t.functionId && <span className="chip" style={{ background: fnColor(t.functionId) + '22', color: fnColor(t.functionId) }}>{fnName(t.functionId)}</span>}<span className="tiny grow" style={{ color: M.daysUntil(t.due) < 0 && t.status !== 'done' ? 'var(--red)' : undefined }}>{relDue(t.due)}</span><Avatars ids={t.owners} size={20} /></div>
                </motion.div>))}
            </div>
          </div>))}
      </div>
    </LayoutGroup>
  );
}

function TaskCalendar({ tasks, onOpen }: { tasks: M.Task[]; onOpen: (id: string) => void }) {
  const [ym, setYm] = useState<[number, number]>(TODAY_YM); const [selDay, setSel] = useState<string>(TODAY);
  const first = new Date(ym[0], ym[1], 1); const lead = (first.getDay() + 6) % 7; const dim = new Date(ym[0], ym[1] + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((lead + dim) / 7) * 7 }, (_, i) => { const d = i - lead + 1; return d < 1 || d > dim ? null : `${ym[0]}-${String(ym[1] + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`; });
  const move = (n: number) => { const d = new Date(ym[0], ym[1] + n, 1); setYm([d.getFullYear(), d.getMonth()]); };
  const dayTasks = tasks.filter(t => t.due === selDay);
  return (
    <div className="stack" data-testid="task-calendar">
      <div className="card"><div className="hstack" style={{ marginBottom: 8 }}><button className="iconbtn press" aria-label="Previous" onClick={() => move(-1)}>‹</button><div className="grow" style={{ textAlign: 'center', fontWeight: 700 }}>{first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</div><button className="iconbtn press" aria-label="Next" onClick={() => move(1)}>›</button></div>
        <div className="cal">{cells.map((c, i) => c ? <button key={i} className={`d press ${c === TODAY ? 'today' : ''} ${c === selDay ? 'sel' : ''}`} onClick={() => setSel(c)}>{Number(c.slice(8))}<span className="dots">{tasks.filter(t => t.due === c).map(t => <i key={t.id} style={{ background: t.status === 'done' ? 'var(--sage)' : urgencyColor(t.due) }} />)}</span></button> : <span key={i} />)}</div></div>
      <GroupTitle>{M.fmtShort(selDay)}</GroupTitle>
      <Group>{dayTasks.length ? dayTasks.map(t => <TaskRow key={t.id} t={t} onOpen={() => onOpen(t.id)} />) : <Row><span className="sub">No tasks due.</span></Row>}</Group>
    </div>
  );
}

function Inspector({ t }: { t: M.Task }) {
  const { patchTask, toggleTask } = useStore(); const [c, setC] = useState(''); const [sub, setSub] = useState('');
  const doneSub = t.subtasks.filter(s => s.done).length;
  const owners: [string, M.MemberId[]][] = [['Thomas', ['thomas']], ['Helena', ['helena']], ['Both', ['thomas', 'helena']]];
  const ownerKey = t.owners.length > 1 ? 'Both' : t.owners[0] === 'thomas' ? 'Thomas' : t.owners[0] === 'helena' ? 'Helena' : '';
  return (
    <div className="stack" data-testid="inspector">
      <div className="hstack wrap"><Segmented value={t.status} onChange={v => patchTask(t.id, { status: v })} testId="status-seg" options={[{ value: 'todo', label: 'To do' }, { value: 'doing', label: 'Doing' }, { value: 'done', label: 'Done' }]} />{t.functionId && <Chip>{fnName(t.functionId)}</Chip>}<Chip tone={t.priority === 'high' ? 'rose' : undefined}>{t.priority} priority</Chip></div>
      <Group>
        <Row><span className="grow">Owner</span>{ownerKey ? <Segmented value={ownerKey} onChange={v => patchTask(t.id, { owners: owners.find(o => o[0] === v)![1] })} options={owners.map(o => o[0])} /> : <Avatars ids={t.owners} />}</Row>
        <Row><span className="grow">Due</span><input type="date" className="field" style={{ width: 160 }} value={t.due} onChange={e => patchTask(t.id, { due: e.target.value })} /></Row>
        <Row><span className="grow">Complete</span><Check on={t.status === 'done'} onChange={() => toggleTask(t.id)} /></Row>
      </Group>
      {t.description && <div><GroupTitle>Description</GroupTitle><div className="card" style={{ padding: 14 }}>{t.description}</div></div>}
      <div><GroupTitle right={<span className="tiny">{doneSub}/{t.subtasks.length}</span>}>Subtasks</GroupTitle>
        <Group>{t.subtasks.map((s, i) => <Row key={i}><Check on={s.done} onChange={() => patchTask(t.id, { subtasks: t.subtasks.map((x, j) => j === i ? { ...x, done: !x.done } : x) })} /><span className="grow" style={{ textDecoration: s.done ? 'line-through' : 'none', color: s.done ? 'var(--ink3)' : undefined }}>{s.title}</span></Row>)}
          <form className="row" onSubmit={e => { e.preventDefault(); if (sub.trim()) { patchTask(t.id, { subtasks: [...t.subtasks, { id: newId('sub'), title: sub.trim(), done: false }] }); setSub(''); } }}><Plus size={18} color="var(--rose)" /><input className="cell" style={{ flex: 1 }} placeholder="Add subtask" value={sub} onChange={e => setSub(e.target.value)} /></form></Group></div>
      <div><GroupTitle>Comments</GroupTitle>
        <Group>{t.comments.map((x, i) => <Row key={i} style={{ alignItems: 'flex-start' }}><Avatar id={x.by} size={26} /><div className="grow"><div style={{ fontSize: 13 }}><b>{M.member(x.by)?.short}</b> <span className="tiny">{x.ago}</span></div><div>{x.text}</div></div></Row>)}
          <form className="row" onSubmit={e => { e.preventDefault(); if (c.trim()) { patchTask(t.id, { comments: [...t.comments, { by: 'thomas', text: c.trim(), ago: 'now' }] }); setC(''); } }}><Avatar id="thomas" size={26} /><input className="cell" style={{ flex: 1 }} placeholder="Comment, @mention…" value={c} onChange={e => setC(e.target.value)} data-testid="comment-input" /><button className="iconbtn plain" aria-label="Send comment"><Send size={16} color="var(--rose)" /></button></form></Group></div>
      {t.activity.length > 0 && <div><GroupTitle>Activity</GroupTitle><Group>{t.activity.map((a, i) => <Row key={i}><span className="sub">{a}</span></Row>)}</Group></div>}
    </div>
  );
}
