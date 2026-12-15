import { useState } from 'react';
import { Lock, Plus, Pencil, Trash2, Repeat, CalendarClock } from 'lucide-react';
import { fmtShort, fmtDate, inr, type GroomingRoutine, type Appointment, type OutfitPlan, type Habit, type Goal } from '@mock';
import { functions, workspace, me, partner, short, functionId } from '../data/live';
import { daysUntil } from '../data/source';
import { useStore, uid, TODAY } from '../store';
import { Bar, Check_, Empty, FormModal, PageHeader, Pill, Vis, type FieldSpec } from '../components/ui';
import { done } from '../hooks';

const MyChip = () => <Pill kind="outline" style={{ marginBottom: 8 }}><Lock size={10} />My space · private to you</Pill>;
const statusKind: Record<string, string> = { idea: '', ordered: 'gold', trial: 'gold', alteration: 'gold', ready: 'sage' };
const IconBtn = ({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) => <button className="btn ghost icon sm" aria-label={label} title={label} onClick={onClick}>{children}</button>;
const fnOptions = () => functions.filter(f => f.status === 'upcoming' && f.id !== 'banns').map(f => ({ v: f.id, label: f.name }));

const routineF: FieldSpec[] = [{ key: 'title', label: 'Routine' }, { key: 'when', label: 'When', placeholder: '2 days before (28 Jan)' }];
const apptF: FieldSpec[] = [{ key: 'title', label: 'Appointment' }, { key: 'place', label: 'Place' }, { key: 'date', label: 'Date', type: 'date' }, { key: 'time', label: 'Time', placeholder: '5:00 PM' }];
const outfitF = (): FieldSpec[] => [{ key: 'functionId', label: 'Event', type: 'select', options: fnOptions() }, { key: 'status', label: 'Status', type: 'select', options: ['idea', 'ordered', 'trial', 'alteration', 'ready'].map(v => ({ v, label: v })) }, { key: 'outfit', label: 'Outfit', span: 2 }, { key: 'accessories', label: 'Accessories', span: 2 }, { key: 'fitting', label: 'Fitting date', type: 'date' }];

export function Grooming() {
  const { routines, appointments, outfits, upsert, remove } = useStore();
  const [m, setM] = useState<{ k: 'r' | 'a' | 'o'; item?: GroomingRoutine | Appointment | OutfitPlan } | null>(null);
  const mineR = routines.filter(r => r.owner === me), mineA = appointments.filter(a => a.owner === me), mineO = outfits.filter(o => o.owner === me);
  const clean = <T extends Record<string, unknown>>(v: T) => Object.fromEntries(Object.entries(v).filter(([, x]) => x !== '' && x !== undefined)) as T;
  return (
    <div className="page">
      <PageHeader title="Grooming & prep" chip={<MyChip />} sub="Routines counted down to the Mass, your appointments, and your outfit for each event." />
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', alignItems: 'start' }}>
        <div className="card"><div className="card-h"><span className="h3">Routines</span><button className="btn sm" onClick={() => setM({ k: 'r' })}><Plus size={12} />Add routine</button></div>
          {mineR.map(r => <div key={r.id} className="row-line small" data-testid="routine"><span className="grow med">{r.title}</span><span className="muted">{r.when}</span><IconBtn label={'Edit ' + r.title} onClick={() => setM({ k: 'r', item: r })}><Pencil size={12} /></IconBtn><IconBtn label={'Delete ' + r.title} onClick={() => remove('routines', r.id, r.title)}><Trash2 size={12} /></IconBtn></div>)}
          {!mineR.length && <Empty sub="No routines yet." />}<div className="tiny muted mt8">{short(partner)}'s routines stay private.</div></div>
        <div className="card"><div className="card-h"><span className="h3">Appointments</span><button className="btn sm" onClick={() => setM({ k: 'a' })}><Plus size={12} />Add appointment</button></div>
          {mineA.map(a => <div key={a.id} className="row-line small" data-testid="appointment"><div className="grow"><div className="med">{a.title}</div><div className="tiny muted">{a.place}</div></div><div className="tr"><div>{fmtShort(a.date)}</div><div className="tiny muted">{a.time} · in {daysUntil(a.date)}d</div></div><IconBtn label={'Edit ' + a.title} onClick={() => setM({ k: 'a', item: a })}><Pencil size={12} /></IconBtn><IconBtn label={'Delete ' + a.title} onClick={() => remove('appointments', a.id, a.title)}><Trash2 size={12} /></IconBtn></div>)}
          {!mineA.length && <Empty sub="No appointments yet." />}</div>
      </div>
      <div className="flex jc-b ai-c mt24 mb12"><div className="h2">Outfit plan</div><button className="btn sm" onClick={() => setM({ k: 'o' })}><Plus size={12} />Add outfit</button></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))' }}>{mineO.map(o => { const f = functions.find(x => x.id === o.functionId); return <div key={o.id} className="card flat" data-testid="outfit"><div style={{ height: 80, background: `linear-gradient(135deg, ${f?.swatches[0] ?? '#eee'}, ${f?.swatches[1] ?? '#ddd'})` }} /><div style={{ padding: 14 }}><div className="flex jc-b ai-c"><b>{f?.name}</b><Pill kind={statusKind[o.status]}>{o.status}</Pill></div><div className="small mt4">{o.outfit}</div><div className="tiny muted">{o.accessories}</div>{o.fitting && <div className="tiny mt8">Fitting {fmtDate(o.fitting)}</div>}<div className="flex g4 mt8"><IconBtn label={'Edit outfit for ' + f?.name} onClick={() => setM({ k: 'o', item: o })}><Pencil size={12} /></IconBtn><IconBtn label={'Delete outfit for ' + f?.name} onClick={() => remove('outfits', o.id, 'Outfit')}><Trash2 size={12} /></IconBtn></div></div></div>; })}</div>
      {!mineO.length && <Empty sub="No outfits planned." />}
      {m?.k === 'r' && <FormModal open onClose={() => setM(null)} title={m.item ? 'Edit routine' : 'New routine'} fields={routineF} initial={{ title: '', when: '', ...(m.item ?? {}) } as Record<string, unknown>} onSave={v => { if (!String(v.title).trim()) return; upsert('routines', { ...(m.item as GroomingRoutine), ...v, id: (m.item as GroomingRoutine)?.id ?? uid('gr'), owner: me } as GroomingRoutine); done(m.item ? 'Routine updated' : 'Routine added'); }} onDelete={m.item ? () => remove('routines', (m.item as GroomingRoutine).id, 'Routine') : undefined} />}
      {m?.k === 'a' && <FormModal open onClose={() => setM(null)} title={m.item ? 'Edit appointment' : 'New appointment'} fields={apptF} initial={{ title: '', place: '', date: TODAY, time: '', ...(m.item ?? {}) } as Record<string, unknown>} onSave={v => { if (!String(v.title).trim()) return; upsert('appointments', { ...(m.item as Appointment), ...v, id: (m.item as Appointment)?.id ?? uid('ap'), owner: me } as Appointment); done(m.item ? 'Appointment updated' : 'Appointment added'); }} onDelete={m.item ? () => remove('appointments', (m.item as Appointment).id, 'Appointment') : undefined} />}
      {m?.k === 'o' && <FormModal open onClose={() => setM(null)} title={m.item ? 'Edit outfit' : 'New outfit'} fields={outfitF()} initial={{ functionId: functionId(/wedding/i, 'wedding'), status: 'idea', outfit: '', accessories: '', fitting: '', ...(m.item ?? {}) } as Record<string, unknown>} onSave={v => { if (!String(v.outfit).trim()) return; upsert('outfits', clean({ ...(m.item as OutfitPlan), ...v, id: (m.item as OutfitPlan)?.id ?? uid('of'), owner: me }) as OutfitPlan); done(m.item ? 'Outfit updated' : 'Outfit added'); }} onDelete={m.item ? () => remove('outfits', (m.item as OutfitPlan).id, 'Outfit') : undefined} />}
    </div>
  );
}

