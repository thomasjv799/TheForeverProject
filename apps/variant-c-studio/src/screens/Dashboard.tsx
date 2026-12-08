import { Link } from 'react-router-dom';
import { Flame, ArrowRight, CalendarDays, Wallet, Users, Store, ListChecks, Folder, Sparkles, Lock, Check } from 'lucide-react';
import { workspace, functions, calendar, daysUntil, fmtShort, fmtDate, urgency, inr, lakh, insights, readiness, activity, guestSummary, member, challenge, vendors, documents, me } from '@mock';
import { useStore } from '../store';
import { Hero } from '../components/Hero';
import { Avatar, AvatarStack, Bar, InsightCard, PageHeader, Pill, Ring, Seg } from '../components/ui';
import { budgetTotals, isOverdue, urgencyColor, pct } from '../lib';

const wedDays = () => daysUntil(workspace.weddingDate);
const nextFn = () => functions.find(f => f.status === 'upcoming')!;

function useDash() {
  const { tasks, budget, guests, checks } = useStore();
  const bt = budgetTotals(budget.categories);
  const open = tasks.filter(t => t.status !== 'done');
  const week = open.filter(t => daysUntil(t.due) <= 7);
  const myDone = Object.values(checks).filter(Boolean).length;
  return { tasks, bt, open, week, guests, myDone };
}

