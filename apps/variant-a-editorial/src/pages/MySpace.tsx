import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock, Plus } from 'lucide-react';
import { grooming, functions, goals, fmtDate, fmtShort, daysUntil, inr, member } from '@mock';
import { useStore, uid } from '../store';
import { Page, PageHead, Chip, Bar, Vis, ScrollHeading, Empty, Avatar } from '../components/ui';

export function Grooming() {
  const mine = grooming.routines.filter(r => r.owner === 'aarav');
  const ap = grooming.appointments.filter(a => a.owner === 'aarav');
  return (
    <Page>
      <PageHead eyebrow="My space · private to you" title="Grooming & prep" sub="Routines counted back from your functions, appointments, and what you are wearing when." />
      <section><ScrollHeading title="Routines" />
        <div className="rows">{mine.map(r => <div key={r.title} className="row"><span className="dotc" style={{ background: 'var(--aarav)' }} /><b className="grow">{r.title}</b><span className="small mute">{r.when}</span></div>)}</div>
        <p className="small mute" style={{ marginTop: 10 }}><Lock size={11} style={{ verticalAlign: -1 }} /> Meera's grooming plan is private to her. You can see only that she has {grooming.routines.filter(r => r.owner === 'meera').length} routines running.</p></section>
      <section><ScrollHeading title="Appointments" />
        <div className="rows">{ap.map(a => <div key={a.title + a.date} className="row"><div className="grow"><b>{a.title}</b><div className="small mute">{a.place}</div></div><span className="small">{fmtShort(a.date)} · {a.time}</span><Chip tone={daysUntil(a.date) <= 7 ? 'rose' : daysUntil(a.date) <= 14 ? 'gold' : 'sage'}>in {daysUntil(a.date)}d</Chip></div>)}</div></section>
      <section><ScrollHeading title="Outfit plan" />
        <div className="grid4">{grooming.outfits.map(o => { const f = functions.find(x => x.id === o.functionId)!; return (
          <div key={o.functionId} className="stack s"><div className="photo" style={{ aspectRatio: '4/5', background: f.swatches[0] }} /><div className="eyebrow" style={{ color: f.color }}>{f.name}</div><b>{o.outfit}</b><div className="small mute">{o.accessories}</div><div className="hstack"><Chip tone={o.status === 'ready' ? 'sage' : o.status === 'idea' ? '' : 'gold'}>{o.status}</Chip>{o.fitting && <span className="tiny mute">Fitting {fmtShort(o.fitting)}</span>}</div></div>); })}</div></section>
    </Page>
  );
}

export function Goals() {
  const { habits, goals: gs } = useStore();
  const mine = habits.filter(h => h.owner === 'aarav');
  const days = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  const fmt = (g: (typeof goals)[number], n: number) => g.unit === '₹' ? inr(n) : `${n} ${g.unit}`;
  const toggle = (hid: string, i: number) => useStore.setState(s => ({ habits: s.habits.map(h => h.id === hid ? { ...h, week: h.week.map((w, j) => j === i ? !w : w) } : h) }));
  const GoalRow = ({ g }: { g: (typeof goals)[number] }) => (
    <div className="row" style={{ alignItems: 'flex-start' }}><div className="grow stack s"><div className="hstack" style={{ justifyContent: 'space-between' }}><b>{g.title}</b><Vis v={g.visibility} /></div><Bar pct={(g.title.startsWith('Reach') ? ((81.4 - g.current) / (81.4 - g.target)) * 100 : (g.current / g.target) * 100)} tone="sage" /><div className="small mute">{fmt(g, g.current)} of {fmt(g, g.target)}{g.milestones.length > 0 && ` · ${g.milestones.join(' · ')}`}</div></div></div>
  );
  return (
    <Page>
      <PageHead eyebrow="My space · private to you" title="Goals & habits" sub="Small things done daily. Your private goals stay yours; couple goals live in Our space."><Link to="/journal" className="btn">Private journal</Link></PageHead>
      <section><ScrollHeading title="Habits" />
        <div className="rows">{mine.map(h => <div key={h.id} className="row"><b className="grow">{h.title}</b><div className="hstack" style={{ gap: 4 }}>{h.week.map((w, i) => <button key={i} aria-label={`${h.title} ${days[i]}`} aria-pressed={w} onClick={() => toggle(h.id, i)} style={{ width: 26, height: 26, borderRadius: '50%', border: '1px solid var(--line-strong)', background: w ? 'var(--sage)' : 'transparent', color: w ? '#fff' : 'var(--mute)', fontSize: 10 }}>{days[i]}</button>)}</div><Chip tone="gold">{h.streak} day streak</Chip></div>)}</div></section>
      <section className="grid2" style={{ gap: 48 }}>
        <div><ScrollHeading title="Personal goals" /><div className="rows">{gs.filter(g => g.owner === 'aarav').map(g => <GoalRow key={g.id} g={g} />)}</div></div>
        <div><ScrollHeading title="Couple goals · Our space" /><div className="rows">{gs.filter(g => g.owner === 'both').map(g => <GoalRow key={g.id} g={g} />)}</div></div>
      </section>
    </Page>
  );
}

export function Journal() {
  const { journal, say } = useStore();
  const [text, setText] = useState('');
  return (
    <Page>
      <PageHead eyebrow="My space · private to you" title="Private journal" sub="Never shown to Meera and never sent to the AI assistant."><Vis v="private" /></PageHead>
      <div className="split">
        <section><ScrollHeading title="New entry" />
          <textarea className="textarea" style={{ minHeight: 220, fontFamily: 'var(--font-display)', fontSize: 18, lineHeight: 1.6 }} aria-label="Journal entry" placeholder="What is on your mind today?" value={text} onChange={e => setText(e.target.value)} />
          <div className="hstack" style={{ marginTop: 10, justifyContent: 'space-between' }}><span className="small mute">{text.trim() ? text.trim().split(/\s+/).length : 0} words</span><button className="btn primary" disabled={!text.trim()} onClick={() => { useStore.setState(s => ({ journal: [{ id: uid('j'), owner: 'aarav', date: '2026-12-08', text: text.trim() }, ...s.journal] })); setText(''); say('Entry saved privately'); }}>Save entry</button></div></section>
        <section><ScrollHeading title="Earlier" />
          <div className="rows">{journal.map(j => <div key={j.id} className="row" style={{ alignItems: 'flex-start' }}><div className="stack s"><span className="eyebrow">{fmtDate(j.date)}</span><p style={{ fontFamily: 'var(--font-display)', lineHeight: 1.55 }}>{j.text}</p></div></div>)}{journal.length === 0 && <Empty title="No entries yet" text="Write your first private note." />}</div></section>
      </div>
    </Page>
  );
}
