import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { MapPin, Shirt, CalendarDays, ChevronLeft, ChevronRight, TriangleAlert, Plus } from 'lucide-react';
import { fmtDate, fmtShort, member, boards, inr, shoppingStages, type WeddingFunction, type CalendarEvent, type MemberId } from '@mock';
import { functions, guestSummary, runSheets, me, partner, short, insights } from '../data/live';
import { daysUntil, urgency, TODAY } from '../data/source';
import { useStore, uid } from '../store';
import { done } from '../hooks';
import { isFunctionRow } from '@data/calendarApi';
import { Avatar, AvatarStack, Bar, FormModal, InsightCard, PageHeader, Pill, Ring, Seg, Tabs, Empty, type FieldSpec } from '../components/ui';
import { catSpent, budgetTotals, urgencyColor } from '../lib';

function FnCard({ f }: { f: WeddingFunction }) {
  const nav = useNavigate();
  const done = f.status === 'done';
  return (
    <button className="card" style={{ textAlign: 'left', minWidth: 250, borderTop: `3px solid ${f.color}`, opacity: done ? 0.75 : 1 }} onClick={() => nav('/events/' + f.id)} aria-label={`Open ${f.name}`}>
      <div className="flex jc-b ai-s"><div><div className="h2">{f.name}</div><div className="small muted">{fmtDate(f.date)} · {f.time}</div></div><Ring pct={f.readiness} size={52} stroke={5} color={f.color}><b className="tiny">{f.readiness}%</b></Ring></div>
      <div className="small ink2 mt12 flex ai-c g6"><MapPin size={13} />{f.venue}</div>
      <div className="small ink2 mt4 flex ai-c g6"><Shirt size={13} />{f.dressCode}<span className="flex g4" style={{ marginLeft: 'auto' }}>{f.swatches.map(s => <i key={s} style={{ width: 14, height: 14, borderRadius: '50%', background: s, border: '1px solid var(--line)' }} />)}</span></div>
      <div className="flex jc-b small mt12"><span className="muted">{f.confirmed}/{f.invited} confirmed</span>{done ? <Pill kind="sage">Done</Pill> : <Pill kind={urgency(f.date) === 'now' ? 'rose' : ''}>in {daysUntil(f.date)}d</Pill>}</div>
    </button>
  );
}

export function Events() {
  const evIns = insights.filter(i => i.scope === 'events');
  return (
    <div className="page">
      <PageHeader title="Events" sub="Six functions and church milestones, one readiness score each." actions={<Link className="btn" to="/events/calendar"><CalendarDays size={14} />Calendar</Link>} />
      <div className="card mb16" style={{ background: 'var(--gold-t)', border: 0 }} data-testid="needs-attention">
        <div className="flex ai-c g8 mb8"><TriangleAlert size={16} color="var(--gold)" /><span className="h3">Needs attention</span></div>
        <div className="flex col g8">{evIns.map((i, k) => <InsightCard key={k} i={{ ...i, severity: 'info' }} />)}</div>
      </div>
      <div className="flex g12" style={{ overflowX: 'auto', paddingBottom: 8 }}>{functions.map(f => <FnCard key={f.id} f={f} />)}</div>
    </div>
  );
}

