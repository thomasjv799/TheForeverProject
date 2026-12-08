import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useMotionValue, useTransform, animate } from 'motion/react';
import { Plus, Pencil } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Rings, Ring, Group, Row, GroupTitle, SwipeRow, Check, Avatar, Avatars, useIsMobile, CountUp, WithContext, toast } from '../ui';
import { useStore } from '../store';
import { useUI } from '../uistate';
import { project, rubber, springTo, nearest, VelocityTracker, clamp } from '../physics';
import { TaskRow, Widget, urgencyColor, relDue, fnName, pctOf, sumSpent, Chip, useChalToday } from '../components';
import { Countdown, ArchMark, LilyMark } from '../countdown';

const nextFn = M.functions.filter(f => f.status === 'upcoming').sort((a, b) => a.date.localeCompare(b.date))[0];
const dow = (iso: string) => M.fmtShort(iso).split(' ')[0];
const dnum = (iso: string) => M.fmtShort(iso).split(' ')[1];

export default function HomePage({ openMore, openAI }: { openMore?: boolean; openAI?: boolean }) {
  const mobile = useIsMobile(); const { set } = useUI();
  useEffect(() => { if (openMore) set({ moreOpen: true }); if (openAI) set({ aiOpen: true }); }, [openMore, openAI]); // eslint-disable-line
  return mobile ? <MobileHome /> : <DesktopHome />;
}

