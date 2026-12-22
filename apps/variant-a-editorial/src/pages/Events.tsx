import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Printer, ArrowLeft, Plus, CalendarPlus, Copy, Heart, Pencil } from 'lucide-react';
import { RunSheet } from '../components/RunSheet';
import { Needs } from '../components/Needs';
import { useSlices } from '../loads';
import { inr, fmtDate, daysUntil, todayISO, insights, type WeddingFunction } from '@mock';
import { showMockOnlyTools } from '../components/nav';
import { useStore, mayRead } from '../store';
import { usesApi } from '../data/source';
import { Page, PageHead, Bar, Chip, Tabs, Empty, SectionTitle, ScrollHeading, Arch, KasavuRule, Modal } from '../components/ui';
import { MonthCalendar, EventEditor, newEvent, TaskRow, dateHuman, useMyFunctions } from '../components/shared';
import { useCouple, useIsPartner } from '../people';
import { clock12 } from '../lib';
import { FunctionForm, useMayManageFunctions } from '../components/FunctionForm';

const useSheet = (id?: string) => useStore(s => (id && s.runSheets[id]) || NO_ITEMS);
const NO_ITEMS: never[] = [];

/** "Subscribe to calendar" (#22): the viewer's private .ics link for Google
 * and Apple Calendar. The server keeps only a hash, so the link shows once,
 * when it's made; making a new one replaces (and stops) the old one. */
