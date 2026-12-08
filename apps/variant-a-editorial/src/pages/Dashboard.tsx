import { useRef, useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion, useScroll, useTransform, useReducedMotion } from 'motion/react';
import { Plus, Flame, Bell } from 'lucide-react';
import { workspace, functions, readiness, guestSummary, challenge, upcomingPayments, daysUntil, fmtDate, fmtShort, inr, lakh, member, urgency } from '@mock';
import { useStore } from '../store';
import { Page, ScrollHeading, Ring, Bar, Avatar, Chip, InView, Item } from '../components/ui';
import { MonthCalendar, EventEditor, newEvent, TaskRow, dateHuman, fnOf, whoNames } from '../components/shared';
import { daysToWedding, nextFunction, eventTone, toneColor, catTotals } from '../lib';

function Hero() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const scale = useTransform(scrollYProgress, [0, 1], [1, reduce ? 1 : 0.62]);
  const y = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 36]);
  const op = useTransform(scrollYProgress, [0, 0.9], [1, reduce ? 1 : 0.35]);
  const n = nextFunction();
  const days = daysToWedding();
  return (
    <div ref={ref} className="hero">
      <div className="stack" style={{ gap: 14 }}>
        <div className="eyebrow">Aarav &amp; Meera · {workspace.city}</div>
        <motion.h1 style={{ scale, y, opacity: op }} data-testid="countdown">{days} days <span>to forever</span></motion.h1>
        <div className="mute" style={{ fontSize: 16 }}>{dateHuman(workspace.weddingDate)} · Wedding at Rambagh Palace</div>
      </div>
      <div className="stack" style={{ alignItems: 'flex-start' }}>
        <Chip tone="gold"><span className="dotc" style={{ background: 'var(--ok)' }} />Next: {n.name} in {daysUntil(n.date)} days · {fmtDate(n.date)}</Chip>
        <Link className="btn" to="/events">View all {functions.length} functions</Link>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { events, tasks, categories, challengeToday, waterMl, activity, paidPayments } = useStore();
  const set = useStore(s => s.set);
  const [selected, setSelected] = useState(workspace.today);
  const [editing, setEditing] = useState<string | null>(null);
  const dayEvents = events.filter(e => e.date === selected);
  const upcoming = useMemo(() => events.filter(e => daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3), [events]);
  const week = tasks.filter(t => (t.status !== 'done' && daysUntil(t.due) <= 7) || (t.status === 'done' && daysUntil(t.due) >= -7 && daysUntil(t.due) <= 7)).sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'));
  const mine = week.filter(t => t.owners.length === 1 && t.owners[0] === 'aarav');
  const hers = week.filter(t => t.owners.length === 1 && t.owners[0] === 'meera');
  const shared = week.filter(t => t.owners.includes('aarav') && t.owners.includes('meera'));
  const budgetTotal = categories.reduce((s, c) => s + c.budget, 0);
  const tot = categories.map(catTotals);
  const allotted = tot.reduce((s, c) => s + c.allotted, 0), spent = tot.reduce((s, c) => s + c.spent, 0);
  const due30 = upcomingPayments.filter(p => !paidPayments[p.id] && daysUntil(p.due) <= 30).reduce((s, p) => s + p.amount, 0);
  const doneToday = Object.values(challengeToday).filter(Boolean).length + (waterMl >= challenge.waterTargetMl ? 1 : 0);
  const ready = functions.filter(f => f.status === 'upcoming');
  const col = (title: string, list: typeof tasks, who: string) => (
    <div>
      <div className="hstack" style={{ justifyContent: 'space-between', marginBottom: 4 }}><b>{title}</b><span className="tiny mute">{list.filter(t => t.status !== 'done').length} open</span></div>
      <div className="rows">{list.length ? list.map(t => <TaskRow key={t.id} t={t} showOwner={who === 'shared'} />) : <div className="small mute" style={{ padding: '14px 4px' }}>Nothing due this week.</div>}</div>
    </div>
  );
  return (
    <Page>
      <Hero />

      <section aria-labelledby="cal-h">
        <ScrollHeading title={<span id="cal-h">Calendar</span>} aside={<button className="btn sm" onClick={() => { setEditing('new'); }}><Plus size={14} /> Event</button>} />
        <MonthCalendar selected={selected} onSelect={d => { setSelected(d); setEditing(null); }} events={events} />
        <div style={{ marginTop: 24 }} data-testid="day-panel">
          <div className="hstack" style={{ justifyContent: 'space-between' }}><h3 className="h2" style={{ fontSize: 20 }}>{dateHuman(selected)}</h3><button className="btn sm" onClick={() => setEditing('new')}><Plus size={14} /> Event</button></div>
          <div className="rows" style={{ marginTop: 6 }}>
            {editing === 'new' && <EventEditor event={newEvent(selected)} onClose={() => setEditing(null)} />}
            {dayEvents.length === 0 && editing !== 'new' && <div className="mute" style={{ padding: '18px 4px' }}>Nothing planned for this day.</div>}
            {dayEvents.map(e => editing === e.id ? <EventEditor key={e.id} event={e} onClose={() => setEditing(null)} /> : (
              <button key={e.id} type="button" className="row click" style={{ background: 'none', border: 0, borderBottom: '1px solid var(--line)', textAlign: 'left', width: '100%' }} onClick={() => setEditing(e.id)} data-testid="day-event">
                <span style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, background: toneColor[eventTone(e)] }} />
                <div className="grow"><div style={{ fontWeight: 500 }}>{e.title}</div><div className="small mute">{[e.time, e.place].filter(Boolean).join(' · ') || 'All day'}</div></div>
                <span className="small mute">{whoNames(e.who)}</span>
              </button>
            ))}
          </div>
        </div>
        <div style={{ marginTop: 28 }}>
          <div className="eyebrow" style={{ marginBottom: 4 }}>Up next</div>
          <div className="rows">{upcoming.map(e => (
            <div key={e.id} className="row"><span className="dotc" style={{ background: toneColor[eventTone(e)] }} /><span className="grow" style={{ fontWeight: 500 }}>{e.title}</span><span className="small mute">{fmtShort(e.date)}</span><Chip tone={e.functionId ? 'plum' : urgency(e.date) === 'now' ? 'rose' : urgency(e.date) === 'soon' ? 'gold' : 'sage'}>{daysUntil(e.date) === 0 ? 'Today' : `in ${daysUntil(e.date)}d`}</Chip></div>
          ))}</div>
        </div>
      </section>

      <section>
        <ScrollHeading title="This week" aside={<Link to="/tasks" className="small mute">All tasks →</Link>} />
        <div className="cols c3">{col('Mine · Aarav', mine, 'mine')}{col("Meera's", hers, 'hers')}{col('Shared', shared, 'shared')}</div>
      </section>

      <section>
        <ScrollHeading title="Where we stand" />
        <div className="grid2" style={{ gap: 48, alignItems: 'center' }}>
          <div className="hstack" style={{ gap: 28, flexWrap: 'nowrap' }}>
            <Ring pct={readiness.overall} size={132} stroke={11} />
            <div className="stack grow" style={{ gap: 10 }}>
              <div className="small mute">Readiness · +{readiness.change}% this week</div>
              {readiness.modules.map(m => <div key={m.label} className="stack s"><div className="hstack small" style={{ justifyContent: 'space-between' }}><span>{m.label}</span><span className="mute">{m.pct}%</span></div><Bar pct={m.pct} tone={m.pct > 70 ? 'sage' : m.pct < 35 ? '' : 'gold'} /></div>)}
            </div>
          </div>
          <div className="stack">
            <div className="eyebrow">By function</div>
            {ready.map(f => <div key={f.id} className="hstack" style={{ flexWrap: 'nowrap' }}><span style={{ width: 84 }}>{f.name}</span><div className="grow"><Bar pct={f.readiness} tone="sage" /></div><span className="small mute num" style={{ width: 36, textAlign: 'right' }}>{f.readiness}%</span></div>)}
          </div>
        </div>
      </section>

      <section className="grid3" style={{ gap: 0 }}>
        <div style={{ paddingRight: 28 }} className="stack">
          <div className="hstack" style={{ justifyContent: 'space-between' }}><h3 className="h3">Budget</h3><Link to="/budget" className="small mute">Open sheet →</Link></div>
          <div className="stat"><b>{inr(budgetTotal)}</b><span>total budget</span></div>
          <div className="bar-seg" aria-label="spent and allotted"><i style={{ width: `${(spent / budgetTotal) * 100}%`, background: 'var(--sage)' }} /><i style={{ width: `${((allotted - spent) / budgetTotal) * 100}%`, background: 'var(--gold)' }} /></div>
          <div className="hstack small mute" style={{ gap: 14 }}><span><span className="dotc" style={{ background: 'var(--sage)' }} /> Spent {inr(spent)}</span><span><span className="dotc" style={{ background: 'var(--gold)' }} /> Allotted {inr(allotted)}</span></div>
          <Chip tone="rose">{inr(due30)} due in the next 30 days</Chip>
        </div>
        <div className="stack divider-v" style={{ padding: '0 28px' }}>
          <div className="hstack" style={{ justifyContent: 'space-between' }}><h3 className="h3">Guests</h3><Link to="/guests" className="small mute">Open list →</Link></div>
          <div className="stat"><b>{guestSummary.invited}</b><span>invited · {guestSummary.confirmed} confirmed · {guestSummary.pending} pending</span></div>
          {ready.slice(0, 5).map(f => <div key={f.id} className="hstack small" style={{ flexWrap: 'nowrap' }}><span style={{ width: 70 }}>{f.name}</span><div className="grow"><Bar pct={(f.confirmed / f.invited) * 100} tone="sage" /></div><span className="mute num">{f.confirmed}/{f.invited}</span></div>)}
        </div>
        <div className="stack divider-v" style={{ paddingLeft: 28 }}>
          <div className="hstack" style={{ justifyContent: 'space-between' }}><h3 className="h3">Forever Challenge</h3><Link to="/challenge" className="small mute">Check in →</Link></div>
          <div className="hstack" style={{ gap: 24, flexWrap: 'nowrap' }}>
            <div className="stack s" style={{ alignItems: 'center' }}><Ring pct={(doneToday / challenge.rules.length) * 100} size={76} stroke={7} color="var(--aarav)" label={`${doneToday}/${challenge.rules.length}`} /><span className="small"><Avatar id="aarav" size="sm" /> Aarav</span></div>
            <div className="stack s" style={{ alignItems: 'center' }}><Ring pct={100} size={76} stroke={7} color="var(--meera)" label={`${challenge.partnerSummary.done}/${challenge.partnerSummary.total}`} /><span className="small"><Avatar id="meera" size="sm" /> Meera</span></div>
          </div>
          <div className="small mute">Day {challenge.day} of {challenge.length} · <Flame size={12} style={{ verticalAlign: -1, color: 'var(--rose)' }} /> joint streak {challenge.streak}. Meera's details stay private; you see status only.</div>
        </div>
      </section>

      <section className="grid2" style={{ gap: 48 }}>
        <div>
          <ScrollHeading title="Activity" />
          <div className="rows">{activity.map((a, i) => <div key={i} className="row"><Avatar id={a.by} size="sm" /><span className="grow small"><b>{member(a.by)?.short}</b> {a.text}</span><span className="tiny mute">{a.ago}</span></div>)}</div>
        </div>
        <div>
          <ScrollHeading title="Quick add" />
          <div className="hstack">{['Task', 'Expense', 'Guest', 'Note', 'Memory'].map(k => <button key={k} className="btn" onClick={() => { sessionStorage.setItem('quickKind', k); window.dispatchEvent(new Event('quickkind')); set({ quickOpen: true }); }}><Plus size={14} /> {k}</button>)}</div>
        </div>
      </section>
    </Page>
  );
}