function ThisWeek() {
  const { week } = useDash(); const updateTask = useStore(s => s.updateTask);
  const cols = [{ k: 'Mine · Aarav', f: (t: typeof week[number]) => t.owners.length === 1 && t.owners[0] === 'aarav' }, { k: "Meera's", f: (t: typeof week[number]) => t.owners.length === 1 && t.owners[0] === 'meera' }, { k: 'Shared', f: (t: typeof week[number]) => t.owners.length !== 1 || !['aarav', 'meera'].includes(t.owners[0]) }];
  return (
    <div className="card">
      <div className="card-h"><span className="h3">This week</span><Link className="small muted" to="/tasks">All tasks <ArrowRight size={11} style={{ verticalAlign: -1 }} /></Link></div>
      <div className="grid g3" style={{ gap: 20 }}>
        {cols.map(c => (
          <div key={c.k}><div className="eyebrow mb8">{c.k}</div>
            {week.filter(c.f).map(t => (
              <div key={t.id} className="row-line small"><button className="check" aria-label={'Complete ' + t.title} onClick={() => updateTask(t.id, { status: 'done' }, 'Aarav marked this done')} /><Link to={'/tasks?open=' + t.id} className="grow ell" title={t.title}>{t.title}</Link><span style={{ color: isOverdue(t) ? 'var(--rose)' : 'var(--ink3)', fontWeight: isOverdue(t) ? 600 : 400 }} className="nowrap tiny">{isOverdue(t) ? 'Overdue' : fmtShort(t.due)}</span></div>
            ))}
            {!week.filter(c.f).length && <div className="small muted">Nothing here, and that's fine.</div>}
          </div>
        ))}
      </div>
    </div>
  );
}

function Upcoming() {
  const evs = calendar.filter(e => daysUntil(e.date) >= 0).slice(0, 5);
  return (
    <div className="card">
      <div className="card-h"><span className="h3">Upcoming</span><Link to="/events/calendar" className="small muted">Calendar</Link></div>
      {evs.map(e => <div key={e.id} className="row-line small"><span style={{ width: 4, alignSelf: 'stretch', borderRadius: 4, background: urgencyColor(urgency(e.date)) }} /><div className="grow"><div className="med">{e.title}</div><div className="tiny muted">{fmtShort(e.date)}{e.time ? ' · ' + e.time : ''}</div></div><AvatarStack ids={e.who} size={20} /></div>)}
    </div>
  );
}

function BudgetSnap() {
  const { bt } = useDash();
  return (
    <div className="card"><div className="card-h"><span className="h3">Budget</span><Link className="small muted" to="/budget">Open sheet</Link></div>
      <div className="disp num" style={{ fontSize: 34 }}>{inr(bt.spent)}</div><div className="small muted mb12">spent of {inr(bt.budget)} planned</div>
      <Bar pct={pct(bt.spent, bt.budget)} color="var(--rose)" />
      <div className="flex jc-b small mt12"><span className="muted">Allotted to items</span><b className="num">{inr(bt.allotted)}</b></div>
      <div className="flex jc-b small mt4"><span className="muted">Unspent plan</span><b className="num">{inr(bt.remaining)}</b></div>
    </div>
  );
}
function GuestSnap() {
  return (
    <div className="card"><div className="card-h"><span className="h3">Guests</span><Link className="small muted" to="/guests">Open list</Link></div>
      <div className="disp num" style={{ fontSize: 34 }}>{guestSummary.confirmed}<span className="muted" style={{ fontSize: 20 }}> / {guestSummary.invited}</span></div><div className="small muted mb12">confirmed · {guestSummary.pending} pending</div>
      {functions.filter(f => f.status === 'upcoming').map(f => <div key={f.id} className="flex ai-c g8 small mt4"><span style={{ width: 62 }}>{f.name}</span><div className="grow"><Bar pct={pct(f.confirmed, f.invited)} color={f.color} /></div><span className="num muted tiny" style={{ width: 54, textAlign: 'right' }}>{f.confirmed}/{f.invited}</span></div>)}
    </div>
  );
}
function ChallengeCard() {
  const { checks } = useStore();
  const done = Object.values(checks).filter(Boolean).length;
  return (
    <div className="card"><div className="card-h"><span className="h3">Forever Challenge</span><Link className="small muted" to="/challenge">Open</Link></div>
      <div className="flex ai-c g16"><Ring pct={(done / 7) * 100} size={74} color="var(--aarav)"><b>{done}/7</b></Ring><Ring pct={100} size={74} color="var(--meera)"><b>5/5</b></Ring><div><div className="disp" style={{ fontSize: 24 }}>Day {challenge.day} of {challenge.length}</div><div className="small muted flex ai-c g4"><Flame size={13} color="var(--rose)" />Joint streak {challenge.streak}</div></div></div>
      <div className="tiny muted mt12 flex ai-c g4"><Lock size={11} />Meera sees only your daily ring, never details.</div>
    </div>
  );
}
function Activity() {
  return <div className="card"><div className="card-h"><span className="h3">Activity</span></div>{activity.map((a, i) => <div key={i} className="row-line small"><Avatar id={a.by} size={22} /><span className="grow"><b>{member(a.by)?.short}</b> {a.text}</span><span className="tiny muted">{a.ago}</span></div>)}</div>;
}
function Readiness({ big }: { big?: boolean }) {
  return (
    <div className="card"><div className="card-h"><span className="h3">Readiness</span><span className="tiny sage">+{readiness.change}% this month</span></div>
      <div className="flex ai-c g16"><Ring pct={readiness.overall} size={big ? 96 : 80} stroke={8} color="var(--rose)"><span className="disp" style={{ fontSize: 26 }}>{readiness.overall}%</span></Ring>
        <div className="grow flex col g8">{readiness.modules.map(m => <div key={m.label} className="small"><div className="flex jc-b"><span>{m.label}</span><span className="muted">{m.pct}%</span></div><Bar pct={m.pct} /></div>)}</div></div></div>
  );
}
const Insights = ({ scope }: { scope?: string }) => <div className="flex col g8">{insights.filter(i => !scope || i.scope === scope).slice(0, 4).map((i, k) => <InsightCard key={k} i={i} />)}</div>;

function Editorial() {
  const d = useDash(); const nf = nextFn();
  return (
    <>
      <div className="card flat hero-card" style={{ position: 'relative', minHeight: 330, marginBottom: 16, background: 'linear-gradient(135deg, var(--gold-t), var(--rose-t))', border: 0 }}>
        <Hero />
        <div style={{ position: 'relative', padding: '34px 36px', pointerEvents: 'none', maxWidth: 520 }}>
          <div className="eyebrow">{fmtDate(workspace.weddingDate)} · {workspace.city}</div>
          <div className="disp num" style={{ fontSize: 'clamp(84px, 11vw, 132px)', lineHeight: 0.95, marginTop: 10 }} data-testid="countdown">{wedDays()}</div>
          <div className="disp" style={{ fontSize: 34, marginTop: 4 }}>days to forever</div>
          <div className="mt12 ink2">Next up: <b>{nf.name}</b> in {daysUntil(nf.date)} days ({fmtDate(nf.date)}) · {d.week.length} tasks this week</div>
        </div>
      </div>
      <div className="grid g2 mb16 split-a"><ThisWeek /><Readiness /></div>
      <div className="grid g3 mb16"><Upcoming /><BudgetSnap /><GuestSnap /></div>
      <div className="grid g3"><ChallengeCard /><Activity /><div className="card"><div className="card-h"><span className="h3">Insights</span></div><Insights /></div></div>
    </>
  );
}

function Tile({ icon: I, label, value, sub, to, bad }: { icon: typeof Wallet; label: string; value: string; sub: string; to: string; bad?: boolean }) {
  return <Link to={to} className="card" style={{ padding: 14, display: 'block' }}><div className="flex ai-c g6 muted small"><I size={14} />{label}</div><div className="disp num" style={{ fontSize: 28, marginTop: 4, color: bad ? 'var(--rose)' : undefined }}>{value}</div><div className="tiny muted">{sub}</div></Link>;
}
function Command() {
  const d = useDash(); const nf = nextFn();
  const today = calendar.filter(e => daysUntil(e.date) >= 0).slice(0, 3);
  const booked = vendors.filter(v => v.status === 'booked').length;
  return (
    <>
      <div className="flex ai-c g16 mb16 wrap card" style={{ padding: '12px 18px' }}><div className="disp num" style={{ fontSize: 40, lineHeight: 1 }} data-testid="countdown">{wedDays()}</div><div><div className="med">days to forever</div><div className="tiny muted">Next: {nf.name} in {daysUntil(nf.date)}d</div></div><div className="grow" /><Ring pct={readiness.overall} size={48} stroke={5} color="var(--rose)"><b className="tiny">{readiness.overall}%</b></Ring></div>
      <div className="grid g4c mb16" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(190px,1fr))', gap: 12 }}>
        <Tile icon={ListChecks} label="Tasks" value={String(d.open.length)} sub={`${d.open.filter(isOverdue).length} overdue · ${d.week.length} this week`} to="/tasks" bad={d.open.some(isOverdue)} />
        <Tile icon={Wallet} label="Budget spent" value={inr(d.bt.spent)} sub={`of ${lakh(d.bt.budget)} planned`} to="/budget" />
        <Tile icon={Users} label="Guests confirmed" value={`${guestSummary.confirmed}`} sub={`${guestSummary.pending} pending of ${guestSummary.invited}`} to="/guests" />
        <Tile icon={Store} label="Vendors booked" value={`${booked}/${vendors.length}`} sub="3 quotes to decide" to="/vendors" />
        <Tile icon={CalendarDays} label="Events" value={String(functions.filter(f => f.status === 'upcoming').length)} sub="2 need attention" to="/events" />
        <Tile icon={Folder} label="Documents" value={String(documents.length)} sub="Registration 1/3 steps" to="/documents" />
        <Tile icon={Flame} label="Challenge" value={`Day ${challenge.day}`} sub={`Streak ${challenge.streak} · you ${d.myDone}/7`} to="/challenge" />
        <Tile icon={Sparkles} label="Readiness" value={readiness.overall + '%'} sub={`+${readiness.change}% this month`} to="/events" />
      </div>
      <div className="grid g3 mb16 split-b">
        <div className="card"><div className="card-h"><span className="h3">Today's agenda · {fmtShort(workspace.today)}</span></div>{today.map(e => <div key={e.id} className="row-line small"><span className="tiny muted" style={{ width: 62 }}>{e.time ?? 'All day'}</span><span className="grow">{e.title}</span><Pill kind={urgency(e.date) === 'now' ? 'rose' : 'sage'}>{fmtShort(e.date)}</Pill></div>)}<div className="mt12"><div className="eyebrow mb8">Overdue</div>{d.open.filter(isOverdue).map(t => <div key={t.id} className="small rose row-line">{t.title}</div>)}</div></div>
        <div className="card"><div className="card-h"><span className="h3">Insights</span></div><Insights /></div>
        <Activity />
      </div>
      <ThisWeek />
    </>
  );
}

