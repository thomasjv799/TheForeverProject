import { useState } from 'react';
import { Flame, Lock, Plus, Minus, X } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, VisChip, toast, Check, Field, EditSheet, EditableRow, useDraft, ChoiceChips } from '../ui';
import { useStore, newId, live } from '../store';
import { Chip, fnName, fnColor, pctOf } from '../components';

const addDays = (iso: string, n: number) => { const [y, m, d] = iso.split('-').map(Number); const x = new Date(y, m - 1, d + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const dparse = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d); };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/* ================= Grooming ================= */
const OSTAGES: { value: M.OutfitPlan['status']; label: string }[] = [{ value: 'idea', label: 'Idea' }, { value: 'ordered', label: 'Ordered' }, { value: 'trial', label: 'Trial' }, { value: 'alteration', label: 'Alteration' }, { value: 'ready', label: 'Ready' }];
const blankRoutine = (): M.GroomingRoutine => ({ id: newId('gr'), title: '', when: '', owner: 'thomas' });
const blankAppt = (): M.Appointment => ({ id: newId('ap'), title: '', date: M.workspace.today, time: '', place: '', owner: 'thomas' });
const blankOutfit = (): M.OutfitPlan => ({ id: newId('of'), functionId: 'wedding', owner: 'thomas', outfit: '', accessories: '', status: 'idea' });
/** Pull "(20 Jan)" out of a routine's timing text so it can count down. */
const routineDate = (when: string) => { const m = /\((\d{1,2}) (\w{3})\)/.exec(when); if (!m) return null; const mi = MONTHS.indexOf(m[2]); return mi < 0 ? null : `2027-${String(mi + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`; };

