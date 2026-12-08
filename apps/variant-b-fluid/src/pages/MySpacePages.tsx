import { useState } from 'react';
import { Flame, Lock, Plus, Minus } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, VisChip, toast, Avatar, CountUp } from '../ui';
import { useStore, newId } from '../store';
import { Chip, fnName, fnColor, pctOf } from '../components';

const addDays = (iso: string, n: number) => { const [y, m, d] = iso.split('-').map(Number); const x = new Date(y, m - 1, d + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

export function GroomingPage() {
  const g = M.grooming; const [st, setSt] = useState<Record<number, M.OutfitPlan['status']>>({});
  const order: M.OutfitPlan['status'][] = ['idea', 'ordered', 'fitting', 'ready'];
  return (
    <Page title="Grooming" eyebrow="My space · private" testId="grooming-page" sub="Routines count down to your functions. Meera sees none of this.">
      <GroupTitle>Countdown routines</GroupTitle>
      <Group testId="routines">{g.routines.map((r, i) => {
        const mm = /(\d+) days before (\w+)/.exec(r.when); const f = mm && M.functions.find(x => x.name === mm[2]); const date = f && mm ? addDays(f.date, -Number(mm[1])) : null; const left = date ? M.daysUntil(date) : null;
        return <Row key={i}><span className="dot" style={{ background: 'var(--aarav)', width: 12, height: 12 }} /><div className="grow"><div className="t">{r.title}</div><div className="s">{r.when}{date ? ` · ${M.fmtShort(date)}` : ''}</div></div><Chip tone={left !== null && left <= 14 ? 'rose' : undefined}>{left !== null ? `in ${left} days` : 'Weekly'}</Chip></Row>; })}</Group>
      <GroupTitle>Appointments</GroupTitle>
      <Group>{g.appointments.map((a, i) => <Row key={i}><div style={{ width: 52 }}><div className="tiny" style={{ fontWeight: 700, color: 'var(--aarav)' }}>{M.fmtShort(a.date).split(' ').slice(0, 1)}</div><div className="num" style={{ fontSize: 18 }}>{M.fmtShort(a.date).split(' ').slice(1).join(' ')}</div></div><div className="grow"><div className="t">{a.title}</div><div className="s">{a.time} · {a.place}</div></div></Row>)}</Group>
      <GroupTitle>Outfit plan</GroupTitle>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(250px,1fr))' }} data-testid="outfits">{g.outfits.map((o, i) => { const s = st[i] ?? o.status; return (
        <div key={i} className="card" style={{ overflow: 'hidden', paddingTop: 0 }}><div style={{ margin: '0 -18px 12px', height: 90, background: `linear-gradient(135deg, ${fnColor(o.functionId)}, ${fnColor(o.functionId)}88)`, color: '#fff', display: 'flex', alignItems: 'flex-end', padding: 12, fontWeight: 700, fontSize: 18 }}>{fnName(o.functionId)}</div>
          <div style={{ fontWeight: 600 }}>{o.outfit}</div><div className="sub">{o.accessories}</div>{o.fitting && <div className="tiny" style={{ marginTop: 4 }}>Fitting {M.fmtShort(o.fitting)}</div>}
          <button className="chip press" style={{ marginTop: 10, background: s === 'ready' ? 'var(--sage-t)' : undefined, color: s === 'ready' ? 'var(--sage)' : undefined }} aria-label={`Status ${s}, tap to advance`} onClick={() => setSt({ ...st, [i]: order[(order.indexOf(s) + 1) % 4] })}>{s}</button></div>); })}</div>
    </Page>
  );
}