type Tab = 'run' | 'guests' | 'tasks' | 'vendors' | 'budget' | 'shop' | 'inspo';
export function EventDetail() {
  const { id = '' } = useParams(); const f = functions.find(x => x.id === id);
  const [tab, setTab] = useState<Tab>('run');
  const { tasks, guests, budget, vendors, shopping } = useStore();
  if (!f) return <div className="page"><Empty title="No such event" action={<Link className="btn" to="/events">Back to events</Link>} /></div>;
  const rs = runSheets[f.id] ?? [];
  const ft = tasks.filter(t => t.functionId === f.id);
  const rsvpCount = (k: string) => guests.filter(g => g.rsvp[f.id] === k).reduce((a, g) => a + g.headcount, 0);
  const bt = budgetTotals(budget.categories); void bt; void catSpent;
  const board = boards.find(b => b.functionId === f.id);
  return (
    <div className="page">
      <Link to="/events" className="small muted flex ai-c g4 mb8"><ChevronLeft size={14} />All events</Link>
      <PageHeader title={f.name} sub={<>{fmtDate(f.date)} · {f.time} · {f.venue} · Dress code: {f.dressCode}</>} actions={<><span className="flex g4">{f.swatches.map(s => <i key={s} style={{ width: 22, height: 22, borderRadius: '50%', background: s, border: '1px solid var(--line)' }} />)}</span><Ring pct={f.readiness} size={56} color={f.color}><b className="tiny">{f.readiness}%</b></Ring></>} />
      <Tabs value={tab} onChange={setTab} options={[{ v: 'run', label: 'Run-sheet' }, { v: 'guests', label: 'Guests' }, { v: 'tasks', label: `Tasks (${ft.length})` }, { v: 'vendors', label: 'Vendors' }, { v: 'budget', label: 'Budget' }, { v: 'shop', label: 'Shopping' }, { v: 'inspo', label: 'Inspiration' }]} />
      {tab === 'run' && (rs.length ? <div className="card flat"><table className="tbl"><thead><tr><th>Time</th><th>Segment</th><th>Notes</th><th>Owner</th><th>Status</th></tr></thead><tbody>{rs.map((r, i) => <tr key={i}><td className="num nowrap">{r.time}</td><td className="med">{r.segment}</td><td className="muted">{r.note}</td><td>{member(r.owner) ? <span className="flex ai-c g6"><Avatar id={r.owner} size={20} />{member(r.owner)!.short}</span> : r.owner}</td><td><Pill kind={r.status === 'confirmed' ? 'sage' : r.status === 'draft' ? 'gold' : ''}>{r.status}</Pill></td></tr>)}</tbody></table></div> : <Empty sub="No run-sheet for this one; it has its own checklist in Tasks." />)}
      {tab === 'guests' && !f.guestEvent && <Empty title="Not a guest event" sub="No RSVPs here: this is a church milestone for the two of you." />}
      {tab === 'guests' && f.guestEvent && <div className="grid g4c">{(['yes', 'maybe', 'pending', 'no'] as const).map(k => <div key={k} className="card"><Pill kind={k}>{k}</Pill><div className="disp num" style={{ fontSize: 34, marginTop: 6 }}>{rsvpCount(k)}</div><div className="tiny muted">heads on the guest list</div></div>)}<div className="card" style={{ gridColumn: '1 / -1' }}><div className="small">{f.confirmed} of {f.invited} confirmed overall ({Math.round((f.confirmed / f.invited) * 100)}%). Whole-wedding pending: {guestSummary.pending}.</div><Bar pct={(f.confirmed / f.invited) * 100} color={f.color} /></div></div>}
      {tab === 'tasks' && (ft.length ? <div className="card">{ft.map(t => <div key={t.id} className="row-line small"><span className={'check' + (t.status === 'done' ? ' on' : '')} /><Link to={'/tasks?open=' + t.id} className="grow">{t.title}</Link><AvatarStack ids={t.owners} size={20} /><span className="muted">{fmtShort(t.due)}</span></div>)}</div> : <Empty />)}
      {tab === 'vendors' && <div className="card">{vendors.filter(v => v.functions.includes(f.id)).map(v => <div key={v.id} className="row-line small"><Link to={'/vendors/' + v.id} className="grow med">{v.name}</Link><span className="muted">{v.category}</span><Pill kind={v.status === 'booked' ? 'sage' : 'gold'}>{v.status}</Pill></div>)}{!vendors.some(v => v.functions.includes(f.id)) && <Empty sub="No vendors linked yet." />}</div>}
      {tab === 'budget' && <div className="card"><div className="small ink2">Spend linked to {f.name} follows the budget sheet categories. Open the sheet to allocate more.</div><div className="mt12"><Link className="btn" to="/budget">Open budget</Link></div></div>}
      {tab === 'shop' && <div className="card">{shopping.filter(s => s.functionId === f.id && s.hiddenFrom !== me).map(s => <div key={s.id} className="row-line small"><i style={{ width: 28, height: 28, borderRadius: 8, background: s.tint }} /><span className="grow">{s.title}</span><span className="muted">{inr(s.price)}</span><Pill>{shoppingStages.find(x => x.id === s.stage)?.label}</Pill></div>)}{!shopping.some(s => s.functionId === f.id) && <Empty />}</div>}
      {tab === 'inspo' && (board ? <div className="flex g8 wrap">{board.images.map(im => <div key={im.id} style={{ width: 150, height: 150 * (1 / im.ratio) + 20, background: im.tint, borderRadius: 12 }} className="small flex ai-e" ><span style={{ padding: 8, color: '#fff', textShadow: '0 1px 2px rgba(0,0,0,.4)' }}>{im.caption}</span></div>)}</div> : <Empty sub="No board for this event yet." />)}
    </div>
  );
}