const cadenceLabel = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' };
const habitF: FieldSpec[] = [{ key: 'title', label: 'Habit', span: 2 }, { key: 'cadence', label: 'Cadence', type: 'select', options: [{ v: 'daily', label: 'Daily' }, { v: 'weekly', label: 'Weekly' }, { v: 'monthly', label: 'Monthly' }] }, { key: 'startDate', label: 'Start date', type: 'date' }];
const goalF = (): FieldSpec[] => [{ key: 'title', label: 'Goal', span: 2 }, { key: 'current', label: 'Current', type: 'number' }, { key: 'target', label: 'Target', type: 'number' }, { key: 'unit', label: 'Unit', placeholder: 'kg, sessions, ₹' }, { key: 'owner', label: 'Whose goal', type: 'select', options: [{ v: me, label: 'Mine (private)' }, { v: 'both', label: `Shared with ${short(partner)}` }] }, { key: 'startDate', label: 'Start date', type: 'date' }, { key: 'targetDate', label: 'Target date', type: 'date' }, { key: 'period', label: 'Period label', placeholder: 'Dec 2026 – Jan 2027', span: 2 }];
const streakOf = (h: Habit['history']) => { let n = 0; for (let i = h.length - 1; i >= 0 && h[i].done; i--) n++; return n; };