function SubscribeToCalendar({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { calendarFeed: feed, loadCalendarFeed, makeCalendarFeed, revokeCalendarFeed, say } = useStore();
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const load = async () => { setLoadFailed(false); setLoadFailed(!(await loadCalendarFeed())); };
  // Runs on each open while the link isn't known yet, so a failed load is retried too.
  useEffect(() => { if (open && feed === undefined) void load(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = (act: () => Promise<void>) => async () => { setBusy(true); try { await act(); } finally { setBusy(false); } };
  const copy = async (url: string) => {
    try { await navigator.clipboard.writeText(url); say('Link copied'); }
    catch { say('Couldn\'t copy: select the link and copy it'); }
  };
  const day = (iso: string) => fmtDate(iso.slice(0, 10));
  return (
    <Modal open={open} onClose={onClose} title="Subscribe to calendar"
      foot={feed ? <button className="btn" disabled={busy} onClick={run(revokeCalendarFeed)}>Revoke link</button> : undefined}>
      <p className="small mute" style={{ margin: 0 }}>Your private link puts the functions, appointments and task due dates you can see into Google Calendar or Apple Calendar. It only goes one way: changes made there don't come back here. Anyone with the link sees what you see, so keep it to yourself.</p>
      {feed === undefined ? (loadFailed
          ? <div className="hstack"><span className="small mute">Couldn't load your link.</span><button className="btn" onClick={() => void load()}>Try again</button></div>
          : <div className="small mute">Loading…</div>)
        : feed === null ? <div><button className="btn primary" disabled={busy} onClick={run(makeCalendarFeed)}><CalendarPlus size={14} /> Make my link</button></div>
        : feed.url ? <div className="stack s" data-testid="calendar-feed-url">
            <span className="eyebrow">Your link</span>
            <div className="hstack">
              <input className="input grow" readOnly aria-label="Calendar link" value={feed.url} onFocus={e => e.currentTarget.select()} />
              <button className="btn" onClick={() => void copy(feed.url!)}><Copy size={14} /> Copy</button>
            </div>
            <span className="small mute">This is the only time it's shown. Copy it now; you can make a new one later.</span>
          </div>
        : <div className="stack s">
            <div className="small">You have a link, made {day(feed.createdAt)}{feed.lastFetchedAt ? `, last fetched ${day(feed.lastFetchedAt)}` : ', not fetched yet'}.</div>
            <span className="small mute">It's shown only when it's made. To see it again, make a new one: the old link stops working.</span>
            <div><button className="btn" disabled={busy} onClick={run(makeCalendarFeed)}><CalendarPlus size={14} /> Make a new link</button></div>
          </div>}
      <div className="stack s">
        <span className="eyebrow">Google Calendar</span>
        <span className="small">On a computer, open Google Calendar. Next to “Other calendars”, choose <b>+</b> then <b>From URL</b>, paste the link and choose <b>Add calendar</b>. Google refreshes it on its own schedule, often every few hours, and that can't be sped up.</span>
        <span className="eyebrow">Apple Calendar</span>
        <span className="small">On a Mac, choose <b>File → New Calendar Subscription</b> and paste the link. On an iPhone, open <b>Settings</b>, find Calendar's accounts, then <b>Add Account → Other → Add Subscribed Calendar</b>. Apple lets you choose how often it refreshes, down to every 5 minutes.</span>
      </div>
    </Modal>
  );
}

const inDaysLabel = (date: string) => { const d = daysUntil(date); return d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : `in ${d} days`; };
/** "in 12 days", "Today", "Done", or "Date not fixed yet". */
const whenLabel = (f: WeddingFunction, done: string) => f.status === 'done' ? done : f.date ? inDaysLabel(f.date) : 'Date not fixed yet';
const dateLine = (f: WeddingFunction) => f.date ? [fmtDate(f.date), clock12(f.time)].filter(Boolean).join(' · ') : 'Date not fixed yet';

/** The wedding's mark on a function, or the partner's button to make it The wedding (#33). */
function TheWedding({ f }: { f: WeddingFunction }) {
  const marked = useStore(s => s.workspace.weddingFunctionId === f.id);
  const mark = useStore(s => s.markTheWedding);
  const [busy, setBusy] = useState(false);
  const isPartner = useIsPartner();
  if (marked) return <Chip tone="gold"><span data-testid="the-wedding">The wedding</span></Chip>;
  if (!isPartner) return null;
  return <button className="btn" disabled={busy} onClick={async () => { setBusy(true); try { await mark(f.id); } finally { setBusy(false); } }}><Heart size={14} /> Mark as The wedding</button>;
}

export function EventsPage() {
  const nav = useNavigate();
  const events = useStore(s => s.events);
  const weddingId = useStore(s => s.workspace.weddingFunctionId);
  const functions = useMyFunctions();
  const [sel, setSel] = useState<string>(todayISO);
  const [editing, setEditing] = useState<string | null>(null);
  const [subscribing, setSubscribing] = useState(false);
  const [adding, setAdding] = useState(false);
  const mayManage = useMayManageFunctions();
  const dayEv = events.filter(e => e.date === sel);
  return (
    <Page>
      <PageHead title="Events & functions" sub={`${usesApi ? '' : 'From the pre-marriage course in December to the Wedding Mass and reception on 30 January. '}Click a function for its ${mayManage ? 'run-sheet, guests, tasks and vendors' : mayRead('guests') ? 'run-sheet, guests and tasks' : 'run-sheet and tasks'}.`}>
        <button className="btn" onClick={() => setSubscribing(true)}><CalendarPlus size={14} /> Subscribe to calendar</button>
        {mayManage && <button className="btn" data-testid="add-function" onClick={() => setAdding(true)}><Plus size={14} /> Add function</button>}
        {mayManage && <button className="btn primary" onClick={() => setEditing('new')}><Plus size={14} /> Add event</button>}
      </PageHead>
      <SubscribeToCalendar open={subscribing} onClose={() => setSubscribing(false)} />
      <FunctionForm open={adding} onClose={() => setAdding(false)} />
      <section>
        <div className="timeline-h" data-testid="timeline">
          {functions.map(f => (
            <div key={f.id} className="tl-item" style={{ ['--c' as string]: f.color }} role="link" tabIndex={0} onClick={() => nav(`/events/${f.id}`)} onKeyDown={e => e.key === 'Enter' && nav(`/events/${f.id}`)}>
              <div className="eyebrow">{whenLabel(f, 'Done')}{f.id === weddingId && <> · <span className="gold" data-testid="the-wedding">The wedding</span></>}</div>
              <div className="display" style={{ fontSize: 30 }}>{f.name}</div>
              <div className="small mute">{f.subtitle}</div>
              <div className="small mute">{dateLine(f)}</div>
              <div className="small mute trunc">{f.venue}</div>
              <div className="hstack" style={{ justifyContent: 'space-between' }}><span className="swatches">{f.swatches.map(s => <i key={s} style={{ background: s }} />)}</span>{mayRead('guests') && <span className="small mute">{f.guestEvent ? `${f.confirmed}/${f.invited} guests` : 'No RSVPs'}</span>}</div>
              <Bar pct={f.readiness} tone={f.readiness > 70 ? 'sage' : f.readiness < 35 ? '' : 'gold'} />
              <div className="tiny mute">{f.readiness}% ready · {f.dressCode}</div>
            </div>
          ))}
        </div>
      </section>
      <section className="split">
        <div>
          <ScrollHeading title="Calendar" />
          <MonthCalendar events={events} selected={sel} onSelect={d => { setSel(d); setEditing(null); }} />
        </div>
        <div>
          <ScrollHeading title={dateHuman(sel).replace(/^\w+day, /, '')} />
          {editing === 'new' && <EventEditor event={newEvent(sel)} onClose={() => setEditing(null)} />}
          <div className="rows" data-testid="day-events">
            {dayEv.length === 0 && editing !== 'new' && <Empty title="A quiet day" text="No events on this date yet." action={mayManage && <button className="btn sm" onClick={() => setEditing('new')}>Add one</button>} />}
            {dayEv.map(e => editing === e.id ? <EventEditor key={e.id} event={e} onClose={() => setEditing(null)} /> : <button key={e.id} className="row click" style={{ border: 0, borderBottom: '1px solid var(--line)', background: 'none', textAlign: 'left', width: '100%' }} onClick={() => e.functionId ? nav(`/events/${e.functionId}`) : mayManage && setEditing(e.id)}><div className="grow"><b>{e.title}</b><div className="small mute">{[clock12(e.time ?? ''), e.place].filter(Boolean).join(' · ')}</div></div></button>)}
          </div>
        </div>
      </section>
      {showMockOnlyTools && <section>
        <ScrollHeading title="Needs attention" />
        {insights.filter(i => i.scope === 'events').map((i, k) => <div key={k} className="insight"><Chip tone={i.severity === 'warn' ? 'rose' : 'sage'}>{i.severity === 'warn' ? 'Attention' : 'Info'}</Chip><span>{i.text}</span></div>)}
      </section>}
    </Page>
  );
}

const NoFunction = () => <Page><PageHead title="Function not found" /><Empty title="Nothing to show here" text="It was deleted, or your invite doesn't cover it." action={<Link className="btn" to="/events">Back to events</Link>} /></Page>;

export function EventDetail() {
  const { id = 'wedding' } = useParams();
  const nav = useNavigate();
  const mayManage = useMayManageFunctions();
  const [editing, setEditing] = useState(false);
  const f = useMyFunctions().find(x => x.id === id);
  const sheet = useSheet(f?.id);
  const guests = useStore(s => s.guests); const tasks = useStore(s => s.tasks); const vendors = useStore(s => s.vendors);
  const [tab, setTab] = useState<'run' | 'guests' | 'tasks' | 'vendors' | 'budget'>('run');
  // The figures at the top come from tasks and vendors; the page doesn't wait for them.
  const counted = useSlices(f ? ['tasks', 'vendors'] : []).ready;
  if (!f) return <NoFunction />;
  const rs = (v: string) => guests.filter(g => g.rsvp[f.id] === v);
  const ft = tasks.filter(t => t.functionId === f.id);
  const fv = vendors.filter(v => v.functions.includes(f.id) && v.status !== 'rejected');
  return (
    <Page>
      <div className="stack">
        <Link to="/events" className="small mute"><ArrowLeft size={13} style={{ verticalAlign: -2 }} /> All events</Link>
        <PageHead eyebrow={<span style={{ color: f.color }}>{whenLabel(f, 'Completed')}</span>} title={f.name} sub={`${[f.subtitle, dateLine(f), f.venue].filter(Boolean).join(' · ')}${f.dressCode !== '—' ? ` · Dress code: ${f.dressCode}` : ''}`}>
          <TheWedding f={f} />
          {mayManage && <button className="btn" data-testid="edit-function" onClick={() => setEditing(true)}><Pencil size={14} /> Edit function</button>}
          <span className="swatches">{f.swatches.map(s => <i key={s} style={{ background: s, width: 26, height: 26 }} />)}</span>
          {sheet.length > 0 && <Link to={`/events/${f.id}/programme`} className="btn primary" data-testid="print-programme"><Printer size={14} /> Print order of service</Link>}
        </PageHead>
      </div>
      <FunctionForm open={editing} f={f} onClose={() => setEditing(false)} onDeleted={() => nav('/events')} />
      <div className="grid4" style={{ gap: 24 }}>
        <div className="stat"><b>{f.readiness}%</b><span>ready</span></div>
        {mayRead('guests') && <div className="stat"><b>{f.guestEvent ? `${f.confirmed}/${f.invited}` : '·'}</b><span>{f.guestEvent ? 'guests confirmed' : 'no guest RSVPs'}</span></div>}
        <div className="stat"><b>{counted ? ft.filter(t => t.status !== 'done').length : '·'}</b><span>open tasks</span></div>
        {mayRead('vendors') && <div className="stat"><b>{counted ? fv.length : '·'}</b><span>vendors</span></div>}
      </div>
      <Tabs value={tab} onChange={setTab} options={[{ id: 'run', label: 'Run-sheet' }, ...(mayRead('guests') ? [{ id: 'guests' as const, label: 'Guests' }] : []), { id: 'tasks', label: 'Tasks' }, ...(mayRead('vendors') ? [{ id: 'vendors' as const, label: 'Vendors' }, { id: 'budget' as const, label: 'Budget' }] : [])]} />
      {tab === 'run' && <Needs slices={[`sheet:${f.id}`]}><RunSheet functionId={f.id} sheet={sheet} mayEdit={mayManage} /></Needs>}
      {tab === 'guests' && !f.guestEvent && <Empty title="No guest list for this one" text="Guests aren't invited to this function. To take RSVPs, edit it and turn on “Guests are invited”." />}
      {tab === 'guests' && f.guestEvent && (
        <Needs slices={['guests']}><div className="grid4">
          {(['yes', 'maybe', 'pending', 'no'] as const).map(v => <div key={v} className="stat"><b>{rs(v).length}</b><span>{v === 'yes' ? 'Yes' : v === 'no' ? 'No' : v === 'maybe' ? 'Maybe' : 'Pending'} </span><div className="rows" style={{ marginTop: 8 }}>{rs(v).slice(0, 4).map(g => <div key={g.id} className="row small" style={{ minHeight: 34 }}>{g.name}</div>)}</div></div>)}
        </div></Needs>
      )}
      {tab === 'tasks' && <Needs slices={['tasks']}>{ft.length ? <div className="rows">{ft.map(t => <TaskRow key={t.id} t={t} />)}</div> : <Empty title="No tasks linked" text="Tasks linked to this function will appear here." />}</Needs>}
      {tab === 'vendors' && <Needs slices={['vendors']}>{fv.length ? <div className="rows">{fv.map(v => <Link key={v.id} className="row click" to={`/vendors/${v.id}`}><div className="grow"><b>{v.name}</b><div className="small mute">{v.category} · {v.nextStep}</div></div><Chip tone={v.status === 'booked' ? 'sage' : 'gold'}>{v.status}</Chip><span className="num">{v.quote ? inr(v.quote) : '·'}</span></Link>)}</div> : <Empty title="No vendors yet" text="Link a booked vendor to this function." />}</Needs>}
      {tab === 'budget' && (
        <Needs slices={['vendors']}><div className="stack">
          {fv.filter(v => v.quote).map(v => <div className="row" key={v.id}><span className="grow">{v.name}</span><span className="mute small">{v.category}</span><span className="num">{inr(v.quote!)}</span><span className="num sage">{inr(v.paid ?? 0)} paid</span></div>)}
          {fv.filter(v => v.quote).length === 0 && <Empty title="Nothing budgeted" text="Vendor quotes for this function will total here." />}
          <div className="small mute">Totals are across each vendor's full engagement, not split per function.</div>
        </div></Needs>
      )}
    </Page>
  );
}

export function Programme() {
  const couple = useCouple();
  const { id = 'wedding' } = useParams();
  const f = useMyFunctions().find(x => x.id === id); const nav = useNavigate();
  const sheet = useSheet(f?.id);
  const tagline = useStore(s => s.workspace.tagline);
  if (!f) return <NoFunction />;
  return (
    <div className="page">
      <div className="hstack no-print" style={{ justifyContent: 'space-between' }}>
        <button className="btn" onClick={() => nav(`/events/${f.id}`)}><ArrowLeft size={14} /> Back to {f.name}</button>
        <button className="btn primary" onClick={() => window.print()}><Printer size={14} /> Print / save as PDF</button>
      </div>
      <article className="programme" data-testid="programme" aria-label={`${f.name} programme`}>
        <div style={{ display: 'grid', placeItems: 'center' }}><Arch size={64} /></div>
        <div style={{ letterSpacing: '.3em', fontSize: 13, textTransform: 'uppercase', color: '#8A6A2E', marginTop: 14 }}>{f.id === 'wedding' ? 'The Wedding Mass of' : 'The wedding of'}</div>
        <h1 style={{ fontWeight: 400, fontSize: 56, lineHeight: 1.05, margin: '14px 0 0' }}>{couple.names}</h1>
        <div style={{ fontSize: 30, marginTop: 24, color: '#8A6A2E' }}>{f.name}</div>
        <div style={{ fontFamily: 'var(--font-ui)', fontSize: 14.5, color: 'var(--mute)', marginTop: 8 }}>{f.subtitle && <>{f.subtitle}<br /></>}{f.date ? [dateHuman(f.date), clock12(f.time)].filter(Boolean).join(' · ') : 'Date not fixed yet'}<br />{f.venue}</div>
        <div className="cross-rule" style={{ margin: '34px 0 14px', fontFamily: 'var(--font-ui)', letterSpacing: '.25em', textTransform: 'uppercase', fontSize: 12.5 }}>Order of service</div>
        <div style={{ textAlign: 'left' }}>
          <Needs slices={[`sheet:${f.id}`]}>{sheet.map(r => <div key={r.id} className="p-row"><span style={{ fontWeight: 600, fontSize: 14.5 }}>{clock12(r.time)}</span><div><b>{r.segment}</b><div style={{ fontSize: 14, color: 'var(--mute)' }}>{r.note}</div></div></div>)}</Needs>
        </div>
        {f.dressCode !== '—' && <div style={{ marginTop: 36, fontSize: 15 }}>Dress code · {f.dressCode}</div>}
        <div className="swatches" style={{ justifyContent: 'center', marginTop: 10 }}>{f.swatches.map(s => <i key={s} style={{ background: s, width: 24, height: 24 }} />)}</div>
        <div className="kasavu-rule" style={{ margin: '30px auto 12px', width: 220 }} />
        <div style={{ fontSize: 14, color: 'var(--mute)', fontFamily: 'var(--font-ui)' }}>{['With love and gratitude', tagline].filter(Boolean).join(' · ')}</div>
      </article>
    </div>
  );
}