export function GroomingPage() {
  const { routines, appointments, outfits, upsert, remove } = useStore();
  const [rt, setRt] = useState<M.GroomingRoutine | 'new' | null>(null); const [at, setAt] = useState<M.Appointment | 'new' | null>(null); const [ot, setOt] = useState<M.OutfitPlan | 'new' | null>(null);
  const mine = <T extends { owner: string }>(xs: T[]) => xs.filter(x => x.owner === 'thomas');
  return (
    <Page title="Grooming" eyebrow="My space · private" testId="grooming-page" sub="Routines count down to the wedding. Helena sees none of this.">
      <GroupTitle right={<button className="link press" data-testid="routine-add" onClick={() => setRt('new')}><Plus size={14} style={{ verticalAlign: -2 }} /> Routine</button>}>Countdown routines</GroupTitle>
      <Group testId="routines">
        {mine(routines).length === 0 && <Row><span className="sub">No routines yet.</span></Row>}
        {mine(routines).map(r => { const date = routineDate(r.when); const left = date ? M.daysUntil(date) : null; return (
          <EditableRow key={r.id} testId={'routine-' + r.id} onEdit={() => setRt(r)} onDelete={() => { remove('routines', r.id); toast('Routine removed'); }}>
            <div className="row"><Check on={!!r.done} onChange={() => upsert('routines', { ...r, done: !r.done })} /><div className="grow"><div className="t" style={{ textDecoration: r.done ? 'line-through' : 'none' }}>{r.title}</div><div className="s">{r.when}</div></div><Chip tone={left !== null && left <= 14 ? 'rose' : undefined}>{left !== null ? `in ${left} days` : 'Ongoing'}</Chip></div>
          </EditableRow>); })}
      </Group>
      <GroupTitle right={<button className="link press" data-testid="appt-add" onClick={() => setAt('new')}><Plus size={14} style={{ verticalAlign: -2 }} /> Appointment</button>}>Appointments</GroupTitle>
      <Group testId="appointments">
        {mine(appointments).length === 0 && <Row><span className="sub">No appointments yet.</span></Row>}
        {[...mine(appointments)].sort((a, b) => a.date.localeCompare(b.date)).map(a => (
          <EditableRow key={a.id} testId={'appt-' + a.id} onEdit={() => setAt(a)} onDelete={() => { remove('appointments', a.id); toast('Appointment removed'); }}>
            <div className="row"><div style={{ width: 52 }}><div className="tiny" style={{ fontWeight: 700, color: 'var(--thomas)' }}>{M.fmtShort(a.date).split(' ')[0]}</div><div className="num" style={{ fontSize: 18 }}>{M.fmtShort(a.date).split(' ').slice(1).join(' ')}</div></div><div className="grow"><div className="t">{a.title}</div><div className="s">{a.time} · {a.place}</div></div><Chip>{M.daysUntil(a.date) < 0 ? 'Past' : `in ${M.daysUntil(a.date)} days`}</Chip></div>
          </EditableRow>))}
      </Group>
      <GroupTitle right={<button className="link press" data-testid="outfit-add" onClick={() => setOt('new')}><Plus size={14} style={{ verticalAlign: -2 }} /> Outfit</button>}>Outfit plan</GroupTitle>
      <Group testId="outfits">
        {mine(outfits).length === 0 && <Row><span className="sub">No outfits planned.</span></Row>}
        {mine(outfits).map(o => (
          <EditableRow key={o.id} testId={'outfit-' + o.id} onEdit={() => setOt(o)} onDelete={() => { remove('outfits', o.id); toast('Outfit removed'); }}>
            <div className="row"><i className="dot" style={{ width: 14, height: 14, background: fnColor(o.functionId) }} /><div className="grow"><div className="t">{o.outfit}</div><div className="s">{fnName(o.functionId)} · {o.accessories}{o.fitting ? ` · fitting ${M.fmtShort(o.fitting)}` : ''}</div></div>
              <button className="chip press" aria-label={`Status ${o.status}, tap to advance`} onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); const i = OSTAGES.findIndex(s => s.value === o.status); upsert('outfits', { ...o, status: OSTAGES[(i + 1) % OSTAGES.length].value }); }} style={o.status === 'ready' ? { background: 'var(--sage-t)', color: 'var(--sage)' } : undefined}>{OSTAGES.find(s => s.value === o.status)?.label}</button></div>
          </EditableRow>))}
      </Group>

      <RoutineSheet target={rt} onClose={() => setRt(null)} onSave={r => { upsert('routines', r); toast('Routine saved'); setRt(null); }} onDelete={id => { remove('routines', id); setRt(null); }} />
      <ApptSheet target={at} onClose={() => setAt(null)} onSave={a => { upsert('appointments', a); toast('Appointment saved'); setAt(null); }} onDelete={id => { remove('appointments', id); setAt(null); }} />
      <OutfitSheet target={ot} onClose={() => setOt(null)} onSave={o => { upsert('outfits', o); toast('Outfit saved'); setOt(null); }} onDelete={id => { remove('outfits', id); setOt(null); }} />
    </Page>
  );
}
function RoutineSheet({ target, onClose, onSave, onDelete }: { target: M.GroomingRoutine | 'new' | null; onClose: () => void; onSave: (r: M.GroomingRoutine) => void; onDelete: (id: string) => void }) {
  const [f, p, isNew] = useDraft(target, blankRoutine);
  return (
    <EditSheet open={!!target} onClose={onClose} title={isNew ? 'New routine' : 'Edit routine'} testId="routine-sheet" canSave={!!f.title.trim()} onSave={() => onSave({ ...f, title: f.title.trim() })} onDelete={isNew ? undefined : () => onDelete(f.id)}>
      <Field label="Routine"><input className="field" data-testid="routine-title" value={f.title} onChange={e => p({ title: e.target.value })} /></Field>
      <Field label="When"><input className="field" placeholder="3 days before (27 Jan)" value={f.when} onChange={e => p({ when: e.target.value })} /></Field>
    </EditSheet>
  );
}
function ApptSheet({ target, onClose, onSave, onDelete }: { target: M.Appointment | 'new' | null; onClose: () => void; onSave: (a: M.Appointment) => void; onDelete: (id: string) => void }) {
  const [f, p, isNew] = useDraft(target, blankAppt);
  return (
    <EditSheet open={!!target} onClose={onClose} title={isNew ? 'New appointment' : 'Edit appointment'} testId="appt-sheet" canSave={!!f.title.trim()} onSave={() => onSave({ ...f, title: f.title.trim() })} onDelete={isNew ? undefined : () => onDelete(f.id)}>
      <Field label="Title"><input className="field" data-testid="appt-title" value={f.title} onChange={e => p({ title: e.target.value })} /></Field>
      <div className="hstack"><div className="grow"><Field label="Date"><input className="field" type="date" value={f.date} onChange={e => p({ date: e.target.value })} /></Field></div><div className="grow"><Field label="Time"><input className="field" placeholder="5:00 PM" value={f.time} onChange={e => p({ time: e.target.value })} /></Field></div></div>
      <Field label="Place"><input className="field" value={f.place} onChange={e => p({ place: e.target.value })} /></Field>
    </EditSheet>
  );
}
function OutfitSheet({ target, onClose, onSave, onDelete }: { target: M.OutfitPlan | 'new' | null; onClose: () => void; onSave: (o: M.OutfitPlan) => void; onDelete: (id: string) => void }) {
  const [f, p, isNew] = useDraft(target, blankOutfit);
  return (
    <EditSheet open={!!target} onClose={onClose} title={isNew ? 'New outfit' : 'Edit outfit'} testId="outfit-sheet" canSave={!!f.outfit.trim()} onSave={() => onSave({ ...f, outfit: f.outfit.trim() })} onDelete={isNew ? undefined : () => onDelete(f.id)}>
      <Field label="Event"><select className="field" value={f.functionId} onChange={e => p({ functionId: e.target.value })}>{live.functions.filter(x => x.guestEvent).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
      <Field label="Outfit"><input className="field" data-testid="outfit-name" value={f.outfit} onChange={e => p({ outfit: e.target.value })} /></Field>
      <Field label="Accessories"><input className="field" value={f.accessories} onChange={e => p({ accessories: e.target.value })} /></Field>
      <Field label="Fitting date"><input className="field" type="date" value={f.fitting ?? ''} onChange={e => p({ fitting: e.target.value || undefined })} /></Field>
      <Field label="Status"><ChoiceChips value={f.status} onChange={v => p({ status: v })} options={OSTAGES} /></Field>
    </EditSheet>
  );
}

/* ================= Habits, goals, journal ================= */
const blankHabit = (): M.Habit => ({ id: newId('h'), owner: 'thomas', title: '', cadence: 'daily', startDate: M.workspace.today, streak: 0, history: [] });
const blankGoal = (): M.Goal => ({ id: newId('gl'), owner: 'thomas', title: '', current: 0, target: 10, unit: '', visibility: 'private', startDate: M.workspace.today, targetDate: addDays(M.workspace.today, 30), period: '', milestones: [] });

/** The periods shown in a habit's history strip, oldest first: days (weekday + date), weeks (week of), months. */
function periods(h: M.Habit): { date: string; top: string; bottom: string }[] {
  const today = M.workspace.today;
  if (h.cadence === 'daily') return Array.from({ length: 14 }, (_, i) => { const d = addDays(today, i - 13); return { date: d, top: dparse(d).toLocaleDateString('en-GB', { weekday: 'short' }), bottom: String(dparse(d).getDate()) }; });
  if (h.cadence === 'weekly') { const last = h.history.map(x => x.date).filter(d => d <= today).sort().pop() ?? today; return Array.from({ length: 6 }, (_, i) => { const d = addDays(last, (i - 5) * 7); return { date: d, top: 'Wk of', bottom: `${dparse(d).getDate()} ${MONTHS[dparse(d).getMonth()]}` }; }); }
  const t = dparse(today); return Array.from({ length: 5 }, (_, i) => { const x = new Date(t.getFullYear(), t.getMonth() - (4 - i), 1); const d = `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-01`; return { date: d, top: String(x.getFullYear()), bottom: MONTHS[x.getMonth()] }; });
}
const cadLabel = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' } as const;
const daysLeft = (iso: string) => M.daysUntil(iso);

export function GoalsPage({ journalFirst }: { journalFirst?: boolean }) {
  const [tab, setTab] = useState<'goals' | 'journal'>(journalFirst ? 'journal' : 'goals');
  const { habits, goals, journal, upsert, remove } = useStore(); const [text, setText] = useState('');
  const [ht, setHt] = useState<M.Habit | 'new' | null>(null); const [gt, setGt] = useState<M.Goal | 'new' | null>(null); const [jt, setJt] = useState<M.JournalEntry | null>(null);
  const toggleP = (h: M.Habit, date: string) => {
    const has = h.history.find(x => x.date === date); const history = has ? h.history.map(x => (x.date === date ? { ...x, done: !x.done } : x)) : [...h.history, { date, done: true }];
    const ps = periods({ ...h, history }); let streak = 0; for (let i = ps.length - 1; i >= 0; i--) { if (history.find(x => x.date === ps[i].date)?.done) streak++; else if (i === ps.length - 1) continue; else break; }
    upsert('habits', { ...h, history, streak });
  };
  const bump = (g: M.Goal, by: number) => upsert('goals', { ...g, current: Math.max(0, +(g.current + by).toFixed(1)) });
  const ms = (g: M.Goal, i: number) => upsert('goals', { ...g, milestones: g.milestones.map((m, j) => (j === i ? { ...m, done: !m.done } : m)) });
  const GoalRow = (g: M.Goal) => {
    const step = g.unit === '₹' ? 10000 : g.unit === 'kg' ? -0.5 : 1; const startKg = M.challenge.weightKg[0].kg;
    const pct = g.unit === 'kg' ? (g.current <= g.target ? 100 : pctOf(startKg - g.current, startKg - g.target)) : pctOf(g.current, g.target); const left = daysLeft(g.targetDate);
    const fmt = (n: number) => (g.unit === '₹' ? M.lakh(n) : `${n}${g.unit ? ' ' + g.unit : ''}`);
    return (
      <EditableRow key={g.id} testId={'goal-' + g.id} onEdit={() => setGt(g)} onDelete={() => { remove('goals', g.id); toast('Goal removed'); }}>
        <div className="row" style={{ alignItems: 'flex-start' }}><div className="grow">
          <div className="hstack"><span className="t grow">{g.title}</span><VisChip v={g.visibility} /></div>
          <div className="bar" style={{ margin: '8px 0 4px' }}><i style={{ width: Math.min(100, pct) + '%', background: g.owner === 'both' ? 'var(--sage)' : 'var(--thomas)' }} /></div>
          <div className="s">{fmt(g.current)} of {fmt(g.target)} · {pct}%</div>
          <div className="s" data-testid={'goal-dates-' + g.id}>{g.period} · {M.fmtShort(g.startDate)} → {M.fmtShort(g.targetDate)} · <b style={{ color: left < 0 ? 'var(--red)' : undefined }}>{left < 0 ? `${-left} days past` : `${left} days left`}</b></div>
          {g.milestones.length > 0 && <div className="hstack wrap" style={{ gap: 6, marginTop: 6 }} onPointerDown={e => e.stopPropagation()}>{g.milestones.map((m, i) => <button key={i} className="chip press" onClick={e => { e.stopPropagation(); ms(g, i); }} style={m.done ? { background: 'var(--sage-t)', color: 'var(--sage)' } : undefined} aria-pressed={m.done} title={M.fmtDate(m.date)}>{m.done ? '✓ ' : ''}{m.label} · {M.fmtShort(m.date).replace(/^\w+ /, '')}</button>)}</div>}
        </div>
          <div className="hstack" style={{ gap: 4 }} onPointerDown={e => e.stopPropagation()}><button className="iconbtn press" aria-label="Decrease" onClick={e => { e.stopPropagation(); bump(g, -step); }}><Minus size={14} /></button><button className="iconbtn press" aria-label="Increase" onClick={e => { e.stopPropagation(); bump(g, step); }}><Plus size={14} /></button></div></div>
      </EditableRow>);
  };
  return (
    <Page title={tab === 'journal' ? 'Journal' : 'Goals & habits'} eyebrow="My space · private" testId="goals-page" right={<Segmented value={tab} onChange={setTab} testId="goals-tabs" options={[{ value: 'goals', label: 'Habits & goals' }, { value: 'journal', label: 'Journal' }]} />}>
      {tab === 'goals' ? (
        <>
          <GroupTitle right={<button className="link press" data-testid="habit-add" onClick={() => setHt('new')}><Plus size={14} style={{ verticalAlign: -2 }} /> Habit</button>}>Habits</GroupTitle>
          <Group testId="habits">
            {habits.length === 0 && <Row><span className="sub">No habits yet.</span></Row>}
            {habits.map(h => (
              <EditableRow key={h.id} testId={'habit-' + h.id} onEdit={() => setHt(h)} onDelete={() => { remove('habits', h.id); toast('Habit removed'); }}>
                <div className="row" style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 8 }}>
                  <div className="hstack" style={{ width: '100%' }}><div className="grow"><div className="t">{h.title}</div><div className="s hstack" style={{ gap: 3 }}><Flame size={13} color="var(--rose)" /> {h.streak} {h.cadence === 'daily' ? 'day' : h.cadence === 'weekly' ? 'week' : 'month'} streak · since {M.fmtShort(h.startDate)}</div></div><Chip tone="gold">{cadLabel[h.cadence]}</Chip></div>
                  <div className="hstack" data-testid={'habit-strip-' + h.id} style={{ gap: 5, overflowX: 'auto', width: '100%', paddingBottom: 2 }} onPointerDown={e => e.stopPropagation()}>
                    {periods(h).map(p => { const on = h.history.find(x => x.date === p.date)?.done; return (
                      <button key={p.date} className="press" data-testid={`habit-${h.id}-${p.date}`} aria-pressed={!!on} aria-label={`${h.title} ${p.top} ${p.bottom}`} onClick={e => { e.stopPropagation(); toggleP(h, p.date); }} style={{ display: 'grid', placeItems: 'center', gap: 2, minWidth: h.cadence === 'daily' ? 34 : 54, padding: '4px 2px', borderRadius: 10, background: on ? 'var(--sage-t)' : 'var(--fill)' }}>
                        <span className="tiny" style={{ fontSize: 10.5, fontWeight: 600 }}>{p.top}</span><b style={{ fontSize: 12.5 }}>{p.bottom}</b><i className="dot" style={{ width: 8, height: 8, background: on ? 'var(--sage)' : 'var(--ink3)', opacity: on ? 1 : .4 }} /></button>); })}
                  </div>
                </div>
              </EditableRow>))}
          </Group>
          <GroupTitle right={<button className="link press" data-testid="goal-add" onClick={() => setGt('new')}><Plus size={14} style={{ verticalAlign: -2 }} /> Goal</button>}>My goals · private</GroupTitle>
          <Group testId="goals-mine">{goals.filter(g => g.owner === 'thomas').map(GoalRow)}{goals.filter(g => g.owner === 'thomas').length === 0 && <Row><span className="sub">No goals yet.</span></Row>}</Group>
          <GroupTitle>Shared with Helena</GroupTitle><Group>{goals.filter(g => g.owner === 'both').map(GoalRow)}</Group>
          <div className="tiny" style={{ margin: '6px 16px' }}>Swipe left on a habit or goal to edit or delete.</div>
        </>
      ) : (
        <>
          <div className="card hstack" style={{ marginBottom: 14, background: 'var(--thomas)', color: '#fff' }}><Lock size={18} /><span>Your journal is private. Not even a summary is shared.</span></div>
          <div className="card stack" style={{ gap: 10 }}><textarea className="field" data-testid="journal-text" placeholder="How was today?" value={text} onChange={e => setText(e.target.value)} /><button className="btn press" style={{ alignSelf: 'flex-end' }} disabled={!text.trim()} data-testid="journal-save" onClick={() => { upsert('journal', { id: newId('j'), owner: 'thomas', date: M.workspace.today, text: text.trim() }, true); setText(''); toast('Saved privately'); }}>Save entry</button></div>
          <GroupTitle>Entries</GroupTitle>
          <Group testId="journal-list">{journal.map(j => (
            <EditableRow key={j.id} testId={'journal-' + j.id} onEdit={() => setJt(j)} onDelete={() => { remove('journal', j.id); toast('Entry deleted'); }}>
              <div className="row" style={{ alignItems: 'flex-start' }}><div className="grow"><div className="tiny" style={{ fontWeight: 600 }}>{M.fmtDate(j.date)}</div><p style={{ marginTop: 4 }}>{j.text}</p></div></div>
            </EditableRow>))}{journal.length === 0 && <Row><span className="sub">No entries yet.</span></Row>}</Group>
        </>
      )}
      <HabitSheet target={ht} onClose={() => setHt(null)} onSave={h => { upsert('habits', h); toast('Habit saved'); setHt(null); }} onDelete={id => { remove('habits', id); setHt(null); }} />
      <GoalSheet target={gt} onClose={() => setGt(null)} onSave={g => { upsert('goals', g); toast('Goal saved'); setGt(null); }} onDelete={id => { remove('goals', id); setGt(null); }} />
      <EditSheet open={!!jt} onClose={() => setJt(null)} title="Edit entry" testId="journal-sheet" onSave={() => { if (jt) upsert('journal', jt); setJt(null); }} onDelete={() => { if (jt) remove('journal', jt.id); setJt(null); }}>
        {jt && <Field label="Entry"><textarea className="field" style={{ minHeight: 160 }} value={jt.text} onChange={e => setJt({ ...jt, text: e.target.value })} /></Field>}
      </EditSheet>
    </Page>
  );
}

