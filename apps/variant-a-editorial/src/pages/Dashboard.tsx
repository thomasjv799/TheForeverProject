import { useEffect, useRef, useState, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { isFunctionRow } from '@data/calendarApi';
import { motion, useScroll, useTransform, useReducedMotion } from 'motion/react';
import { Plus, Flame } from 'lucide-react';
import { readiness as mockReadiness, guestSummary as mockSummary, challenge, daysUntil, todayISO, fmtDate, fmtShort, inr, urgency } from '@mock';
import { usesApi } from '../data/source';
import { Needs } from '../components/Needs';
import { useSlices } from '../loads';
import { useStore, useDuePayments, mayRead } from '../store';
import { quickKinds } from '../components/Layout';
import { Page, ScrollHeading, Ring, Bar, Avatar, Chip, KasavuRule, Arch, Lily } from '../components/ui';
import { MonthCalendar, EventEditor, newEvent, TaskRow, dateHuman, whoNames, useFunctions, useMyFunctions, ActivityRow } from '../components/shared';
import { clock12, nextFunction, eventTone, toneColor, catTotals } from '../lib';
import { useCouple, useIsPartner, possessive } from '../people';

const nextIn = (d: number) => d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`;
const pad = (n: number) => String(n).padStart(2, '0');

/** Ticking countdown to The wedding, using the real clock. After the date: "Married · N days ago".
 * Without a date (none marked, or not fixed yet): a prompt to set it. */
export function Countdown() {
  const at = useStore(s => s.workspace.weddingDateTime);
  const WEDDING_MS = at ? Date.parse(at) : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const isPartner = useIsPartner();
  if (WEDDING_MS === null) return !isPartner ? <div className="display" data-testid="countdown" style={{ fontSize: 'clamp(36px, 6vw, 64px)' }}>The date isn't set yet</div> : <div className="display" data-testid="countdown" style={{ fontSize: 'clamp(36px, 6vw, 64px)' }}><Link to="/events">Set your wedding date</Link></div>;
  const diff = WEDDING_MS - now;
  if (diff <= 0) {
    const ago = Math.floor(-diff / 864e5);
    return <div className="display" data-testid="countdown" style={{ fontSize: 'clamp(44px, 8vw, 96px)' }}>Married <span className="gold">·</span> {ago} {ago === 1 ? 'day' : 'days'} ago</div>;
  }
  const s = Math.floor(diff / 1000);
  const parts: [string, string, string][] = [
    ['days', String(Math.floor(s / 86400)), 'days'],
    ['hours', pad(Math.floor((s % 86400) / 3600)), 'hours'],
    ['minutes', pad(Math.floor((s % 3600) / 60)), 'minutes'],
    ['seconds', pad(s % 60), 'seconds'],
  ];
  return (
    <div className="countdown" data-testid="countdown" role="timer" aria-label={`${parts[0][1]} days, ${parts[1][1]} hours, ${parts[2][1]} minutes, ${parts[3][1]} seconds to the wedding`}>
      {parts.map(([k, v, l], i) => (
        <span key={k} style={{ display: 'contents' }}>
          {i > 0 && <span className="sep" aria-hidden>:</span>}
          <span className="u"><span className="n" data-unit={k}>{v}</span><span className="l">{l}</span></span>
        </span>
      ))}
    </div>
  );
}

function Hero() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const scale = useTransform(scrollYProgress, [0, 1], [1, reduce ? 1 : 0.7]);
  const y = useTransform(scrollYProgress, [0, 1], [0, reduce ? 0 : 30]);
  const op = useTransform(scrollYProgress, [0, 0.9], [1, reduce ? 1 : 0.4]);
  const workspace = useStore(s => s.workspace);
  const functions = useMyFunctions();
  const isPartner = useIsPartner();
  const n = nextFunction(functions);
  const wedding = functions.find(f => f.id === workspace.weddingFunctionId);
  const { names } = useCouple();
  const { ready } = useSlices(['functions']);
  return (
    <div ref={ref} className="hero">
      <div className="eyebrow">{[names, workspace.place].filter(Boolean).join(' · ')}</div>
      <motion.div style={{ scale, y, opacity: op }}><Countdown /></motion.div>
      <div className="mute" style={{ fontSize: 18 }} data-testid="wedding-line">{[workspace.weddingDate ? dateHuman(workspace.weddingDate) : wedding && `${wedding.name}: date not fixed yet`, wedding?.venue].filter(Boolean).join(' · ') || (!isPartner ? '' : ready || !workspace.weddingFunctionId ? 'Mark one of your functions as The wedding in Events' : 'Loading…')}</div>
      <KasavuRule style={{ width: 'min(360px, 70%)' }} />
      <div className="hstack" style={{ justifyContent: 'center' }}>
        {n && <Chip tone="gold"><span className="dotc" style={{ background: 'var(--ok)' }} />Next: {n.name} {nextIn(daysUntil(n.date))} · {fmtDate(n.date)}</Chip>}
        <Link className="btn" to="/events">View all {ready && `${functions.length} `}functions</Link>
      </div>
    </div>
  );
}

/** How far along the plan is. Api mode counts the workspace's own tasks, guests and vendors, leaving out what has nothing
 * to count yet (#46); there is no week-on-week change, as the API keeps no history. Mock mode shows the sample's figures. */
function Readiness({ guests }: { guests: typeof NO_GUESTS }) {
  const tasks = useStore(s => s.tasks); const vendors = useStore(s => s.vendors);
  const looking = vendors.filter(v => v.status !== 'rejected');
  const categories = new Set(looking.map(v => v.category)), booked = new Set(looking.filter(v => v.status === 'booked').map(v => v.category));
  const done = tasks.filter(t => t.status === 'done').length;
  const share = (n: number, of: number) => Math.floor((100 * n) / of);
  const overall = !usesApi ? mockReadiness.overall : tasks.length ? share(done, tasks.length) : null;
  const rows = !usesApi ? mockReadiness.modules.map(m => ({ ...m, text: `${m.pct}%` })) : [
    { label: 'Guests replied', n: guests.invited - guests.pending, of: guests.invited },
    { label: 'Vendor types booked', n: booked.size, of: categories.size },
  ].filter(m => m.of > 0).map(m => ({ label: m.label, pct: share(m.n, m.of), text: `${m.n} of ${m.of}` }));
  if (overall === null && !rows.length) return <p className="mute" data-testid="readiness" style={{ margin: 0 }}>Nothing to measure yet. Add tasks, guests or vendors and your progress shows here.</p>;
  return (
    <div className="hstack" style={{ gap: 32, flexWrap: 'nowrap' }} data-testid="readiness">
      {overall !== null && <Ring pct={overall} size={148} stroke={12} />}
      <div className="stack grow" style={{ gap: 12 }}>
        {!usesApi ? <div className="small mute">Readiness · +{mockReadiness.change}% this week</div> : overall !== null && <div className="small mute">{done} of {tasks.length} {tasks.length === 1 ? 'task' : 'tasks'} done</div>}
        {rows.map(m => <div key={m.label} className="stack s"><div className="hstack small" style={{ justifyContent: 'space-between' }}><span>{m.label}</span><span className="mute">{m.text}</span></div><Bar pct={m.pct} tone={m.pct > 70 ? 'sage' : m.pct < 35 ? 'rose' : 'gold'} /></div>)}
      </div>
    </div>
  );
}

const NO_GUESTS = { invited: 0, confirmed: 0, declined: 0, pending: 0, bySide: { bride: 0, groom: 0, friends: 0 }, outOfTown: 0 };

export default function Dashboard() {
  const { events, tasks, categories, chal, activity, guests, budgetTargets, budgetTotals } = useStore();
  const set = useStore(s => s.set);
  const nav = useNavigate();
  const [selected, setSelected] = useState(todayISO);
  const [editing, setEditing] = useState<string | null>(null);
  const dayEvents = events.filter(e => e.date === selected);
  const upcoming = useMemo(() => events.filter(e => daysUntil(e.date) >= 0).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3), [events]);
  const week = tasks.filter(t => (t.status !== 'done' && daysUntil(t.due) <= 7) || (t.status === 'done' && daysUntil(t.due) >= -7 && daysUntil(t.due) <= 7)).sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done'));
  const c = useCouple();
  const me = c.viewer, other = c.partner?.id;
  const mine = week.filter(t => t.owners.length === 1 && t.owners[0] === me);
  const hers = week.filter(t => t.owners.length === 1 && !!other && t.owners[0] === other);
  // Everything else either partner has a hand in, and tasks nobody owns yet (#57).
  // Someone who isn't a Partner gets every other task they may see.
  const isPartner = useIsPartner();
  const shared = week.filter(t => !mine.includes(t) && !hers.includes(t) && (!isPartner || !t.owners.length || t.owners.includes(me) || (!!other && t.owners.includes(other))));
  const partnerStatus = useStore(s => s.partnerStatus);
  // The other partner's challenge as status only: the server's numbers in api mode, the mock's otherwise.
  const theirs = usesApi ? partnerStatus?.challenge : challenge.partnerSummary;
  const theirDone = usesApi ? partnerStatus?.challenge?.doneToday ?? 0 : challenge.partnerSummary.done;
  const theirTotal = usesApi ? partnerStatus?.challenge?.totalToday ?? 0 : challenge.partnerSummary.total;
  // Api mode shows the server's figures; mock mode adds up the sheet.
  const tot = categories.map(catTotals);
  const budgetTotal = budgetTotals?.planned.combined ?? categories.reduce((s, c) => s + c.budget, 0);
  const allotted = budgetTotals?.sheet.committed ?? tot.reduce((s, c) => s + c.allotted, 0);
  const spent = budgetTotals?.sheet.spent ?? tot.reduce((s, c) => s + c.spent, 0);
  const target = budgetTargets.combined;
  const duePayments = useDuePayments();
  const due30 = duePayments.list.filter(p => !p.paid && daysUntil(p.due) <= 30).reduce((s, p) => s + p.amount, 0);
  const todayLog = chal.log.find(d => d.date === todayISO());
  const doneToday = todayLog ? chal.rules.filter(r => r.kind === 'water' ? todayLog.waterMl >= challenge.waterTargetMl : todayLog.done[r.id]).length : 0;
  const ready = useMyFunctions().filter(f => f.status === 'upcoming');
  const guestFns = useFunctions().filter(f => f.guestEvent && f.status === 'upcoming');
  const loaded = useStore(s => s.guestSummary);
  // Api mode shows the server's numbers only.
  const guestSummary = usesApi ? { ...NO_GUESTS, ...loaded, bySide: { ...NO_GUESTS.bySide, ...loaded?.bySide } } : mockSummary;
  const headcount = guests.reduce((a, g) => a + g.headcount, 0);
  const col = (title: string, list: typeof tasks, who: string) => (
    <div>
      <div className="hstack" style={{ justifyContent: 'space-between', marginBottom: 4 }}><b style={{ fontSize: 17 }}>{title}</b><span className="tiny mute">{list.filter(t => t.status !== 'done').length} open</span></div>
      <div className="rows">{list.length ? list.map(t => <TaskRow key={t.id} t={t} showOwner={who === 'shared'} />) : <div className="small mute" style={{ padding: '16px 4px' }}>Nothing due this week.</div>}</div>
    </div>
  );
  return (
    <Page>
      <Hero />

      <section aria-labelledby="cal-h">
        <ScrollHeading title={<span id="cal-h">Calendar</span>} aside={isPartner && <button className="btn sm" onClick={() => { setEditing('new'); }}><Plus size={15} /> Event</button>} />
        <Needs slices={['events']}><MonthCalendar selected={selected} onSelect={d => { setSelected(d); setEditing(null); }} events={events} />
        <div style={{ marginTop: 28 }} data-testid="day-panel">
          <div className="hstack" style={{ justifyContent: 'space-between' }}><h3 className="h2" style={{ fontSize: 24 }}>{dateHuman(selected)}</h3>{isPartner && <button className="btn sm" onClick={() => setEditing('new')}><Plus size={15} /> Event</button>}</div>
          <div className="rows" style={{ marginTop: 6 }}>
            {editing === 'new' && <EventEditor event={newEvent(selected)} onClose={() => setEditing(null)} />}
            {dayEvents.length === 0 && editing !== 'new' && <div className="mute" style={{ padding: '20px 4px' }}>Nothing planned for this day.</div>}
            {dayEvents.map(e => editing === e.id ? <EventEditor key={e.id} event={e} onClose={() => setEditing(null)} /> : (
              <button key={e.id} type="button" className="row click" style={{ background: 'none', border: 0, borderBottom: '1px solid var(--line)', textAlign: 'left', width: '100%' }} onClick={() => isFunctionRow(e) ? nav(`/events/${e.id}`) : isPartner && setEditing(e.id)} data-testid="day-event">
                <span style={{ width: 4, alignSelf: 'stretch', borderRadius: 2, background: toneColor[eventTone(e)] }} />
                <div className="grow"><div style={{ fontWeight: 500, fontSize: 17 }}>{e.title}</div><div className="small mute">{[clock12(e.time ?? ''), e.place].filter(Boolean).join(' · ') || 'All day'}</div></div>
                <span className="small mute">{whoNames(e.who)}</span>
              </button>
            ))}
          </div>
        </div>
        <div style={{ marginTop: 32 }}>
          <div className="eyebrow" style={{ marginBottom: 4 }}>Up next</div>
          <div className="rows">{upcoming.map(e => (
            <div key={e.id} className="row"><span className="dotc" style={{ background: toneColor[eventTone(e)] }} /><span className="grow" style={{ fontWeight: 500, fontSize: 17 }}>{e.title}</span><span className="small mute">{fmtShort(e.date)}</span><Chip tone={e.functionId ? 'plum' : urgency(e.date) === 'now' ? 'rose' : urgency(e.date) === 'soon' ? 'gold' : 'sage'}>{daysUntil(e.date) === 0 ? 'Today' : `in ${daysUntil(e.date)}d`}</Chip></div>
          ))}</div>
        </div></Needs>
      </section>

      <section>
        <ScrollHeading title="This week" aside={<Link to="/tasks" className="small mute">All tasks →</Link>} />
        <Needs slices={['tasks']}><div className="cols c3">{col(`Mine · ${c.me?.short ?? 'You'}`, mine, 'mine')}{isPartner && col(possessive(c), hers, 'hers')}{(isPartner || shared.length > 0) && col(isPartner ? 'Shared' : 'Others', shared, 'shared')}</div></Needs>
      </section>

      <section>
        <ScrollHeading title="Where we stand" />
        <div className="grid2" style={{ gap: 56, alignItems: 'center' }}>
          <Needs slices={['tasks', 'vendors', 'guestSummary', 'functions']}><Readiness guests={guestSummary} /></Needs>
          {ready.length > 0 && <div className="stack">
            <div className="eyebrow">By function</div>
            {ready.map(f => <div key={f.id} className="hstack" style={{ flexWrap: 'nowrap' }}><span style={{ width: 150 }} className="trunc">{f.name}</span><div className="grow"><Bar pct={f.readiness} tone="sage" /></div><span className="small mute num" style={{ width: 44, textAlign: 'right' }}>{f.readiness}%</span></div>)}
          </div>}
        </div>
      </section>

      {(mayRead('budget') || mayRead('guests')) && <section className="grid3" style={{ gap: 0 }}>
        {mayRead('budget') && <div style={{ paddingRight: 32 }} className="stack">
          <div className="hstack" style={{ justifyContent: 'space-between' }}><h3 className="h3">Budget</h3><Link to="/budget" className="small mute">Open budget →</Link></div>
          <Needs slices={['budget', 'vendors']}>
          <div className="stat" data-testid="dashboard-target"><b>{inr(budgetTotal)}</b><span>{target === null ? 'planned · no target set' : `planned of ${inr(target)} target`}</span></div>
          {target !== null && (budgetTotal > target
            ? <span className="small rose">{inr(budgetTotal - target)} over the Target</span>
            : <span className="small mute">{inr(target - budgetTotal)} left to plan</span>)}
          <div className="bar-seg" aria-label="spent and allotted"><i style={{ width: `${(spent / budgetTotal) * 100}%`, background: 'var(--sage)' }} /><i style={{ width: `${((allotted - spent) / budgetTotal) * 100}%`, background: 'var(--kasavu)' }} /></div>
          <div className="hstack small mute" style={{ gap: 14 }}><span><span className="dotc" style={{ background: 'var(--sage)' }} /> Spent {inr(spent)}</span><span><span className="dotc" style={{ background: 'var(--kasavu)' }} /> Allotted {inr(allotted)}</span></div>
          <Chip tone="rose">{inr(due30)} due in the next 30 days</Chip></Needs>
        </div>}
        {mayRead('guests') && <div className={mayRead('budget') ? 'stack divider-v' : 'stack'} style={{ padding: mayRead('budget') ? '0 32px' : 0 }}>
          <div className="hstack" style={{ justifyContent: 'space-between' }}><h3 className="h3">Guests</h3><Link to="/guests" className="small mute">Open list →</Link></div>
          <Needs slices={['guestSummary', 'guests', 'functions']}>
          <div className="stat"><b>{guestSummary.invited}</b><span>invited · {guestSummary.confirmed} confirmed · {guestSummary.pending} pending</span></div>
          {guestFns.map(f => <div key={f.id} className="hstack small" style={{ flexWrap: 'nowrap' }}><span style={{ width: 130 }} className="trunc">{f.name}</span><div className="grow"><Bar pct={f.invited ? (f.confirmed / f.invited) * 100 : 0} tone="sage" /></div><span className="mute num">{f.confirmed}/{f.invited}</span></div>)}
          <div className="tiny mute">{guests.length} households on the list · {headcount} people</div></Needs>
        </div>}
        {mayRead('mySpace') && <div className="stack divider-v" style={{ paddingLeft: 32 }}>
          <div className="hstack" style={{ justifyContent: 'space-between' }}><h3 className="h3">Forever Challenge</h3><Link to="/challenge" className="small mute">Check in →</Link></div>
          <Needs slices={['challenge', 'partnerStatus']}>
          <div className="hstack" style={{ gap: 28, flexWrap: 'nowrap' }}>
            <div className="stack s" style={{ alignItems: 'center' }}><Ring pct={(doneToday / Math.max(1, chal.rules.length)) * 100} size={88} stroke={8} color="var(--thomas)" label={`${doneToday}/${chal.rules.length}`} /><span className="small"><Avatar id={me} size="sm" /> {c.me?.short ?? 'You'}</span></div>
            {c.partner && <div className="stack s" style={{ alignItems: 'center' }} data-testid="partner-ring"><Ring pct={theirTotal ? (theirDone / theirTotal) * 100 : 0} size={88} stroke={8} color="var(--helena)" label={theirs ? `${theirDone}/${theirTotal}` : '–'} /><span className="small"><Avatar id={c.partner.id} size="sm" /> {c.partner.short}</span></div>}
          </div>
          <div className="small mute">{chal.length ? <>Day {chal.day} of {chal.length} · {chal.mode} · </> : 'Not started · '}<Flame size={14} style={{ verticalAlign: -2, color: 'var(--rose)' }} /> streak {chal.streak}.{c.partner && ` ${possessive(c)} details stay private; you see status only.`}</div></Needs>
        </div>}
      </section>}

      <section className="grid2" style={{ gap: 56 }}>
        <div>
          <ScrollHeading title="Activity" />
          <Needs slices={['activity']}>{activity.length === 0 && <p className="small mute" style={{ margin: 0 }}>Nothing yet. Changes to the plan show here.</p>}<div className="rows">{activity.slice(0, 6).map((a, i) => <ActivityRow key={i} a={a} />)}</div></Needs>
        </div>
        <div>
          {quickKinds().length > 0 && <ScrollHeading title="Quick add" />}
          <div className="hstack">{quickKinds().map(k => <button key={k} className="btn" onClick={() => { sessionStorage.setItem('quickKind', k); window.dispatchEvent(new Event('quickkind')); set({ quickOpen: true }); }}><Plus size={15} /> {k}</button>)}</div>
          <div style={{ marginTop: 40, textAlign: 'center' }}><Lily size={48} /></div>
        </div>
      </section>
    </Page>
  );
}