export function Goals() {
  const { habits, goals, upsert, remove, patch } = useStore();
  const [m, setM] = useState<{ k: 'h' | 'g'; item?: Habit | Goal } | null>(null); const [ms, setMs] = useState<Record<string, { label: string; date: string }>>({});
  const mineH = habits.filter(h => h.owner === me), mine = goals.filter(g => g.owner === me), shared = goals.filter(g => g.owner === 'both');
  const fmt = (g: Goal) => g.unit === '₹' ? `${inr(g.current)} of ${inr(g.target)}` : `${g.current} of ${g.target} ${g.unit}`;
  const pctOf = (g: Goal) => g.unit === 'kg' ? ((81.4 - g.current) / (81.4 - g.target)) * 100 : (g.current / g.target) * 100;
  const logHabit = (h: Habit) => { const i = h.history.findIndex(x => x.date === TODAY); const history = i >= 0 ? h.history.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) : [...h.history, { date: TODAY, done: true }]; patch('habits', h.id, { history, streak: streakOf(history) }); done(`${h.title} logged for ${fmtShort(TODAY)}`); };
  const flip = (h: Habit, idx: number) => { const history = h.history.map((x, j) => (j === idx ? { ...x, done: !x.done } : x)); patch('habits', h.id, { history, streak: streakOf(history) }); };
  const bump = (g: Goal) => { const cur = Math.min(g.target, g.unit === 'kg' ? +(g.current - 0.4).toFixed(1) : g.unit === '₹' ? g.current + 20000 : g.current + 1); patch('goals', g.id, { current: g.unit === 'kg' ? Math.max(g.target, cur) : cur }); done('Progress logged'); };
  const goalCard = (g: Goal, tint?: string) => {
    const left = daysUntil(g.targetDate); const mv = ms[g.id] ?? { label: '', date: g.targetDate };
    return (
      <div key={g.id} className="mb16" data-testid="goal">
        <div className="flex jc-b small ai-c"><span className="med">{g.title}</span><span className="flex ai-c g4"><span className="muted">{fmt(g)}</span><IconBtn label={'Edit ' + g.title} onClick={() => setM({ k: 'g', item: g })}><Pencil size={12} /></IconBtn><IconBtn label={'Delete ' + g.title} onClick={() => remove('goals', g.id, g.title)}><Trash2 size={12} /></IconBtn></span></div>
        <Bar pct={pctOf(g)} color={tint} />
        <div className="flex g8 wrap ai-c mt4 tiny muted"><Pill kind="outline"><CalendarClock size={10} />{g.period}</Pill><span>{fmtDate(g.startDate)} → {fmtDate(g.targetDate)}</span><b style={{ color: left < 14 && left >= 0 ? 'var(--rose)' : 'var(--ink2)' }}>{left < 0 ? `${-left} days past target` : left === 0 ? 'Due today' : `${left} days left`}</b><span className="grow" /><button className="btn ghost sm" onClick={() => bump(g)}><Plus size={12} />Log progress</button></div>
        <div className="mt4">{g.milestones.map((x, i) => <div key={i} className="row-line tiny" style={{ padding: '4px 0' }}><Check_ on={x.done} label={'Milestone ' + x.label} onChange={v => patch('goals', g.id, { milestones: g.milestones.map((y, j) => (j === i ? { ...y, done: v } : y)) })} /><span className="grow" style={{ textDecoration: x.done ? 'line-through' : undefined }}>{x.label}</span><span className="muted">{fmtShort(x.date)}</span><IconBtn label={'Delete milestone ' + x.label} onClick={() => patch('goals', g.id, { milestones: g.milestones.filter((_, j) => j !== i) })}><Trash2 size={11} /></IconBtn></div>)}
          <form className="flex g6 mt4" onSubmit={e => { e.preventDefault(); if (!mv.label.trim()) return; patch('goals', g.id, { milestones: [...g.milestones, { label: mv.label.trim(), date: mv.date, done: false }].sort((a, b) => a.date.localeCompare(b.date)) }); setMs(s => ({ ...s, [g.id]: { label: '', date: g.targetDate } })); done('Milestone added'); }}>
            <input className="input" style={{ height: 28, fontSize: 12 }} aria-label={'New milestone for ' + g.title} placeholder="Add a milestone" value={mv.label} onChange={e => setMs(s => ({ ...s, [g.id]: { ...mv, label: e.target.value } }))} /><input className="input" type="date" style={{ height: 28, fontSize: 12, width: 130 }} aria-label="Milestone date" value={mv.date} onChange={e => setMs(s => ({ ...s, [g.id]: { ...mv, date: e.target.value } }))} /><button className="btn sm">Add</button></form></div>
      </div>
    );
  };
  return (
    <div className="page">
      <PageHeader title="Goals & habits" chip={<MyChip />} sub="Habits with a cadence and a dated history; goals with a period, dates and milestones. Shared couple goals live in Our space." />
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="card"><div className="card-h"><span className="h3">Habits</span><button className="btn sm" onClick={() => setM({ k: 'h' })}><Plus size={12} />Add habit</button></div>
          {mineH.map(h => (
            <div key={h.id} className="mb16" data-testid="habit">
              <div className="flex ai-c g8 small"><span className="med grow">{h.title}</span><Pill kind="gold"><Repeat size={10} />{cadenceLabel[h.cadence]}</Pill><IconBtn label={'Edit ' + h.title} onClick={() => setM({ k: 'h', item: h })}><Pencil size={12} /></IconBtn><IconBtn label={'Delete ' + h.title} onClick={() => remove('habits', h.id, h.title)}><Trash2 size={12} /></IconBtn></div>
              <div className="tiny muted">Since {fmtDate(h.startDate)} · {h.streak} {h.cadence === 'daily' ? 'day' : h.cadence === 'weekly' ? 'week' : 'month'} streak</div>
              <div className="flex g4 wrap mt8 ai-c" data-testid="habit-history">{h.history.slice(-(h.cadence === 'daily' ? 14 : 12)).map((x, i, arr) => { const idx = h.history.length - arr.length + i; return <button key={x.date + i} title={fmtShort(x.date)} aria-label={`${h.title} ${x.date} ${x.done ? 'done' : 'missed'}`} aria-pressed={x.done} onClick={() => flip(h, idx)} style={{ width: 26, height: 26, borderRadius: 7, border: '1px solid var(--line2)', background: x.done ? 'var(--sage)' : 'var(--surface)', color: x.done ? '#fff' : 'var(--ink3)', fontSize: 9 }}>{new Date(x.date + 'T00:00:00').getDate()}</button>; })}
                <button className="btn sm" style={{ marginLeft: 6 }} onClick={() => logHabit(h)}>Log {h.cadence === 'daily' ? 'today' : h.cadence === 'weekly' ? 'this week' : 'this month'}</button></div>
              <div className="tiny muted mt4">Dates are shown on each square; click one to correct it.</div>
            </div>))}
          {!mineH.length && <Empty sub="No habits yet." />}</div>
        <div className="flex col g16">
          <div className="card"><div className="card-h"><span className="h3">Personal goals</span><span className="flex ai-c g8"><Vis v="private" /><button className="btn sm" onClick={() => setM({ k: 'g' })}><Plus size={12} />Add goal</button></span></div>{mine.map(g => goalCard(g, 'var(--thomas)'))}{!mine.length && <Empty sub="No personal goals yet." />}</div>
          <div className="card"><div className="card-h"><span className="h3">Shared with {short(partner)}</span><Vis v="shared" /></div>{shared.map(g => goalCard(g))}</div>
        </div>
      </div>
      {m?.k === 'h' && <FormModal open onClose={() => setM(null)} title={m.item ? 'Edit habit' : 'New habit'} fields={habitF} initial={{ title: '', cadence: 'daily', startDate: TODAY, ...(m.item ?? {}) } as Record<string, unknown>} onSave={v => { if (!String(v.title).trim()) return; const old = m.item as Habit | undefined; upsert('habits', { history: [], streak: 0, ...old, ...v, id: old?.id ?? uid('h'), owner: me } as Habit); done(old ? 'Habit updated' : 'Habit added'); }} onDelete={m.item ? () => remove('habits', (m.item as Habit).id, 'Habit') : undefined} />}
      {m?.k === 'g' && <FormModal open onClose={() => setM(null)} title={m.item ? 'Edit goal' : 'New goal'} fields={goalF()} initial={{ title: '', current: 0, target: 10, unit: '', owner: me, startDate: TODAY, targetDate: workspace.weddingDate, period: '', ...(m.item ?? {}) } as Record<string, unknown>} onSave={v => { if (!String(v.title).trim()) return; const old = m.item as Goal | undefined; upsert('goals', { milestones: [], ...old, ...v, current: Number(v.current) || 0, target: Number(v.target) || 1, id: old?.id ?? uid('gl'), visibility: v.owner === 'both' ? 'shared' : 'private' } as Goal); done(old ? 'Goal updated' : 'Goal added'); }} onDelete={m.item ? () => remove('goals', (m.item as Goal).id, 'Goal') : undefined} />}
    </div>
  );
}

