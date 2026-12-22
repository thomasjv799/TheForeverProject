import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Lock, Plus, Pencil, Trash2, X } from 'lucide-react';
import { grooming as seedGrooming, functions, fmtDate, fmtShort, daysUntil, inr, todayISO } from '@mock';
import { addDaysISO, targetDay } from '../dates';
import type { GroomingRoutine, Appointment, OutfitPlan, Habit, Goal, JournalEntry, MemberId, MySpaceVisibility } from '@mock';
import { useStore, uid } from '../store';
import { usesApi } from '../data/source';
import { Page, PageHead, Chip, Bar, Vis, ScrollHeading, Empty, Modal, Field, CheckBox, useSaving } from '../components/ui';
import { Confirm, RowActions } from '../components/forms';
import { clock12, clockValue, parseISO, iso, dayMonth, goalPct, runsFromStart } from '../lib';
import { useCouple, possessive, Partner } from '../people';

const STAGES: OutfitPlan['status'][] = ['idea', 'ordered', 'trial', 'alteration', 'ready'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/* ---------------- Visible or Private (ADR 0006) ---------------- */

/** The owner flips one of their items between Visible (the other partner reads it) and Private (it only counts in their view of your progress). */
function VisToggle({ v, name, onChange }: { v: MySpaceVisibility; name: string; onChange: (v: MySpaceVisibility) => void }) {
  const c = useCouple();
  const next: MySpaceVisibility = v === 'visible' ? 'private' : 'visible';
  const say = (x: MySpaceVisibility) => x === 'visible' ? `visible to ${c.partnerName}` : 'private';
  return <button type="button" className={`vis ${v}`} data-testid="vis-toggle" style={{ background: 'none', cursor: 'pointer', minHeight: 36 }}
    aria-label={`${name} is ${say(v)}. Make it ${say(next)}`} title={v === 'visible' ? `${Partner(c)} sees this, read-only` : `${Partner(c)} sees only that it counts towards your progress`}
    onClick={() => onChange(next)}>{v === 'visible' ? <><Eye size={12} /> Visible</> : <><Lock size={12} /> Private</>}</button>;
}

/** The Visible/Private choice in an add or edit form; a goal's form also offers making it a couple goal. */
function VisField<V extends MySpaceVisibility | 'shared'>({ v, onChange, shared }: { v: V; onChange: (v: V) => void; shared?: boolean }) {
  const c = useCouple();
  return <Field label={`${Partner(c)} sees`}><select className="select" style={{ width: '100%' }} aria-label="Visibility" value={v} onChange={e => onChange(e.target.value as V)}>
    <option value="visible">Visible: {c.partner?.short ?? 'they'} can read it</option><option value="private">Private: only that it counts</option>
    {shared && <option value="shared">A couple goal we both edit</option>}</select></Field>;
}

const toast = (v: MySpaceVisibility, to: string) => v === 'visible' ? `Now visible to ${to}` : 'Now private';

/** What the viewer may see of the other partner's My space: their Visible items, and how many they keep Private.
 * In api mode the server sends exactly that; in mock mode it's filtered from the mock couple's data. */
function usePartner() {
  const { goals, habits, grooming, partnerItems, partnerStatus } = useStore();
  const { partner } = useCouple();
  if (usesApi) {
    const it = partnerItems ?? { goals: [], habits: [], routines: [], appointments: [] };
    const s = partnerStatus;
    return {
      ...it, present: !!partnerItems,
      privateGoals: Math.max(0, (s?.goals?.total ?? 0) - it.goals.length),
      privateHabits: Math.max(0, (s?.habits?.total ?? 0) - it.habits.length),
      privateGrooming: Math.max(0, (s?.grooming?.total ?? 0) - it.routines.length - it.appointments.length),
    };
  }
  const hers = <T extends { owner: string; visibility: string }>(xs: T[], v: MySpaceVisibility) => xs.filter(x => x.owner === partner?.id && x.visibility === v);
  return {
    present: !!partner,
    goals: hers(goals, 'visible'), habits: hers(habits, 'visible'), routines: hers(grooming.routines, 'visible'), appointments: hers(grooming.appointments, 'visible'),
    privateGoals: hers(goals, 'private').length, privateHabits: hers(habits, 'private').length,
    privateGrooming: hers(grooming.routines, 'private').length + hers(grooming.appointments, 'private').length,
  };
}

function KeptPrivate({ n, what }: { n: number; what: string }) {
  const c = useCouple();
  if (n <= 0) return null;
  return <p className="small mute" style={{ marginTop: 12 }} data-testid="partner-private-count"><Lock size={12} style={{ verticalAlign: -1 }} /> {Partner(c)} keeps {n} more {what} private. You see only that {n === 1 ? 'it counts' : 'they count'} towards {possessive(c).replace("Your", 'your')} progress.</p>;
}

const ReadOnly = () => <span className="small mute hstack" style={{ gap: 4 }}><Eye size={13} /> Read-only</span>;

/* ---------------- Grooming & prep ---------------- */
export function Grooming() {
  const { grooming, upsertGrooming, removeGrooming, say } = useStore();
  const partner = usePartner();
  const c = useCouple(); const ME = c.viewer;
  const [r, setR] = useState<GroomingRoutine | null>(null);
  const [a, setA] = useState<Appointment | null>(null);
  const [busy, run] = useSaving();
  const [o, setO] = useState<OutfitPlan | null>(null);
  const [del, setDel] = useState<{ k: 'routines' | 'appointments' | 'outfits'; id: string; name: string } | null>(null);
  const mine = grooming.routines.filter(x => x.owner === ME);
  const ap = grooming.appointments.filter(x => x.owner === ME).sort((x, y) => x.date.localeCompare(y.date));
  const outfits = grooming.outfits.filter(x => x.owner === ME);
  return (
    <Page>
      <PageHead eyebrow={`My space · you choose what ${c.partnerName} sees`} title="Grooming & prep" sub={usesApi ? 'Routines counted back from the wedding, and your appointments.' : 'Routines counted back from the wedding, appointments, and what you are wearing to Madhuram Vaikkal, the Mass and the reception.'} />
      <section data-testid="routines"><ScrollHeading title="Routines" aside={<button className="btn sm" data-testid="add-routine" onClick={() => setR({ id: uid('gr'), title: '', when: '', owner: ME, visibility: 'visible' })}><Plus size={15} /> Add routine</button>} />
        <div className="rows">{mine.map(x => <div key={x.id} className="row"><CheckBox on={!!x.done} label={`${x.title} done`} onChange={() => upsertGrooming('routines', { ...x, done: !x.done })} /><div className="grow"><b style={{ textDecoration: x.done ? 'line-through' : 'none' }}>{x.title}</b><div className="small mute">{x.when}</div></div><VisToggle v={x.visibility} name={x.title} onChange={v => void upsertGrooming('routines', { ...x, visibility: v }).then(ok => { if (ok) say(toast(v, c.partnerName)); })} /><RowActions name={x.title} onEdit={() => setR(x)} onDelete={() => setDel({ k: 'routines', id: x.id, name: x.title })} /></div>)}
          {mine.length === 0 && <Empty title="No routines yet" text="Add the first one: a facial, a trim, a hair spa." />}</div></section>
      <section data-testid="appointments"><ScrollHeading title="Appointments" aside={<button className="btn sm" data-testid="add-appointment" onClick={() => setA({ id: uid('ap'), title: '', date: todayISO(), time: '', place: '', owner: ME, visibility: 'visible' })}><Plus size={15} /> Add appointment</button>} />
        <div className="rows">{ap.map(x => <div key={x.id} className="row wrap-m"><div className="grow"><b>{x.title}</b><div className="small mute">{x.place}</div></div><span className="small">{x.date ? fmtShort(x.date) : 'No date yet'}{x.time ? ` · ${clock12(x.time)}` : ''}</span>{x.date && <Chip tone={daysUntil(x.date) < 0 ? '' : daysUntil(x.date) <= 7 ? 'rose' : daysUntil(x.date) <= 14 ? 'gold' : 'sage'}>{daysUntil(x.date) < 0 ? `${-daysUntil(x.date)}d ago` : daysUntil(x.date) === 0 ? 'Today' : `in ${daysUntil(x.date)}d`}</Chip>}<VisToggle v={x.visibility} name={x.title} onChange={v => void upsertGrooming('appointments', { ...x, visibility: v }).then(ok => { if (ok) say(toast(v, c.partnerName)); })} /><RowActions name={x.title} onEdit={() => setA(x)} onDelete={() => setDel({ k: 'appointments', id: x.id, name: x.title })} /></div>)}
          {ap.length === 0 && <Empty title="Nothing booked" text="Add a dermatologist, salon or tailor visit." />}</div></section>
      {partner.present && <section data-testid="partner-grooming"><ScrollHeading title={`${possessive(c)} plan`} aside={<ReadOnly />} />
        <div className="rows">{partner.routines.map(x => <div key={x.id} className="row" data-testid="partner-item"><div className="grow"><b style={{ textDecoration: x.done ? 'line-through' : 'none' }}>{x.title}</b><div className="small mute">{x.when}</div></div>{x.done && <Chip tone="sage">Done</Chip>}</div>)}
          {partner.appointments.map(x => <div key={x.id} className="row" data-testid="partner-item"><div className="grow"><b>{x.title}</b><div className="small mute">{x.place}</div></div><span className="small">{x.date ? fmtShort(x.date) : 'No date yet'}{x.time ? ` · ${clock12(x.time)}` : ''}</span></div>)}
          {partner.routines.length + partner.appointments.length === 0 && <Empty title="Nothing shared yet" text={`When ${c.partnerName} makes a routine or appointment Visible, it shows here.`} />}</div>
        <KeptPrivate n={partner.privateGrooming} what={partner.privateGrooming === 1 ? 'item' : 'items'} /></section>}
      {/* Outfit plans have no API yet (shopping items cover outfits), so they show in mock mode only. */}
      {!usesApi && <section data-testid="outfits"><ScrollHeading title="Outfit plan" aside={<button className="btn sm" data-testid="add-outfit" onClick={() => setO({ id: uid('of'), functionId: 'wedding', owner: ME, outfit: '', accessories: '', status: 'idea' })}><Plus size={15} /> Add outfit</button>} />
        <div className="grid3" style={{ marginTop: 16 }}>{outfits.map(x => { const f = functions.find(y => y.id === x.functionId); const stage = STAGES.indexOf(x.status); return (
          <div key={x.id} className="stack s" data-testid="outfit-card"><div className="photo hatch" style={{ aspectRatio: '5/4', background: f?.swatches[1] ?? 'var(--soft)' }} /><div className="eyebrow" style={{ color: f?.color }}>{f?.name ?? 'Any event'}</div><b style={{ fontSize: 18 }}>{x.outfit || 'Untitled outfit'}</b><div className="small mute">{x.accessories}</div>
            <div className="progress-dots" aria-label={`Status: ${x.status}`}>{STAGES.map((s, k) => <i key={s} className={k <= stage ? 'on' : ''} />)}</div>
            <div className="hstack" style={{ justifyContent: 'space-between' }}><span className="hstack"><Chip tone={x.status === 'ready' ? 'sage' : x.status === 'idea' ? '' : 'gold'}>{cap(x.status)}</Chip>{x.fitting && <span className="tiny mute">Fitting {fmtShort(x.fitting)}</span>}</span><RowActions name={x.outfit} onEdit={() => setO(x)} onDelete={() => setDel({ k: 'outfits', id: x.id, name: x.outfit })} /></div></div>); })}</div>
        {outfits.length === 0 && <Empty title="No outfits planned" text="Plan what you wear to each function." />}</section>}

      <Modal open={!!r} onClose={() => setR(null)} title={seedGrooming.routines.some(x => x.id === r?.id) || mine.some(x => x.id === r?.id) ? 'Edit routine' : 'Add a routine'} foot={<><button className="btn" onClick={() => setR(null)}>Cancel</button><button className="btn primary" data-testid="save-routine" disabled={busy} onClick={() => void run(async () => { if (r && await upsertGrooming('routines', { ...r, title: r.title.trim() || 'New routine' })) { say('Routine saved'); setR(null); } })}>Save</button></>}>
        {r && <><Field label="Routine"><input className="input" aria-label="Routine title" value={r.title} onChange={e => setR({ ...r, title: e.target.value })} autoFocus /></Field><Field label="When"><input className="input" aria-label="When" placeholder="e.g. 10 days before the wedding" value={r.when} onChange={e => setR({ ...r, when: e.target.value })} /></Field><VisField v={r.visibility} onChange={v => setR({ ...r, visibility: v })} /></>}
      </Modal>
      <Modal open={!!a} onClose={() => setA(null)} title="Appointment" foot={<><button className="btn" onClick={() => setA(null)}>Cancel</button><button className="btn primary" data-testid="save-appointment" disabled={busy} onClick={() => void run(async () => { if (a && await upsertGrooming('appointments', { ...a, title: a.title.trim() || 'Appointment' })) { say('Appointment saved'); setA(null); } })}>Save</button></>}>
        {a && <><Field label="Title"><input className="input" aria-label="Appointment title" value={a.title} onChange={e => setA({ ...a, title: e.target.value })} autoFocus /></Field><div className="grid2" style={{ gap: 12 }}><Field label="Date"><input className="input" type="date" aria-label="Appointment date" value={a.date} onChange={e => setA({ ...a, date: e.target.value })} /></Field><Field label="Time"><input className="input" type="time" aria-label="Appointment time" value={clockValue(a.time)} onChange={e => setA({ ...a, time: e.target.value })} /></Field></div><Field label="Place"><input className="input" aria-label="Appointment place" value={a.place} onChange={e => setA({ ...a, place: e.target.value })} /></Field><VisField v={a.visibility} onChange={v => setA({ ...a, visibility: v })} /></>}
      </Modal>
      <Modal open={!!o} onClose={() => setO(null)} title="Outfit plan" foot={<><button className="btn" onClick={() => setO(null)}>Cancel</button><button className="btn primary" data-testid="save-outfit" onClick={() => { if (o) { upsertGrooming('outfits', { ...o, outfit: o.outfit.trim() || 'New outfit' }); say('Outfit saved'); setO(null); } }}>Save</button></>}>
        {o && <><Field label="Outfit"><input className="input" aria-label="Outfit" value={o.outfit} onChange={e => setO({ ...o, outfit: e.target.value })} autoFocus /></Field><Field label="Accessories"><input className="input" aria-label="Accessories" value={o.accessories} onChange={e => setO({ ...o, accessories: e.target.value })} /></Field>
          <div className="grid3" style={{ gap: 12 }}><Field label="Function"><select className="select" style={{ width: '100%' }} aria-label="Function" value={o.functionId} onChange={e => setO({ ...o, functionId: e.target.value })}>{functions.filter(f => f.guestEvent || f.id === 'wedding').map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>
            <Field label="Status"><select className="select" style={{ width: '100%' }} aria-label="Outfit status" value={o.status} onChange={e => setO({ ...o, status: e.target.value as OutfitPlan['status'] })}>{STAGES.map(s => <option key={s} value={s}>{cap(s)}</option>)}</select></Field>
            <Field label="Fitting date"><input className="input" type="date" aria-label="Fitting date" value={o.fitting ?? ''} onChange={e => setO({ ...o, fitting: e.target.value || undefined })} /></Field></div></>}
      </Modal>
      <Confirm open={!!del} title={`Delete “${del?.name}”?`} onYes={() => { if (del) { removeGrooming(del.k, del.id); say('Deleted'); } }} onClose={() => setDel(null)} />
    </Page>
  );
}

/* ---------------- Goals & habits ---------------- */
const sundayOf = (s: string) => addDaysISO(s, -parseISO(s).getDay());
const monthStart = (s: string, back = 0) => { const d = parseISO(s); return iso(new Date(d.getFullYear(), d.getMonth() - back, 1)); };
const cadenceLabel = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' } as const;

/** Dated history strip: daily = last 14 days with weekday + date, weekly = week-of dates, monthly = month names. */
function periods(h: Habit): { key: string; top: string; bottom: string; date: string }[] {
  const today = todayISO();
  if (h.cadence === 'daily') return Array.from({ length: 14 }, (_, i) => { const d = addDaysISO(today, i - 13); const p = parseISO(d); return { key: d, date: d, top: p.toLocaleDateString('en-GB', { weekday: 'short' }), bottom: String(p.getDate()) }; });
  if (h.cadence === 'weekly') return Array.from({ length: 8 }, (_, i) => { const d = addDaysISO(sundayOf(today), (i - 7) * 7); return { key: d, date: d, top: 'Week of', bottom: dayMonth(d) }; });
  return Array.from({ length: 6 }, (_, i) => { const d = monthStart(today, 5 - i); return { key: d, date: d, top: String(parseISO(d).getFullYear()), bottom: parseISO(d).toLocaleDateString('en-GB', { month: 'short' }) }; });
}
const blankHabit = (owner: MemberId): Habit => ({ id: uid('h'), owner, title: '', cadence: 'daily', startDate: todayISO(), visibility: 'visible', streak: 0, history: [] });
const blankGoal = (owner: MemberId): Goal => ({ id: uid('gl'), owner, title: '', current: 0, target: 10, unit: '', visibility: 'visible', startDate: todayISO(), targetDate: targetDay(useStore.getState().workspace.weddingDate), period: '', milestones: [] });
const fmtN = (x: Goal, n: number) => x.unit === '₹' ? inr(n) : `${n} ${x.unit}`.trim();
/** A goal's bar and figures; no bar when its progress can't be told. */
function GoalProgress({ x, mine }: { x: Goal; mine?: boolean }) {
  const pct = goalPct(x); const from = x.start ?? null;
  return <>{pct !== null && <Bar pct={pct} tone="sage" />}
    <div className="small mute" data-testid="goal-progress">{x.target === null ? (x.milestones.length ? `${x.milestones.filter(m => m.done).length} of ${x.milestones.length} milestones` : 'No target set')
      : !runsFromStart(x) ? `${fmtN(x, x.current)} of ${fmtN(x, x.target)}`
      : from !== null ? `${fmtN(x, x.current)} now · from ${fmtN(x, from)} to ${fmtN(x, x.target)}`
      : `${fmtN(x, x.current)} now · target ${fmtN(x, x.target)}${mine ? '. Edit it to add where you started and see progress' : ''}`}</div></>;
}

export function Goals() {
  const { habits, goals: gs, saveHabit, tickHabit, deleteHabit, saveGoal, deleteGoal, say } = useStore();
  const saved = (p: Promise<void>, done: string) => p.then(() => { say(done); return true; }, e => { say((e as Error).message); return false; });
  const [busy, run] = useSaving();
  const [unnamed, setUnnamed] = useState(false); // saving was tried with a milestone that has no name
  const [h, setH] = useState<Habit | null>(null); const [g, editG] = useState<Goal | null>(null); const [goalBusy, setGoalBusy] = useState(false); const [goalError, setGoalError] = useState('');
  const setG = (x: Goal | null) => { setGoalError(''); editG(x); };
  const [del, setDel] = useState<{ k: 'habits' | 'goals'; id: string; name: string } | null>(null);
  const partner = usePartner();
  const c = useCouple(); const ME = c.viewer;
  const isNewGoal = !!g && !gs.some(x => x.id === g.id);
  const submitGoal = () => {
    if (!g || goalBusy) return;
    if (g.milestones.some(m => !m.label.trim())) { setUnnamed(true); return; }
    setGoalBusy(true); setGoalError('');
    saveGoal({ ...g, title: g.title.trim() || 'New goal' }, isNewGoal).then(() => { setG(null); say('Goal saved'); }, e => setGoalError((e as Error).message || "Couldn't save it. Try again."))
      .finally(() => setGoalBusy(false));
  };
  const mine = habits.filter(x => x.owner === ME);
  const toggle = (hb: Habit, date: string) => tickHabit(hb, date, !hb.history.find(x => x.date === date)?.done);
  const goalRow = (x: Goal) => {
    const left = daysUntil(x.targetDate);
    return (
      <div key={x.id} className="row" style={{ alignItems: 'flex-start' }} data-testid="goal-row">
        <div className="grow stack s">
          <div className="hstack" style={{ justifyContent: 'space-between' }}><b style={{ fontSize: 17 }}>{x.title}</b><span className="hstack">{x.visibility === 'shared' ? <Vis v="shared" /> : <VisToggle v={x.visibility} name={x.title} onChange={v => void saved(saveGoal({ ...x, visibility: v }, false), toast(v, c.partnerName))} />}<RowActions name={x.title} onEdit={() => setG(x)} onDelete={() => setDel({ k: 'goals', id: x.id, name: x.title })} /></span></div>
          <div className="small mute" data-testid="goal-dates">{x.period && `${x.period} · `}{dayMonth(x.startDate)} → {dayMonth(x.targetDate)} · <b style={{ color: left < 0 ? 'var(--rose)' : 'var(--ink)' }}>{left < 0 ? `${-left} days overdue` : left === 0 ? 'due today' : `${left} days left`}</b></div>
          <GoalProgress x={x} mine />
          {x.milestones.length > 0 && <div className="hstack" style={{ gap: 6 }}>{x.milestones.map((m, i) => <button key={i} type="button" className={`chip btnlike ${m.done ? 'sage' : ''}`} aria-pressed={m.done} title={`${m.label} by ${fmtDate(m.date)}`} onClick={() => void saved(saveGoal({ ...x, milestones: x.milestones.map((y, j) => j === i ? { ...y, done: !y.done } : y) }, false), m.done ? 'Milestone reopened' : 'Milestone done')}>{m.done ? '✓ ' : ''}{m.label} · {dayMonth(m.date)}</button>)}</div>}
        </div>
      </div>
    );
  };
  return (
    <Page>
      <PageHead eyebrow={`My space · you choose what ${c.partnerName} sees`} title="Goals & habits" sub={`Small things done on a rhythm, each with a start date and a clear period. ${Partner(c)} reads what you make Visible; Private ones only count towards your progress. Couple goals live in Our space.`}><Link to="/journal" className="btn">Private journal</Link></PageHead>
      <section data-testid="habits"><ScrollHeading title="Habits" aside={<button className="btn sm" data-testid="add-habit" onClick={() => setH(blankHabit(ME))}><Plus size={15} /> Add habit</button>} />
        <div className="rows">{mine.map(x => { const ps = periods(x); const hist = new Map(x.history.map(y => [y.date, y.done])); return (
          <div key={x.id} className="row" style={{ alignItems: 'flex-start', flexWrap: 'wrap' }} data-testid="habit-row">
            <div className="grow stack s" style={{ minWidth: 220 }}><b style={{ fontSize: 17 }}>{x.title}</b><div className="hstack small mute" style={{ gap: 8 }}><Chip tone="plum">{cadenceLabel[x.cadence]}</Chip><span>since {fmtDate(x.startDate)}</span></div></div>
            <div className="strip" role="group" aria-label={`${x.title} history`} data-testid="habit-strip">{ps.map(p => <button key={p.key} type="button" className={`cell-d ${hist.get(p.date) ? 'done' : ''}`} aria-pressed={!!hist.get(p.date)} aria-label={`${x.title} ${p.top} ${p.bottom}`} onClick={() => toggle(x, p.date)}>{p.top}<b>{p.bottom}</b></button>)}</div>
            <div className="hstack" style={{ flexWrap: 'nowrap' }}><Chip tone="gold">{x.streak} {x.cadence === 'daily' ? 'day' : x.cadence === 'weekly' ? 'week' : 'month'} streak</Chip><VisToggle v={x.visibility} name={x.title} onChange={v => void saved(saveHabit({ ...x, visibility: v }, false), toast(v, c.partnerName))} /><RowActions name={x.title} onEdit={() => setH(x)} onDelete={() => setDel({ k: 'habits', id: x.id, name: x.title })} /></div>
          </div>); })}
          {mine.length === 0 && <Empty title="No habits yet" text="Start with something small, daily." />}</div></section>
      <section className="grid2" style={{ gap: 56 }}>
        <div data-testid="personal-goals"><ScrollHeading title="Personal goals" aside={<button className="btn sm" data-testid="add-goal" onClick={() => setG(blankGoal(ME))}><Plus size={15} /> Add goal</button>} /><div className="rows">{gs.filter(x => x.owner === ME).map(goalRow)}</div></div>
        <div><ScrollHeading title="Couple goals · Our space" aside={<button className="btn sm" onClick={() => setG({ ...blankGoal(ME), owner: 'both', visibility: 'shared' })}><Plus size={15} /> Add</button>} /><div className="rows">{gs.filter(x => x.owner === 'both').map(goalRow)}</div></div>
      </section>
      {partner.present && <section data-testid="partner-goals"><ScrollHeading title={`${possessive(c)} goals & habits`} aside={<ReadOnly />} />
        <div className="rows">{partner.goals.map(x => <div key={x.id} className="row" style={{ alignItems: 'flex-start' }} data-testid="partner-item"><div className="grow stack s"><b style={{ fontSize: 17 }}>{x.title}</b>
            {x.targetDate && <div className="small mute">{dayMonth(x.startDate || x.targetDate)} → {dayMonth(x.targetDate)}</div>}
            <GoalProgress x={x} /></div></div>)}
          {partner.habits.map(x => <div key={x.id} className="row" data-testid="partner-item"><div className="grow"><b style={{ fontSize: 17 }}>{x.title}</b><div className="hstack small mute" style={{ gap: 8 }}><Chip tone="plum">{cadenceLabel[x.cadence]}</Chip>{x.startDate && <span>since {fmtDate(x.startDate)}</span>}</div></div><Chip tone="gold">{x.streak} {x.cadence === 'daily' ? 'day' : x.cadence === 'weekly' ? 'week' : 'month'} streak</Chip></div>)}
          {partner.goals.length + partner.habits.length === 0 && <Empty title="Nothing shared yet" text={`When ${c.partnerName} makes a goal or habit Visible, it shows here.`} />}</div>
        <KeptPrivate n={partner.privateGoals + partner.privateHabits} what={partner.privateGoals + partner.privateHabits === 1 ? 'goal or habit' : 'goals and habits'} /></section>}

      <Modal open={!!h} onClose={() => setH(null)} title={h && habits.some(x => x.id === h.id) ? 'Edit habit' : 'Add a habit'} foot={<><button className="btn" onClick={() => setH(null)}>Cancel</button><button className="btn primary" data-testid="save-habit" disabled={busy} onClick={() => void run(async () => { if (h?.startDate && await saved(saveHabit({ ...h, title: h.title.trim() || 'New habit' }, !habits.some(x => x.id === h.id)), 'Habit saved')) setH(null); })}>Save</button></>}>
        {h && <><Field label="Habit"><input className="input" aria-label="Habit title" value={h.title} onChange={e => setH({ ...h, title: e.target.value })} autoFocus /></Field>
          <div className="grid2" style={{ gap: 12 }}><Field label="Cadence"><select className="select" style={{ width: '100%' }} aria-label="Cadence" value={h.cadence} onChange={e => setH({ ...h, cadence: e.target.value as Habit['cadence'] })}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></Field><Field label="Start date" error={!h.startDate && 'Pick a date.'}><input className="input" type="date" aria-label="Start date" value={h.startDate} onChange={e => setH({ ...h, startDate: e.target.value })} /></Field></div><VisField v={h.visibility} onChange={v => setH({ ...h, visibility: v })} /></>}
      </Modal>
      <Modal open={!!g} onClose={() => setG(null)} title={g && !isNewGoal ? 'Edit goal' : 'Add a goal'} foot={<><button className="btn" onClick={() => setG(null)}>Cancel</button><button className="btn primary" data-testid="save-goal" disabled={goalBusy} onClick={submitGoal}>{goalBusy ? 'Saving…' : 'Save'}</button></>}>
        {g && <><Field label="Goal"><input className="input" aria-label="Goal title" value={g.title} onChange={e => setG({ ...g, title: e.target.value })} autoFocus /></Field>
          {goalError && <p className="rose" role="alert">{goalError}</p>}
          <div className={isNewGoal ? 'grid3' : 'grid2'} style={{ gap: 12 }}>{!isNewGoal && <Field label="Started at"><input className="input" type="number" step="any" aria-label="Started at" placeholder="Not known" value={g.start ?? ''} onChange={e => setG({ ...g, start: e.target.value === '' ? null : Number(e.target.value) })} /></Field>}<Field label="Current"><input className="input" type="number" step="any" aria-label="Current" value={g.current} onChange={e => setG({ ...g, current: Number(e.target.value) })} /></Field><Field label="Target"><input className="input" type="number" step="any" aria-label="Target" placeholder="None" value={g.target ?? ''} onChange={e => setG({ ...g, target: e.target.value === '' ? null : Number(e.target.value) })} /></Field><Field label="Unit"><input className="input" aria-label="Unit" placeholder="kg, sessions, ₹" value={g.unit} onChange={e => setG({ ...g, unit: e.target.value })} /></Field></div>
          <div className="grid2" style={{ gap: 12 }}><Field label="Start date"><input className="input" type="date" aria-label="Goal start date" value={g.startDate} onChange={e => setG({ ...g, startDate: e.target.value })} /></Field><Field label="Target date"><input className="input" type="date" aria-label="Goal target date" value={g.targetDate} onChange={e => setG({ ...g, targetDate: e.target.value })} /></Field></div>
          <div className="grid2" style={{ gap: 12 }}>{!usesApi && <Field label="Period label"><input className="input" aria-label="Period" placeholder="e.g. Dec 2026 – Jan 2027" value={g.period} onChange={e => setG({ ...g, period: e.target.value })} /></Field>}<VisField shared v={g.visibility} onChange={v => setG({ ...g, visibility: v })} /></div>
          <div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Milestones</span>
            {g.milestones.map((m, i) => <Fragment key={i}><div className="hstack" style={{ flexWrap: 'nowrap' }}><input className="input" aria-label={`Milestone ${i + 1} label`} value={m.label} onChange={e => setG({ ...g, milestones: g.milestones.map((y, j) => j === i ? { ...y, label: e.target.value } : y) })} /><input className="input" type="date" aria-label={`Milestone ${i + 1} date`} value={m.date} onChange={e => setG({ ...g, milestones: g.milestones.map((y, j) => j === i ? { ...y, date: e.target.value } : y) })} style={{ width: 170 }} /><button type="button" className="icon-btn sm bare" aria-label={`Remove milestone ${i + 1}`} onClick={() => setG({ ...g, milestones: g.milestones.filter((_, j) => j !== i) })}><X size={16} /></button></div>{unnamed && !m.label.trim() && <p role="alert" className="small rose" style={{ margin: 0 }}>Name this milestone, or remove it.</p>}</Fragment>)}
            <div><button type="button" className="btn sm" onClick={() => { setUnnamed(false); setG({ ...g, milestones: [...g.milestones, { label: '', date: g.targetDate, done: false }] }); }}><Plus size={15} /> Add milestone</button></div></div></>}
      </Modal>
      <Confirm open={!!del} title={`Delete “${del?.name}”?`} onYes={() => { if (del) { (del.k === 'habits' ? deleteHabit : deleteGoal)(del.id); say('Deleted'); } }} onClose={() => setDel(null)} />
    </Page>
  );
}

/* ---------------- Private journal ---------------- */
export function Journal() {
  const { journal, say, addEntry, saveEntry, deleteEntry } = useStore();
  const c = useCouple();
  const [text, setText] = useState('');
  const [edit, setEdit] = useState<JournalEntry | null>(null);
  const [busy, run] = useSaving();
  const [del, setDel] = useState<JournalEntry | null>(null);
  return (
    <Page>
      <PageHead eyebrow="My space · private to you" title="Private journal" sub={`Never shown to ${c.partnerName} and never sent to the AI assistant.`}><Vis v="private" /></PageHead>
      <div className="split">
        <section><ScrollHeading title="New entry" />
          <textarea className="textarea" style={{ minHeight: 240, fontFamily: 'var(--font-display)', fontSize: 20, lineHeight: 1.6, marginTop: 12 }} aria-label="Journal entry" placeholder="What is on your mind today?" value={text} onChange={e => setText(e.target.value)} />
          <div className="hstack" style={{ marginTop: 12, justifyContent: 'space-between' }}><span className="small mute">{text.trim() ? text.trim().split(/\s+/).length : 0} words</span><button className="btn primary" disabled={!text.trim()} onClick={() => { addEntry(text.trim()).then(() => { setText(''); say('Entry saved privately'); }, e => say((e as Error).message)); }}>Save entry</button></div></section>
        <section><ScrollHeading title="Earlier" />
          <div className="rows" data-testid="journal-list">{journal.map(j => (
            <div key={j.id} className="row" style={{ alignItems: 'flex-start' }}>
              <div className="stack s grow"><span className="eyebrow">{fmtDate(j.date)}</span>
                {edit?.id === j.id ? <><textarea className="textarea" aria-label="Edit entry" value={edit.text} onChange={e => setEdit({ ...edit, text: e.target.value })} /><div className="hstack"><button className="btn sm primary" disabled={busy || !edit.text.trim()} onClick={() => void run(async () => { if (await saveEntry(edit)) { setEdit(null); say('Entry updated'); } })}>Save</button><button className="btn sm" onClick={() => setEdit(null)}>Cancel</button></div></>
                  : <p style={{ fontFamily: 'var(--font-display)', fontSize: 18, lineHeight: 1.6 }}>{j.text}</p>}
              </div>
              {edit?.id !== j.id && <RowActions name={`entry from ${fmtDate(j.date)}`} onEdit={() => setEdit(j)} onDelete={() => setDel(j)} />}
            </div>))}{journal.length === 0 && <Empty title="No entries yet" text="Write your first private note." />}</div></section>
      </div>
      <Confirm open={!!del} title="Delete this entry?" onYes={() => { if (del) { deleteEntry(del.id); say('Entry deleted'); } }} onClose={() => setDel(null)} />
    </Page>
  );
}