function Couple() {
  const d = useDash();
  const mine = d.open.filter(t => t.owners.includes('aarav')).slice(0, 4);
  const hers = d.open.filter(t => t.owners.includes('meera'));
  const myRing = Object.values(useStore.getState().checks).filter(Boolean).length;
  return (
    <div className="grid couple-grid">
      <div className="card" style={{ borderTop: '3px solid var(--aarav)' }}>
        <div className="flex ai-c g12 mb12"><Avatar id="aarav" size={42} /><div><div className="h2">Aarav</div><div className="tiny muted">You · full detail</div></div></div>
        <div className="flex ai-c g12 mb16"><Ring pct={(myRing / 7) * 100} size={64} color="var(--aarav)"><b>{myRing}/7</b></Ring><div className="small">Today's challenge<br /><span className="muted">Day {challenge.day} · streak {challenge.streak}</span></div></div>
        <div className="eyebrow mb8">My tasks</div>{mine.map(t => <div key={t.id} className="row-line small"><span className="grow ell">{t.title}</span><span className="tiny muted">{fmtShort(t.due)}</span></div>)}
        <div className="eyebrow mb8 mt16">Habits</div><div className="small muted">Read 10 pages · 17-day streak · Sleep by 11 PM · 6</div>
      </div>
      <div style={{ textAlign: 'center', paddingTop: 20 }}>
        <div className="eyebrow">Together in</div><div className="disp num" style={{ fontSize: 76, lineHeight: 1 }} data-testid="countdown">{wedDays()}</div><div className="disp" style={{ fontSize: 24 }}>days</div>
        <div className="mt12 flex jc-c"><Ring pct={readiness.overall} size={60} stroke={5} color="var(--rose)"><b className="tiny">{readiness.overall}%</b></Ring></div>
        <div className="tiny muted mt8">ready</div><div className="mt12 small">{inr(d.bt.spent)} spent</div>
      </div>
      <div className="card" style={{ borderTop: '3px solid var(--meera)' }}>
        <div className="flex ai-c g12 mb12"><Avatar id="meera" size={42} live /><div><div className="h2">Meera</div><div className="tiny muted flex ai-c g4"><span className="live-dot" />In Budget now</div></div></div>
        <div className="flex ai-c g12 mb16"><Ring pct={100} size={64} color="var(--meera)"><b>5/5</b></Ring><div className="small">Her challenge today<br /><span className="muted">Status only · {challenge.partnerSummary.done}/{challenge.partnerSummary.total} done</span></div></div>
        <div className="eyebrow mb8">Her tasks (status)</div><div className="small">{hers.length} open · {hers.filter(isOverdue).length} overdue</div><Bar pct={pct(d.tasks.filter(t => t.owners.includes('meera') && t.status === 'done').length, d.tasks.filter(t => t.owners.includes('meera')).length)} color="var(--meera)" />
        <div className="tiny muted mt16 flex ai-c g4"><Lock size={11} />Private details stay private. You see rings and counts only.</div>
      </div>
      <div style={{ gridColumn: '1 / -1' }}><Upcoming /></div>
    </div>
  );
}

export function Dashboard() {
  const layout = useStore(s => s.dashLayout); const setLayout = useStore(s => s.setLayout);
  const mob = typeof window !== 'undefined' && window.innerWidth <= 640;
  return (
    <div className="page">
      <PageHeader title="Good evening, Aarav" sub={workspace.tagline}
        actions={<Seg value={layout} onChange={setLayout} options={[{ v: 'editorial', label: 'Editorial' }, { v: 'command', label: 'Command' }, { v: 'couple', label: 'Couple' }]} />} />
      {mob && <div className="mb12" />}
      {layout === 'editorial' && <Editorial />}{layout === 'command' && <Command />}{layout === 'couple' && <Couple />}
    </div>
  );
}
void me;