export function Journal() {
  const { journal, upsert, remove, patch } = useStore(); const [t, setT] = useState(''); const [edit, setEdit] = useState<string | null>(null); const [et, setEt] = useState('');
  const mine = journal.filter(j => j.owner === me);
  return (
    <div className="page" style={{ maxWidth: 820 }}>
      <PageHeader title="Journal" chip={<MyChip />} sub={<span className="flex ai-c g6"><Lock size={13} />Only you · never shared with the AI</span>} />
      <div className="card mb16"><textarea className="textarea" rows={4} placeholder="What's on your mind today?" aria-label="Journal entry" value={t} onChange={e => setT(e.target.value)} /><div className="flex jc-b ai-c mt8"><span className="tiny muted flex ai-c g4"><Lock size={11} />Encrypted on your device in a real build</span><button className="btn primary" disabled={!t.trim()} onClick={() => { const id = uid('j'); upsert('journal', { id, owner: me, date: TODAY, text: t.trim() }, true); setT(''); done('Entry saved · only you can see it', () => remove('journal', id, undefined, true)); }}>Save entry</button></div></div>
      {mine.map(j => <div key={j.id} className="card mb12"><div className="flex jc-b ai-c mb8"><div className="eyebrow">{fmtDate(j.date)}</div><span className="flex g4"><IconBtn label="Edit entry" onClick={() => { setEdit(j.id); setEt(j.text); }}><Pencil size={12} /></IconBtn><IconBtn label="Delete entry" onClick={() => remove('journal', j.id, 'Entry')}><Trash2 size={12} /></IconBtn></span></div>
        {edit === j.id ? <><textarea className="textarea" rows={4} aria-label="Edit journal entry" value={et} onChange={e => setEt(e.target.value)} /><div className="flex jc-e g8 mt8"><button className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn primary" onClick={() => { patch('journal', j.id, { text: et }); setEdit(null); done('Entry updated'); }}>Save</button></div></> : <p style={{ fontSize: 15, lineHeight: 1.6 }}>{j.text}</p>}</div>)}
      {!mine.length && <Empty />}
    </div>
  );
}
