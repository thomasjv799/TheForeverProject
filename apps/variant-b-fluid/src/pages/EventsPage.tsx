import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion, AnimatePresence, LayoutGroup } from 'motion/react';
import { ChevronLeft, ChevronRight, MapPin, Clock, Shirt } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Ring, Group, Row, GroupTitle, SharedOverlay, Avatar, Avatars, useIsMobile, Empty } from '../ui';
import { useStore, live } from '../store';
import { useUI } from '../uistate';
import { TaskRow, Chip, RsvpPill, urgencyColor, pctOf } from '../components';
import { TODAY, TODAY_YM, daysUntil } from '../data/source';

const runSheet = (id: string) => (live.runSheets[id] ?? []);
const statusTone = { confirmed: 'sage', draft: 'gold', pending: '' } as const;

export default function EventsPage() {
  const { id } = useParams(); const nav = useNavigate(); const [view, setView] = useState<'functions' | 'calendar'>('functions');
  const fn = live.functions.find(f => f.id === id);
  return (
    <Page title="Events" eyebrow="Our space" right={<Segmented value={view} onChange={setView} testId="events-view" options={[{ value: 'functions', label: 'Functions' }, { value: 'calendar', label: 'Calendar' }]} />}>
      <LayoutGroup>
        {view === 'functions' ? (
          <>
            <div className="scrollx" data-testid="function-cards">
              {live.functions.map(f => <FunctionCard key={f.id} f={f} onOpen={() => nav('/events/' + f.id)} />)}
            </div>
            <GroupTitle>Overview</GroupTitle>
            <Group>{live.functions.map(f => <Row key={f.id} onClick={() => nav('/events/' + f.id)}><i className="dot" style={{ background: f.color }} /><div className="grow"><div className="t">{f.name}</div><div className="s">{M.fmtDate(f.date)} · {f.venue}</div></div><Chip tone={f.status === 'done' ? 'sage' : undefined}>{f.status === 'done' ? 'Done' : `${daysUntil(f.date)} days`}</Chip></Row>)}</Group>
          </>
        ) : <MonthCalendar />}
        <AnimatePresence>{fn && <SharedOverlay key={fn.id} layoutId={'fn-' + fn.id} color={fn.color} label={fn.name} onClose={() => nav('/events')}><FunctionDetail f={fn} /></SharedOverlay>}</AnimatePresence>
      </LayoutGroup>
    </Page>
  );
}

function FunctionCard({ f, onOpen }: { f: M.WeddingFunction; onOpen: () => void }) {
  return (
    <motion.button layoutId={'fn-' + f.id} className="press" data-testid={'fn-card-' + f.id} onClick={onOpen} transition={{ type: 'spring', duration: 0.5, bounce: 0.06 }} style={{ width: 246, background: 'var(--surface)', borderRadius: 22, padding: 16, textAlign: 'left', position: 'relative', overflow: 'hidden', display: 'block' }}>
      <div style={{ position: 'absolute', left: 0, top: 0, right: 0, height: 6, background: f.color }} />
      <div className="hstack" style={{ marginTop: 6 }}><div className="grow"><div style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>{f.name}</div><div className="sub">{M.fmtShort(f.date)} · {f.time}</div></div><Ring size={48} stroke={6} pct={f.readiness} color={f.color}><b style={{ fontSize: 11 }}>{f.readiness}%</b></Ring></div>
      <div className="s sub hstack" style={{ margin: '10px 0 6px', gap: 4 }}><MapPin size={13} />{f.venue}</div>
      <div className="hstack" style={{ gap: 6 }}>{f.swatches.map(s => <i key={s} className="dot" style={{ width: 18, height: 18, background: s, border: '1px solid var(--hair)' }} />)}<span className="tiny grow" style={{ textAlign: 'right' }}>{f.confirmed}/{f.invited} guests</span></div>
      {f.status === 'done' && <div style={{ marginTop: 8 }}><Chip tone="sage">Done</Chip></div>}
    </motion.button>
  );
}