export function GoalsPage({ journalFirst }: { journalFirst?: boolean }) {
  const [tab, setTab] = useState<'goals' | 'journal'>(journalFirst ? 'journal' : 'goals');
  const { habits, goals, journal, set } = useStore(); const [text, setText] = useState('');
  const toggleDay = (hid: string, d: number) => set({ habits: habits.map(h => (h.id === hid ? { ...h, week: h.week.map((v, i) => (i === d ? !v : v)), streak: h.streak + (h.week[d] ? -1 : 1) } : h)) });
  const bump = (id: string, by: number) => set({ goals: goals.map(g => (g.id === id ? { ...g, current: Math.max(0, +(g.current + by).toFixed(1)) } : g)) });
  const GoalRow = (g: M.Goal) => { const step = g.unit === '₹' ? 10000 : g.unit === 'kg' ? -0.5 : 1; const pct = g.unit === 'kg' ? 60 : pctOf(g.current, g.target); return (
    <Row key={g.id} style={{ alignItems: 'flex-start' }}><div className="grow"><div className="hstack"><span className="t grow">{g.title}</span><VisChip v={g.visibility} /></div><div className="bar" style={{ margin: '8px 0 4px' }}><i style={{ width: pct + '%', background: g.owner === 'both' ? 'var(--sage)' : 'var(--aarav)' }} /></div><div className="s">{g.unit === '₹' ? `${M.inr(g.current)} of ${M.inr(g.target)}` : `${g.current} of ${g.target} ${g.unit}`}</div>{g.milestones.length > 0 && <div className="hstack wrap" style={{ marginTop: 4 }}>{g.milestones.map(m => <Chip key={m} tone={m.includes('✓') ? 'sage' : undefined}>{m}</Chip>)}</div>}</div>
      <div className="hstack" style={{ gap: 4 }}><button className="iconbtn press" aria-label="Decrease" onClick={() => bump(g.id, -step)}><Minus size={14} /></button><button className="iconbtn press" aria-label="Increase" onClick={() => bump(g.id, step)}><Plus size={14} /></button></div></Row>); };
  return (
    <Page title={tab === 'journal' ? 'Journal' : 'Goals & habits'} eyebrow="My space · private" testId="goals-page" right={<Segmented value={tab} onChange={setTab} testId="goals-tabs" options={[{ value: 'goals', label: 'Habits & goals' }, { value: 'journal', label: 'Journal' }]} />}>
      {tab === 'goals' ? (
        <>
          <GroupTitle>Habits</GroupTitle>
          <Group testId="habits">{habits.map(h => <Row key={h.id}><div className="grow"><div className="t">{h.title}</div><div className="s hstack" style={{ gap: 3 }}><Flame size={13} color="var(--rose)" /> {h.streak} day streak</div></div><div className="hstack" style={{ gap: 5 }}>{h.week.map((v, i) => <button key={i} className="press" aria-label={`Day ${i + 1}`} onClick={() => toggleDay(h.id, i)} style={{ width: 18, height: 18, borderRadius: '50%', background: v ? 'var(--aarav)' : 'var(--fill)', outline: i === 6 ? '2px solid var(--rose-t)' : 'none' }} />)}</div></Row>)}</Group>
          <GroupTitle>My goals · private</GroupTitle><Group>{goals.filter(g => g.owner === 'aarav').map(GoalRow)}</Group>
          <GroupTitle>Shared with Meera</GroupTitle><Group>{goals.filter(g => g.owner === 'both').map(GoalRow)}</Group>
        </>
      ) : (
        <>
          <div className="card hstack" style={{ marginBottom: 14, background: 'var(--aarav)', color: '#fff' }}><Lock size={18} /><span>Your journal is private. Not even a summary is shared.</span></div>
          <div className="card stack" style={{ gap: 10 }}><textarea className="field" data-testid="journal-text" placeholder="How was today?" value={text} onChange={e => setText(e.target.value)} /><button className="btn press" style={{ alignSelf: 'flex-end' }} disabled={!text.trim()} data-testid="journal-save" onClick={() => { set({ journal: [{ id: newId('j'), owner: 'aarav', date: M.workspace.today, text: text.trim() }, ...journal] }); setText(''); toast('Saved privately'); }}>Save entry</button></div>
          <GroupTitle>Entries</GroupTitle>
          <div className="stack" style={{ gap: 10 }}>{journal.map(j => <div key={j.id} className="card"><div className="tiny" style={{ fontWeight: 600 }}>{M.fmtDate(j.date)}</div><p style={{ marginTop: 4 }}>{j.text}</p></div>)}</div>
        </>
      )}
    </Page>
  );
}
