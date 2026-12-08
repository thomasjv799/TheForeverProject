import { useState } from 'react';
import { Lock, Check, Plus } from 'lucide-react';
import { grooming, functions, fmtShort, fmtDate, daysUntil, inr } from '@mock';
import { useStore } from '../store';
import { Bar, Empty, PageHeader, Pill, Vis } from '../components/ui';
import { done } from '../hooks';

const MyChip = () => <Pill kind="outline" style={{ marginBottom: 8 }}><Lock size={10} />My space · private to you</Pill>;
const statusKind: Record<string, string> = { idea: '', ordered: 'gold', fitting: 'gold', ready: 'sage' };

export function Grooming() {
  const mine = grooming.outfits.filter(o => o.owner === 'aarav');
  return (
    <div className="page">
      <PageHeader title="Grooming & prep" chip={<MyChip />} sub="Routines counted down to the functions, appointments, and your outfit for each." />
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', alignItems: 'start' }}>
        <div className="card"><div className="card-h"><span className="h3">Routines</span></div>{grooming.routines.filter(r => r.owner === 'aarav').map(r => <div key={r.title} className="row-line small"><span className="grow med">{r.title}</span><span className="muted">{r.when}</span></div>)}<div className="tiny muted mt8">Meera's routines are private to her.</div></div>
        <div className="card"><div className="card-h"><span className="h3">Appointments</span></div>{grooming.appointments.filter(a => a.owner === 'aarav').map(a => <div key={a.title} className="row-line small"><div className="grow"><div className="med">{a.title}</div><div className="tiny muted">{a.place}</div></div><div className="tr"><div>{fmtShort(a.date)}</div><div className="tiny muted">{a.time} · in {daysUntil(a.date)}d</div></div></div>)}</div>
      </div>
      <div className="h2 mt24 mb12">Outfit plan</div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(230px,1fr))' }}>{mine.map(o => { const f = functions.find(x => x.id === o.functionId)!; return <div key={o.functionId} className="card flat"><div style={{ height: 90, background: `linear-gradient(135deg, ${f.swatches[0]}, ${f.swatches[1]})` }} /><div style={{ padding: 14 }}><div className="flex jc-b ai-c"><b>{f.name}</b><Pill kind={statusKind[o.status]}>{o.status}</Pill></div><div className="small mt4">{o.outfit}</div><div className="tiny muted">{o.accessories}</div>{o.fitting && <div className="tiny mt8">Fitting {fmtDate(o.fitting)}</div>}</div></div>; })}</div>
    </div>
  );
}

export function Goals() {
  const { habits, toggleHabit, goals, bumpGoal } = useStore();
  const d = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const fmt = (g: typeof goals[number]) => g.unit === '₹' ? `${inr(g.current)} of ${inr(g.target)}` : `${g.current} of ${g.target} ${g.unit}`;
  const pctOf = (g: typeof goals[number]) => g.unit === 'kg' ? ((81.4 - g.current) / (81.4 - g.target)) * 100 : (g.current / g.target) * 100;
  const mine = goals.filter(g => g.owner === 'aarav'), shared = goals.filter(g => g.owner === 'both');
  return (
    <div className="page">
      <PageHeader title="Goals & habits" chip={<MyChip />} sub="Habit streaks and goals. Shared couple goals live in Our space." />
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="card"><div className="card-h"><span className="h3">Habits</span><span className="tiny muted">this week</span></div>
          {habits.filter(h => h.owner === 'aarav').map(h => <div key={h.id} className="row-line small" data-testid="habit"><div className="grow"><div className="med">{h.title}</div><div className="tiny muted">{h.streak}-day streak</div></div><div className="flex g4">{h.week.map((w, i) => <button key={i} aria-label={`${h.title} day ${i + 1}`} aria-pressed={w} onClick={() => toggleHabit(h.id, i)} style={{ width: 24, height: 24, borderRadius: 7, border: '1px solid var(--line2)', background: w ? 'var(--sage)' : 'var(--surface)', color: w ? '#fff' : 'var(--ink3)', fontSize: 10 }}>{w ? <Check size={11} /> : d[i]}</button>)}</div></div>)}</div>
        <div className="flex col g16">
          <div className="card"><div className="card-h"><span className="h3">Personal goals</span><Vis v="private" /></div>{mine.map(g => <div key={g.id} className="mb12"><div className="flex jc-b small"><span className="med">{g.title}</span><span className="muted">{fmt(g)}</span></div><Bar pct={pctOf(g)} color="var(--aarav)" /><div className="flex jc-b ai-c mt4"><span className="tiny muted">{g.milestones.join(' · ')}</span><button className="btn ghost sm" onClick={() => { bumpGoal(g.id); done('Progress logged'); }}><Plus size={12} />Log progress</button></div></div>)}</div>
          <div className="card"><div className="card-h"><span className="h3">Shared with Meera</span><Vis v="shared" /></div>{shared.map(g => <div key={g.id} className="mb12"><div className="flex jc-b small"><span className="med">{g.title}</span><span className="muted">{fmt(g)}</span></div><Bar pct={pctOf(g)} /></div>)}</div>
        </div>
      </div>
    </div>
  );
}

export function Journal() {
  const { journal, addJournal } = useStore(); const [t, setT] = useState('');
  const mine = journal.filter(j => j.owner === 'aarav');
  return (
    <div className="page" style={{ maxWidth: 820 }}>
      <PageHeader title="Journal" chip={<MyChip />} sub={<span className="flex ai-c g6"><Lock size={13} />Only you · never shared with the AI</span>} />
      <div className="card mb16"><textarea className="textarea" rows={4} placeholder="What's on your mind today?" aria-label="Journal entry" value={t} onChange={e => setT(e.target.value)} /><div className="flex jc-b ai-c mt8"><span className="tiny muted flex ai-c g4"><Lock size={11} />Encrypted on your device in a real build</span><button className="btn primary" disabled={!t.trim()} onClick={() => { addJournal(t.trim()); setT(''); done('Entry saved · only you can see it'); }}>Save entry</button></div></div>
      {mine.map(j => <div key={j.id} className="card mb12"><div className="eyebrow mb8">{fmtDate(j.date)}</div><p style={{ fontSize: 15, lineHeight: 1.6 }}>{j.text}</p></div>)}
      {!mine.length && <Empty />}
    </div>
  );
}