const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** Who an entry is for: both of us, or one partner (the form's select, by member id). */
const eventFields = (): FieldSpec[] => [
  { key: 'title', label: 'Title', span: 2 }, { key: 'date', label: 'Date', type: 'date' }, { key: 'time', label: 'Time', placeholder: '5:00 PM' },
  { key: 'place', label: 'Place' },
  { key: 'who', label: 'Who', type: 'select', options: [{ v: 'both', label: 'Both of us' }, { v: me, label: short(me) }, { v: partner, label: short(partner) }] },
];
/** A function itself (the API's function rows, the mock's `fn-` ids): planned on its own page, not edited here. */
const isFunction = (e: CalendarEvent) => isFunctionRow(e) || (!!e.functionId && e.id === `fn-${e.functionId}`);
type EventForm = { title: string; date: string; time: string; place: string; who: string };
const formOf = (e: CalendarEvent): EventForm => ({
  title: e.title, date: e.date, time: e.time ?? '', place: e.place ?? '', who: e.who.length === 1 ? e.who[0] : 'both',
});

export function EventCalendar() {
  const [m, setM] = useState({ y: Number(TODAY.slice(0, 4)), mo: Number(TODAY.slice(5, 7)) - 1 }); // opens on this month
  const [sel, setSel] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ ev?: CalendarEvent; date: string } | null>(null);
  const { tasks, calendar, upsert, remove } = useStore();
  const first = new Date(m.y, m.mo, 1); const days = new Date(m.y, m.mo + 1, 0).getDate(); const lead = (first.getDay() + 6) % 7;
  const iso = (d: number) => `${m.y}-${String(m.mo + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const evs = (d: string) => calendar.filter(e => e.date === d);
  const selEvs = sel ? evs(sel) : [];
  const step = (n: number) => setM(x => { const d = new Date(x.y, x.mo + n, 1); return { y: d.getFullYear(), mo: d.getMonth() }; });
  const save = (v: EventForm) => {
    const title = v.title.trim(); if (!title || !v.date) return;
    const old = edit?.ev;
    const who: MemberId[] = v.who === 'both' ? [me, partner] : [v.who as MemberId];
    const ev: CalendarEvent = { ...old, id: old?.id ?? uid('ev'), title, date: v.date, who, ...(v.time.trim() ? { time: v.time.trim() } : { time: undefined }), ...(v.place.trim() ? { place: v.place.trim() } : { place: undefined }) };
    upsert('calendar', JSON.parse(JSON.stringify(ev)) as CalendarEvent);
    setSel(v.date); done(old ? 'Event updated' : 'Event added');
  };
  return (
    <div className="page">
      <Link to="/events" className="small muted flex ai-c g4 mb8"><ChevronLeft size={14} />All events</Link>
      <PageHeader title="Calendar" sub="Functions, appointments and task deadlines." actions={<div className="flex ai-c g8"><button className="btn icon" aria-label="Previous month" onClick={() => step(-1)}><ChevronLeft size={15} /></button><span className="h2" style={{ minWidth: 150, textAlign: 'center' }}>{first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</span><button className="btn icon" aria-label="Next month" onClick={() => step(1)}><ChevronRight size={15} /></button><button className="btn primary" onClick={() => setEdit({ date: sel ?? TODAY })}><Plus size={14} />New event</button></div>} />
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1fr)', gap: 16 }}>
        <div className="card flat">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7,1fr)' }}>{WD.map(w => <div key={w} className="eyebrow" style={{ padding: 8, textAlign: 'center', borderBottom: '1px solid var(--line)' }}>{w}</div>)}
            {Array.from({ length: lead }).map((_, i) => <div key={'l' + i} style={{ borderBottom: '1px solid var(--line)', borderRight: '1px solid var(--line)', minHeight: 84 }} />)}
            {Array.from({ length: days }).map((_, i) => { const d = i + 1, k = iso(d), es = evs(k), tk = tasks.filter(t => t.due === k && t.status !== 'done'); return (
              <button key={k} onClick={() => setSel(k)} aria-label={`${k}, ${es.length} events`} style={{ border: 0, borderBottom: '1px solid var(--line)', borderRight: '1px solid var(--line)', minHeight: 84, padding: 5, textAlign: 'left', background: sel === k ? 'var(--rose-t)' : 'transparent', verticalAlign: 'top' }}>
                <div className="tiny" style={{ fontWeight: k === TODAY ? 700 : 400, color: k === TODAY ? 'var(--rose)' : 'var(--ink3)' }}>{d}</div>
                {es.slice(0, 2).map(e => <div key={e.id} className="ell" style={{ fontSize: 10.5, padding: '1px 5px', borderRadius: 4, marginTop: 2, background: urgencyColor(urgency(e.date)), color: '#fff' }}>{e.title}</div>)}
                {tk.length > 0 && <div className="tiny muted mt4">{tk.length} due</div>}
              </button>); })}
          </div>
        </div>
        {sel && <div className="card" data-testid="day-events">
          <div className="card-h"><span className="h3">{fmtShort(sel)}</span><button className="btn sm ghost" onClick={() => setEdit({ date: sel })}><Plus size={13} />Add event</button></div>
          {selEvs.length ? selEvs.map(e => {
            const body = <><span className="grow">{e.title}<span className="muted">{e.time ? ` · ${e.time}` : ''}{e.place ? ` · ${e.place}` : ''}</span></span><AvatarStack ids={e.who} size={20} /></>;
            // Functions are planned on their own page; everything else is edited here.
            return isFunction(e)
              ? <Link key={e.id} to={`/events/${e.functionId}`} className="row-line small" data-testid="day-event">{body}</Link>
              : <button key={e.id} className="row-line small" data-testid="day-event" aria-label={`Edit ${e.title}`} onClick={() => setEdit({ ev: e, date: e.date })} style={{ width: '100%', border: 0, background: 'transparent', color: 'inherit', font: 'inherit', textAlign: 'left', cursor: 'pointer' }}>{body}</button>;
          }) : <div className="small muted">Nothing here, and that's fine.</div>}
        </div>}
      </div>
      {edit && <FormModal open onClose={() => setEdit(null)} title={edit.ev ? 'Edit event' : 'New event'} saveLabel={edit.ev ? 'Save' : 'Add event'} fields={eventFields()}
        initial={edit.ev ? formOf(edit.ev) : { title: '', date: edit.date, time: '', place: '', who: 'both' }}
        onSave={save} onDelete={edit.ev && !edit.ev.functionId ? () => remove('calendar', edit.ev!.id, 'Event') : undefined} />}
    </div>
  );
}
void Seg;