/* ================= Desktop ================= */
function DesktopHome() {
  const { tasks, events, categories, guests, onboardingDismissed, set } = useStore(); const ct = useChalToday(); const ui = useUI(); const nav = useNavigate();
  const [who, setWho] = useState<'thomas' | 'helena' | 'shared'>('thomas'); const [day, setDay] = useState<string | null>(null);
  const week = useMemo(() => Array.from({ length: 7 }, (_, i) => { const [y, m, d] = M.workspace.today.split('-').map(Number); const n = new Date(y, m - 1, d + i); return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`; }), []);
  const evs = events.filter(e => (day ? e.date === day : M.daysUntil(e.date) >= 0 && M.daysUntil(e.date) <= 40)).sort((a, b) => a.date.localeCompare(b.date)).slice(0, day ? 20 : 7);
  const open = tasks.filter(t => t.status !== 'done');
  const shown = open.filter(t => who === 'shared' ? t.owners.length > 1 : who === 'thomas' ? t.owners.includes('thomas') && t.owners.length === 1 : t.owners.includes('helena') && t.owners.length === 1).sort((a, b) => a.due.localeCompare(b.due)).slice(0, 6);
  const done = ct.done;
  const spent = categories.reduce((a, c) => a + sumSpent(c), 0); const total = categories.reduce((a, c) => a + c.budget, 0);
  const confirmedPct = pctOf(M.guestSummary.confirmed, M.guestSummary.invited);
  return (
    <Page title="Home" eyebrow={M.fmtShort(M.workspace.today)} testId="home-desktop">
      {!onboardingDismissed && <div className="card hstack" style={{ marginBottom: 14, background: 'var(--rose-t)' }}><span className="grow"><b>Finish setting up your plan</b><div className="sub">Six quick steps to tailor events, budget and your private prep.</div></span><button className="btn sm press" onClick={() => nav('/onboarding')}>Continue setup</button><button className="btn sm gray press" onClick={() => set({ onboardingDismissed: true })}>Dismiss</button></div>}
      <div className="desk-two">
        <Widget title={<span className="hstack" style={{ gap: 6 }}><LilyMark size={16} />{M.fmtShort(M.workspace.weddingDate)} 2027 · 11:00 AM</span>} style={{ gridColumn: 'span 5' }} testId="countdown">
          <Countdown size={54} />
          <div className="kasavu-rule" style={{ margin: '14px 0 10px' }} />
          <div className="hstack" style={{ gap: 8, alignItems: 'flex-start' }}><ArchMark size={22} /><div><div style={{ fontWeight: 600 }}>{M.workspace.church}</div><div className="sub">{M.workspace.place} · Holy Matrimony, Wedding Mass</div></div></div>
          <div className="sub" style={{ marginTop: 10, fontStyle: 'normal' }} data-testid="verse">“{M.workspace.verse.text}” <span className="tiny">{M.workspace.verse.ref}</span></div>
          <div style={{ marginTop: 10 }}><Chip tone="sage">{nextFn.name} in {M.daysUntil(nextFn.date)} days · {M.fmtShort(nextFn.date)}</Chip></div>
        </Widget>
        <Widget title="Readiness" style={{ gridColumn: 'span 3' }} testId="readiness">
          <div className="hstack" style={{ gap: 14 }}>
            <Rings size={112} rings={[{ pct: M.readiness.overall, color: '#B08D57' }, { pct: M.readiness.modules[0].pct, color: '#7A8B6F' }, { pct: M.readiness.modules[1].pct, color: '#C9A15B' }]} label={`Readiness ${M.readiness.overall} percent`}><span className="num" style={{ fontSize: 22 }}>{M.readiness.overall}%</span></Rings>
            <div className="tiny" style={{ lineHeight: 1.9 }}>{M.readiness.modules.slice(0, 3).map(m => <div key={m.label}>{m.label} <b>{m.pct}%</b></div>)}<div style={{ color: 'var(--sage)', fontWeight: 600 }}>+{M.readiness.change} this week</div></div>
          </div>
        </Widget>
        <Widget title={`Forever Challenge · Day ${M.challenge.day}`} style={{ gridColumn: 'span 4' }} testId="challenge-widget" right={<button className="link press" onClick={() => nav('/challenge')}>Open</button>}>
          <div className="hstack" style={{ gap: 16 }}>
            <div style={{ textAlign: 'center' }}><Ring size={74} pct={pctOf(done, ct.total)} color="var(--thomas)"><b>{done}/{ct.total}</b></Ring><div className="tiny">You</div></div>
            <div style={{ textAlign: 'center' }}><Ring size={74} pct={pctOf(M.challenge.partnerSummary.done, M.challenge.partnerSummary.total)} color="var(--helena)" delay={0.1}><b>{M.challenge.partnerSummary.done}/{M.challenge.partnerSummary.total}</b></Ring><div className="tiny">Helena</div></div>
            <div><div className="num" style={{ fontSize: 30 }}>{M.challenge.streak}</div><div className="tiny">day joint streak</div></div>
          </div>
        </Widget>

        <Widget title="This week" style={{ gridColumn: 'span 12' }} testId="week-strip" right={day ? <button className="link press" onClick={() => setDay(null)}>Clear filter</button> : <span className="tiny">Tap a day to filter</span>}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
            {week.map(d => { const has = events.filter(e => e.date === d); const sel = day === d; return (
              <button key={d} className="press" data-testid={'day-' + d} aria-pressed={sel} onClick={() => setDay(sel ? null : d)} style={{ padding: '8px 0', borderRadius: 14, background: sel ? 'var(--rose)' : d === M.workspace.today ? 'var(--rose-t)' : 'var(--fill)', color: sel ? '#fff' : 'inherit', textAlign: 'center' }}>
                <div className="tiny" style={{ color: sel ? 'rgba(255,255,255,.8)' : undefined, fontWeight: 600 }}>{dow(d)}</div><div className="num" style={{ fontSize: 20 }}>{dnum(d)}</div>
                <div style={{ display: 'flex', justifyContent: 'center', gap: 3, height: 7 }}>{has.map(e => <i key={e.id} className="dot" style={{ width: 6, height: 6, background: sel ? '#fff' : urgencyColor(e.date) }} />)}</div>
              </button>); })}
          </div>
        </Widget>

        <div style={{ gridColumn: 'span 7' }}>
          <GroupTitle right={<button className="link press" data-testid="add-event" onClick={() => ui.set({ eventSheet: 'new' })}><Plus size={14} style={{ verticalAlign: -2 }} /> Event</button>}>{day ? `Events on ${M.fmtShort(day)}` : 'Upcoming'}</GroupTitle>
          <Group testId="event-list">
            {evs.length === 0 && <Row><span className="sub">Nothing planned. Tap + Event to add one.</span></Row>}
            {evs.map(e => (
              <Row key={e.id} onClick={() => ui.set({ eventSheet: e.id })} testId={'ev-row-' + e.id}>
                <div style={{ width: 40, textAlign: 'center' }}><div className="tiny" style={{ color: urgencyColor(e.date), fontWeight: 700 }}>{dow(e.date).toUpperCase()}</div><div className="num" style={{ fontSize: 20 }}>{dnum(e.date)}</div></div>
                <div className="grow"><div className="t">{e.title}</div><div className="s">{[e.time, e.place].filter(Boolean).join(' · ')}</div></div>
                <Avatars ids={e.who} size={22} /><Pencil size={14} color="var(--ink3)" />
              </Row>))}
          </Group>
        </div>
        <div style={{ gridColumn: 'span 5' }}>
          <GroupTitle right={<Segmented value={who} onChange={setWho} testId="task-who" options={[{ value: 'thomas', label: 'Mine' }, { value: 'helena', label: "Helena's" }, { value: 'shared', label: 'Shared' }]} />}>Tasks</GroupTitle>
          <Group>{shown.length === 0 ? <Row><span className="sub">All clear.</span></Row> : shown.map(t => <TaskRow key={t.id} t={t} onOpen={() => nav('/tasks/' + t.id)} compact />)}</Group>
        </div>

        <Widget title="Budget" style={{ gridColumn: 'span 4' }} right={<button className="link press" onClick={() => nav('/budget')}>Open</button>}>
          <div className="hstack" style={{ gap: 14 }}><Ring size={80} pct={pctOf(spent, total)} color="var(--sage)"><b style={{ fontSize: 15 }}>{pctOf(spent, total)}%</b></Ring><div><div className="num" style={{ fontSize: 24 }}>{M.inr(spent)}</div><div className="tiny">spent of {M.inr(total)}</div><div className="tiny" style={{ color: 'var(--rose)', fontWeight: 600 }}>{M.inr(M.upcomingPayments.slice(0, 2).reduce((a, p) => a + p.amount, 0))} due soon</div></div></div>
        </Widget>
        <Widget title="Guests" style={{ gridColumn: 'span 4' }} right={<button className="link press" onClick={() => nav('/guests')}>Open</button>}>
          <div className="num" style={{ fontSize: 30 }}>{M.guestSummary.confirmed}<span className="sub" style={{ fontWeight: 500, letterSpacing: 0 }}> of {M.guestSummary.invited}</span></div>
          <div className="bar" style={{ margin: '8px 0' }}><i style={{ width: confirmedPct + '%', background: 'var(--sage)' }} /></div>
          <div className="tiny">{M.guestSummary.pending} pending · {M.guestSummary.declined} declined · {guests.filter(g => g.accommodation.needed).length} need a room · {guests.filter(g => g.pickup.needed).length} need pickup</div>
        </Widget>
        <Widget title="Activity" style={{ gridColumn: 'span 4' }}>
          <div className="stack" style={{ gap: 10 }}>{M.activity.map((a, i) => <div key={i} className="hstack" style={{ alignItems: 'flex-start' }}><Avatar id={a.by} size={24} /><div className="grow" style={{ fontSize: 13.5 }}><b>{M.member(a.by)?.short}</b> {a.text}<div className="tiny">{a.ago}</div></div></div>)}</div>
        </Widget>
      </div>
    </Page>
  );
}

/* ================= Mobile ================= */
type Item = { key: string; date: string; title: string; meta: string; task?: M.Task; color: string };

function MobileHome() {
  const { tasks, events, categories } = useStore(); const ui = useUI(); const ct = useChalToday();
  const boxRef = useRef<HTMLDivElement>(null); const [H, setH] = useState(() => (typeof window !== 'undefined' ? window.innerHeight - 83 : 700));
  useLayoutEffect(() => { const el = boxRef.current; if (!el) return; const f = () => setH(el.offsetHeight); f(); const ro = new ResizeObserver(f); ro.observe(el); return () => ro.disconnect(); }, []);
  const D = useMemo(() => ({ full: 56, half: Math.round(H * 0.5), peek: H - 236 }), [H]);
  const y = useMotionValue(D.peek); const placed = useRef(false);
  useLayoutEffect(() => { if (!placed.current) { y.set(D.peek); placed.current = true; } }, [D]); // eslint-disable-line
  const [detent, setDetent] = useState<'peek' | 'half' | 'full'>('peek');
  useEffect(() => y.on('change', v => { const n = nearest(v, [D.full, D.half, D.peek]); setDetent(n === D.full ? 'full' : n === D.half ? 'half' : 'peek'); }), [D, y]);
  const scale = useTransform(y, [D.full, D.peek], [0.94, 1]); const radius = useTransform(y, [D.full, D.peek], [20, 0]); const scrim = useTransform(y, [D.full, D.peek], [0.28, 0]);
  const drag = useRef<{ y0: number; s0: number } | null>(null); const vt = useRef(new VelocityTracker()); const moved = useRef(false);
  const dn = (e: React.PointerEvent) => { y.stop(); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); drag.current = { y0: e.clientY, s0: y.get() }; moved.current = false; vt.current.reset(y.get()); };
  const mv = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return; const dy = e.clientY - d.y0; if (Math.abs(dy) > 4) moved.current = true;
    let raw = d.s0 + dy; // 1:1 with the finger, rubber-band past the ends
    if (raw < D.full) raw = D.full - rubber(D.full - raw, H); if (raw > D.peek) raw = D.peek + rubber(raw - D.peek, H);
    y.set(raw); vt.current.push(raw);
  };
  const up = () => { if (!drag.current) return; drag.current = null; const v = vt.current.get(); const projected = y.get() + project(v); springTo(y, nearest(projected, [D.full, D.half, D.peek]), v); };
  const cycle = () => { if (moved.current) { moved.current = false; return; } const t = nearest(y.get(), [D.full, D.half, D.peek]); springTo(y, t === D.peek ? D.half : t === D.half ? D.full : D.peek, 0); };

  // Pull-to-refresh style rubber band on the background list
  const py = useMotionValue(0); const pd = useRef<{ y0: number } | null>(null); const [upd, setUpd] = useState('');
  const pdn = (e: React.PointerEvent) => { if (detent !== 'peek') return; pd.current = { y0: e.clientY }; };
  const pmv = (e: React.PointerEvent) => { if (!pd.current) return; const dy = e.clientY - pd.current.y0; if (dy > 6) { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); py.set(rubber(dy, 400, 0.5)); } };
  const pup = () => { if (!pd.current) return; pd.current = null; const hit = py.get() > 50; springTo(py, 0, 0); if (hit) { setUpd('Updating…'); setTimeout(() => { setUpd('Updated just now'); setTimeout(() => setUpd(''), 1800); }, 500); } };

  const open = tasks.filter(t => t.status !== 'done');
  const items: Item[] = [
    ...events.filter(e => M.daysUntil(e.date) >= 0).map(e => ({ key: e.id, date: e.date, title: e.title, meta: [e.time, e.place].filter(Boolean).join(' · '), color: urgencyColor(e.date) })),
    ...open.filter(t => M.daysUntil(t.due) <= 30).map(t => ({ key: t.id, date: M.daysUntil(t.due) < 0 ? M.workspace.today : t.due, title: t.title, meta: (M.daysUntil(t.due) < 0 ? 'Overdue · ' : '') + (fnName(t.functionId) ?? 'Task'), task: t, color: M.daysUntil(t.due) < 0 ? 'var(--red)' : urgencyColor(t.due) })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const groups = [['Next 3 days', (d: number) => d <= 3], ['This week', (d: number) => d > 3 && d <= 7], ['This month', (d: number) => d > 7]] as const;
  const done = ct.done; const spent = categories.reduce((a, c) => a + sumSpent(c), 0);
  const label = detent === 'full' ? 'This month' : detent === 'half' ? 'This week' : 'Next 3 days';

  return (
    <div ref={boxRef} className="page mobile" data-testid="home-mobile" style={{ overflow: 'hidden' }}>
      <motion.div style={{ position: 'absolute', inset: 0, scale, borderRadius: radius, transformOrigin: '50% 0', background: 'var(--bg)', overflow: 'hidden', touchAction: 'none' }} onPointerDown={pdn} onPointerMove={pmv} onPointerUp={pup} onPointerCancel={pup}>
        <div className="tiny" style={{ position: 'absolute', top: 18, left: 0, right: 0, textAlign: 'center', fontWeight: 600 }} data-testid="refresh-label">{upd || 'Pull to refresh'}</div>
        <motion.div style={{ y: py, padding: '54px 16px 0' }} className="stack">
          <div className="titlebar" style={{ margin: 0 }}><div className="grow"><div className="eyebrow">{M.fmtShort(M.workspace.today)}</div><h1 className="large-title">Home</h1></div><Avatar id="thomas" size={36} /></div>
          <section className="card" data-testid="countdown">
            <div className="tiny hstack" style={{ fontWeight: 600, gap: 6 }}><LilyMark size={14} />Sat 30 Jan 2027 · 11:00 AM</div>
            <div style={{ marginTop: 8 }}><Countdown size={38} /></div>
            <div className="kasavu-rule" style={{ margin: '12px 0 8px' }} />
            <div style={{ fontWeight: 600, fontSize: 14 }}>{M.workspace.church}</div><div className="tiny">{M.workspace.place}</div>
            <div className="sub" style={{ marginTop: 8, fontSize: 13 }} data-testid="verse">“{M.workspace.verse.text}” <span className="tiny">{M.workspace.verse.ref}</span></div>
          </section>
          <div className="grid" style={{ gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <section className="card" style={{ padding: 14 }}><div className="tiny" style={{ fontWeight: 600 }}>Readiness</div><div style={{ display: 'grid', placeItems: 'center', margin: '6px 0' }}><Rings size={92} rings={[{ pct: M.readiness.overall, color: '#B08D57' }, { pct: M.readiness.modules[1].pct, color: '#7A8B6F' }, { pct: M.readiness.modules[3].pct, color: '#C9A15B' }]}><b style={{ fontSize: 17 }}>{M.readiness.overall}%</b></Rings></div></section>
            <section className="card" style={{ padding: 14 }}><div className="tiny" style={{ fontWeight: 600 }}>Challenge · Day {M.challenge.day}</div><div className="hstack" style={{ justifyContent: 'center', gap: 6, margin: '10px 0 4px' }}><Ring size={52} stroke={7} pct={pctOf(done, ct.total)} color="var(--thomas)" /><Ring size={52} stroke={7} pct={pctOf(M.challenge.partnerSummary.done, M.challenge.partnerSummary.total)} color="var(--helena)" delay={0.1} /></div><div className="num" style={{ fontSize: 20 }}>{M.challenge.streak} <span className="tiny" style={{ fontWeight: 500 }}>day streak</span></div><div className="tiny">You {done}/{ct.total} · Helena {M.challenge.partnerSummary.done}/{M.challenge.partnerSummary.total}</div></section>
          </div>
          <section className="card hstack" style={{ padding: '14px 16px' }}><div className="grow"><div className="tiny" style={{ fontWeight: 600 }}>Spent</div><div className="num" style={{ fontSize: 20 }}>{M.inr(spent)}</div></div><div className="grow"><div className="tiny" style={{ fontWeight: 600 }}>Guests</div><div className="num" style={{ fontSize: 20 }}>{M.guestSummary.confirmed}</div><div className="tiny">{M.guestSummary.pending} pending</div></div></section>
        </motion.div>
      </motion.div>
      <motion.div aria-hidden style={{ position: 'absolute', inset: 0, background: '#000', opacity: scrim, pointerEvents: 'none' }} />
      <motion.section aria-label="Up next" data-testid="upnext" data-detent={detent} className="glass-strong" style={{ position: 'absolute', left: 0, right: 0, top: 0, height: H, y, borderRadius: '22px 22px 0 0', boxShadow: '0 -8px 30px rgba(0,0,0,.14)', background: 'var(--surface2)' }}>
        <div data-testid="upnext-handle" className="dragzone" onPointerDown={dn} onPointerMove={mv} onPointerUp={up} onPointerCancel={up} style={{ padding: '8px 20px 10px', userSelect: 'none' }}>
          <button type="button" onClick={cycle} aria-label={detent === 'full' ? 'Collapse sheet' : 'Expand sheet'} style={{ display: 'block', margin: '0 auto', width: 60, height: 20 }}><span style={{ display: 'block', margin: '0 auto', width: 36, height: 5, borderRadius: 3, background: 'var(--ink3)', opacity: .6 }} /></button>
          <div className="hstack" style={{ marginTop: 4, alignItems: 'baseline' }}><h2 className="grow" style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.018em' }}>Up next</h2><span className="tiny" data-testid="detent-name">{label}</span></div>
        </div>
        <div style={{ padding: '0 16px', overflowY: detent === 'full' ? 'auto' : 'hidden', height: H - D.full - 36, paddingBottom: 100, touchAction: 'pan-y', overscrollBehavior: 'contain' }}>
          {groups.map(([name, test]) => {
            const g = items.filter(i => test(M.daysUntil(i.date))); if (!g.length) return null;
            return <div key={name}><GroupTitle>{name}</GroupTitle><Group>{g.map(i => i.task ? <TaskRow key={i.key} t={i.task} compact /> : (
              <Row key={i.key} onClick={() => ui.set({ eventSheet: i.key })}><div style={{ width: 36, textAlign: 'center' }}><div className="tiny" style={{ color: i.color, fontWeight: 700 }}>{dow(i.date).toUpperCase()}</div><div className="num" style={{ fontSize: 18 }}>{dnum(i.date)}</div></div><div className="grow"><div className="t">{i.title}</div><div className="s">{i.meta}</div></div></Row>))}</Group></div>;
          })}
        </div>
      </motion.section>
    </div>
  );
}
export { animate, clamp, toast, WithContext, SwipeRow, Check, relDue };