function HabitSheet({ target, onClose, onSave, onDelete }: { target: M.Habit | 'new' | null; onClose: () => void; onSave: (h: M.Habit) => void; onDelete: (id: string) => void }) {
  const [f, p, isNew] = useDraft(target, blankHabit);
  return (
    <EditSheet open={!!target} onClose={onClose} title={isNew ? 'New habit' : 'Edit habit'} testId="habit-sheet" canSave={!!f.title.trim()} onSave={() => onSave({ ...f, title: f.title.trim() })} onDelete={isNew ? undefined : () => onDelete(f.id)}>
      <Field label="Habit"><input className="field" data-testid="habit-title" value={f.title} onChange={e => p({ title: e.target.value })} /></Field>
      <Field label="Cadence"><Segmented full value={f.cadence} onChange={v => p({ cadence: v })} options={(['daily', 'weekly', 'monthly'] as const).map(c => ({ value: c, label: cadLabel[c] }))} /></Field>
      <Field label="Start date"><input className="field" type="date" value={f.startDate} onChange={e => p({ startDate: e.target.value })} /></Field>
    </EditSheet>
  );
}
function GoalSheet({ target, onClose, onSave, onDelete }: { target: M.Goal | 'new' | null; onClose: () => void; onSave: (g: M.Goal) => void; onDelete: (id: string) => void }) {
  const [f, p, isNew] = useDraft(target, blankGoal);
  const setMs = (i: number, q: Partial<M.Goal['milestones'][number]>) => p({ milestones: f.milestones.map((m, j) => (j === i ? { ...m, ...q } : m)) });
  return (
    <EditSheet open={!!target} onClose={onClose} title={isNew ? 'New goal' : 'Edit goal'} testId="goal-sheet" canSave={!!f.title.trim()} onSave={() => onSave({ ...f, title: f.title.trim(), visibility: f.owner === 'both' ? 'shared' : 'private' })} onDelete={isNew ? undefined : () => onDelete(f.id)}>
      <Field label="Goal"><input className="field" data-testid="goal-title" value={f.title} onChange={e => p({ title: e.target.value })} /></Field>
      <Field label="Whose"><Segmented full value={f.owner === 'both' ? 'both' : 'me'} onChange={v => p({ owner: v === 'both' ? 'both' : 'thomas' })} options={[{ value: 'me', label: 'Just me (private)' }, { value: 'both', label: 'Both of us' }]} /></Field>
      <div className="hstack"><div className="grow"><Field label="Now"><input className="field" inputMode="decimal" value={f.current} onChange={e => p({ current: Number(e.target.value) || 0 })} /></Field></div><div className="grow"><Field label="Target"><input className="field" inputMode="decimal" value={f.target} onChange={e => p({ target: Number(e.target.value) || 0 })} /></Field></div><div className="grow"><Field label="Unit"><input className="field" placeholder="kg, ₹, days" value={f.unit} onChange={e => p({ unit: e.target.value })} /></Field></div></div>
      <div className="hstack"><div className="grow"><Field label="Start"><input className="field" type="date" value={f.startDate} onChange={e => p({ startDate: e.target.value })} /></Field></div><div className="grow"><Field label="Target date"><input className="field" type="date" value={f.targetDate} onChange={e => p({ targetDate: e.target.value })} /></Field></div></div>
      <Field label="Period"><input className="field" placeholder="Dec 2026 – Jan 2027" value={f.period} onChange={e => p({ period: e.target.value })} /></Field>
      <GroupTitle right={<button type="button" className="link press" onClick={() => p({ milestones: [...f.milestones, { label: '', date: f.targetDate, done: false }] })}>+ Milestone</button>}>Milestones</GroupTitle>
      <Group>{f.milestones.length === 0 && <Row><span className="sub">No milestones.</span></Row>}{f.milestones.map((m, i) => <Row key={i}><Check on={m.done} onChange={() => setMs(i, { done: !m.done })} /><input className="cell" style={{ flex: 1 }} placeholder="Label" value={m.label} onChange={e => setMs(i, { label: e.target.value })} /><input className="cell" type="date" style={{ width: 138 }} value={m.date} onChange={e => setMs(i, { date: e.target.value })} /><button type="button" className="iconbtn plain" aria-label="Remove milestone" onClick={() => p({ milestones: f.milestones.filter((_, j) => j !== i) })}><X size={14} /></button></Row>)}</Group>
    </EditSheet>
  );
}