function FunctionDetail({ f }: { f: M.WeddingFunction }) {
  const [tab, setTab] = useState('run'); const { tasks, guests, vendors, shopping, boards } = useStore(); const nav = useNavigate();
  const rs = runSheet(f.id); const gs = guests;
  const counts = (['yes', 'maybe', 'no', 'pending'] as const).map(r => [r, gs.filter(g => g.rsvp[f.id] === r).reduce((a, g) => a + g.headcount, 0)] as const);
  const vs = vendors.filter(v => v.functions.includes(f.id)); const ts = tasks.filter(t => t.functionId === f.id); const sh = shopping.filter(s => s.functionId === f.id && s.hiddenFrom !== 'thomas');
  const bs = boards.filter(b => b.functionId === f.id);
  const quote = vs.reduce((a, v) => a + (v.quote ?? 0), 0), paid = vs.reduce((a, v) => a + (v.paid ?? 0), 0);
  const opts = [{ value: 'run', label: 'Run-sheet' }, ...(f.guestEvent ? [{ value: 'guests', label: 'Guests' }] : []), { value: 'tasks', label: 'Tasks' }, { value: 'vendors', label: 'Vendors' }, { value: 'budget', label: 'Budget' }, { value: 'shop', label: 'Shopping' }, { value: 'inspo', label: 'Inspiration' }];
  return (
    <div className="stack" data-testid="event-detail">
      <div><div className="eyebrow" style={{ color: f.color }}>{M.fmtDate(f.date)} · {f.time}</div><h2 className="large-title">{f.name}</h2><div className="sub hstack wrap" style={{ gap: 14, marginTop: 6 }}><span className="hstack" style={{ gap: 4 }}><MapPin size={14} />{f.venue}</span><span className="hstack" style={{ gap: 4 }}><Shirt size={14} />{f.dressCode}</span><span className="hstack" style={{ gap: 4 }}>{f.swatches.map(s => <i key={s} className="dot" style={{ width: 14, height: 14, background: s }} />)}</span></div></div>
      <Segmented value={tab} onChange={setTab} options={opts} testId="event-tabs" />
      {tab === 'run' && (rs.length ? <Group>{rs.map((r, i) => <Row key={i}><div style={{ width: 74 }} className="num"><span style={{ fontSize: 14 }}>{r.time}</span></div><div className="grow"><div className="t">{r.segment}</div><div className="s">{r.note}</div></div>{M.member(r.owner) ? <Avatar id={r.owner} size={24} /> : <span className="tiny">{r.owner}</span>}<Chip tone={statusTone[r.status] || undefined}>{r.status}</Chip></Row>)}</Group> : <Empty>{f.status === 'done' ? 'This one is done.' : 'No run-sheet needed for this milestone.'}</Empty>)}
      {tab === 'guests' && <><div className="grid" style={{ gridTemplateColumns: 'repeat(4,1fr)' }}>{counts.map(([r, n]) => <div key={r} className="card" style={{ padding: 12, textAlign: 'center' }}><div className="num" style={{ fontSize: 24 }}>{n}</div><div className="tiny" style={{ textTransform: 'capitalize' }}>{r}</div></div>)}</div><div className="sub">{f.confirmed} of {f.invited} invited have confirmed overall.</div>{<Group>{gs.slice(0, 8).map(g => <Row key={g.id}><div className="grow"><div className="t">{g.name}</div><div className="s">{g.relation} · {g.headcount}</div></div><RsvpPill r={g.rsvp[f.id] ?? 'pending'} /></Row>)}</Group>}</>}
      {tab === 'tasks' && (ts.length ? <Group>{ts.map(t => <TaskRow key={t.id} t={t} onOpen={() => nav('/tasks/' + t.id)} />)}</Group> : <Empty>No tasks linked.</Empty>)}
      {tab === 'vendors' && (vs.length ? <Group>{vs.map(v => <Row key={v.id} onClick={() => nav('/vendors/' + v.id)}><div className="grow"><div className="t">{v.name}</div><div className="s">{v.category} · {v.nextStep}</div></div><Chip tone={v.status === 'booked' ? 'sage' : 'gold'}>{v.status}</Chip></Row>)}</Group> : <Empty>No vendor booked yet.</Empty>)}
      {tab === 'budget' && <div className="card"><div className="num" style={{ fontSize: 30 }}>{M.inr(quote)}</div><div className="sub">committed with {vs.length} vendors · paid {M.inr(paid)}</div><div className="bar" style={{ marginTop: 10 }}><i style={{ width: pctOf(paid, quote) + '%', background: 'var(--sage)' }} /></div></div>}
      {tab === 'shop' && (sh.length ? <Group>{sh.map(s => <Row key={s.id}><i className="dot" style={{ width: 28, height: 28, borderRadius: 8, background: s.tint }} /><div className="grow"><div className="t">{s.title}</div><div className="s">{s.list} · {M.inr(s.price)}</div></div><Chip tone={s.stage === 'ready' ? 'sage' : undefined}>{M.shoppingStages.find(x => x.id === s.stage)?.label}</Chip></Row>)}</Group> : <Empty>Nothing on the shopping list.</Empty>)}
      {tab === 'inspo' && (bs.length ? <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(110px,1fr))', gap: 8 }}>{bs.flatMap(b => b.images).map(i => <div key={i.id} style={{ background: i.tint, borderRadius: 14, aspectRatio: '1', padding: 8, color: '#fff', fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'flex-end' }}>{i.caption}</div>)}</div> : <Empty>No board yet.</Empty>)}
    </div>
  );
}

function MonthCalendar() {
  const { events } = useStore(); const ui = useUI(); const mobile = useIsMobile();
  const [ym, setYm] = useState<[number, number]>(TODAY_YM); const [sel, setSel] = useState<string | null>(TODAY);
  const first = new Date(ym[0], ym[1], 1); const lead = (first.getDay() + 6) % 7; const dim = new Date(ym[0], ym[1] + 1, 0).getDate();
  const cells = useMemo(() => Array.from({ length: Math.ceil((lead + dim) / 7) * 7 }, (_, i) => { const d = i - lead + 1; return d < 1 || d > dim ? null : `${ym[0]}-${String(ym[1] + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`; }), [ym, lead, dim]);
  const move = (n: number) => { const d = new Date(ym[0], ym[1] + n, 1); setYm([d.getFullYear(), d.getMonth()]); };
  const selEvents = events.filter(e => e.date === sel);
  return (
    <div className="stack" data-testid="month-calendar">
      <div className="card">
        <div className="hstack" style={{ marginBottom: 8 }}><button className="iconbtn press" aria-label="Previous month" onClick={() => move(-1)}><ChevronLeft size={16} /></button><div className="grow" style={{ textAlign: 'center', fontWeight: 700, fontSize: 17 }}>{first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</div><button className="iconbtn press" aria-label="Next month" onClick={() => move(1)}><ChevronRight size={16} /></button></div>
        <div className="cal" style={{ marginBottom: 4 }}>{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <div key={i} className="tiny" style={{ textAlign: 'center', fontWeight: 600 }}>{d}</div>)}</div>
        <div className="cal">{cells.map((c, i) => c ? <button key={i} className={`d press ${c === TODAY ? 'today' : ''} ${c === sel ? 'sel' : ''}`} onClick={() => setSel(c)} style={{ minHeight: mobile ? 44 : 64 }}>{Number(c.slice(8))}<span className="dots">{events.filter(e => e.date === c).map(e => <i key={e.id} style={{ background: e.functionId ? live.functions.find(f => f.id === e.functionId)?.color : urgencyColor(e.date) }} />)}</span></button> : <span key={i} />)}</div>
      </div>
      <GroupTitle>{sel ? M.fmtShort(sel) : ''}</GroupTitle>
      <Group>{selEvents.length ? selEvents.map(e => <Row key={e.id} onClick={() => ui.set({ eventSheet: e.id })}><i className="dot" style={{ background: urgencyColor(e.date) }} /><div className="grow"><div className="t">{e.title}</div><div className="s hstack" style={{ gap: 4 }}>{e.time && <><Clock size={12} />{e.time}</>} {e.place}</div></div><Avatars ids={e.who} size={22} /></Row>) : <Row><span className="sub">No events this day.</span></Row>}</Group>
    </div>
  );
}
