import { useState } from 'react';
import { motion } from 'motion/react';
import { Dumbbell, Sun, Salad, WineOff, BookOpen, Camera, Droplets, Minus, Plus, Lock, Bell, Settings2 } from 'lucide-react';
import * as M from '@mock';
import { MPath, Page, Rings, Ring, Group, Row, GroupTitle, Check, Segmented, Sheet, Switch, toast, VisChip } from '../ui';
import { useStore } from '../store';
import { pctOf, Chip } from '../components';
import { challengePresets, challengeTips } from '../data/extra';
import { FUNCTION_ICON_COLORS as C } from '../data/extra';

const ICON: Record<string, [React.ReactNode, string]> = {
  r1: [<Dumbbell size={17} key="a" />, C.fitness], r2: [<Sun size={17} key="b" />, C.outdoor], r3: [<Salad size={17} key="c" />, C.diet], r4: [<WineOff size={17} key="d" />, C.alcohol],
  r5: [<BookOpen size={17} key="e" />, C.read], r6: [<Camera size={17} key="f" />, C.photo], r7: [<Droplets size={17} key="g" />, C.water],
};
const dotColor = { done: 'var(--sage)', grace: 'var(--gold)', missed: 'var(--red)', today: 'var(--rose)', future: 'var(--fill)' } as const;

export default function ChallengePage() {
  const { chalToday, waterMl, chalMode, chalLength, nudged, set } = useStore(); const [setup, setSetup] = useState(false);
  const ch = M.challenge; const water = waterMl >= ch.waterTargetMl;
  const checks = ch.rules.filter(r => r.kind !== 'water').filter(r => chalToday[r.id]).length + (water ? 1 : 0);
  const total = ch.rules.length; const complete = checks === total;
  const toggle = (id: string) => { const nx = { ...chalToday, [id]: !chalToday[id] }; set({ chalToday: nx }); };
  const wpts = ch.weightKg; const W = 300, Hh = 110; const mn = 77.5, mx = 82; const px = (d: number) => 10 + ((d - 1) / 16) * (W - 20); const py = (k: number) => 10 + ((mx - k) / (mx - mn)) * (Hh - 20);
  const path = wpts.map((p, i) => `${i ? 'L' : 'M'}${px(p.day).toFixed(1)},${py(p.kg).toFixed(1)}`).join(' ');
  const [cmp, setCmp] = useState(50);
  return (
    <Page title="Forever Challenge" eyebrow="My space · Day 17 of 75" testId="challenge-page" right={<button className="btn sm gray press" data-testid="challenge-setup" onClick={() => setSetup(true)}><Settings2 size={14} />Setup</button>}>
      <div className="hstack wrap" style={{ marginBottom: 16 }}><Chip tone="sage">{chalMode === 'Hard' ? 'Hard · miss a rule and restart' : `Steady · ${ch.graceLeft} grace days left`}</Chip><span className="sub">Ends {M.fmtDate(ch.endDate)} · {chalLength} days · a week before the first function</span><VisChip v="summary" /></div>
      <div className="desk-two">
        <div style={{ gridColumn: 'span 7' }} className="stack">
          <motion.section className="card hstack" animate={complete ? { scale: [1, 1.025, 1] } : {}} transition={{ duration: 0.5 }} style={{ gap: 20 }} data-testid="daily-ring">
            <Rings size={150} label={`${checks} of ${total} rules done`} rings={[{ pct: pctOf(checks, total), color: '#B5584A', stroke: 15 }, { pct: pctOf(waterMl, ch.waterTargetMl), color: '#3D8FD1', stroke: 15 }, { pct: pctOf(ch.day, chalLength), color: '#C9A15B', stroke: 15 }]}>
              <div><div className="num" style={{ fontSize: 30 }} data-testid="rules-count">{checks}/{total}</div><div className="tiny">today</div></div>
            </Rings>
            <div className="stack" style={{ gap: 8 }}>
              <div><div className="tiny" style={{ color: '#B5584A', fontWeight: 700 }}>RULES</div><div style={{ fontWeight: 700, fontSize: 20 }}>{checks} of {total}</div></div>
              <div><div className="tiny" style={{ color: '#3D8FD1', fontWeight: 700 }}>WATER</div><div style={{ fontWeight: 700, fontSize: 20 }}>{(waterMl / 1000).toFixed(2)} of {ch.waterTargetMl / 1000} L</div></div>
              <div><div className="tiny" style={{ color: '#C9A15B', fontWeight: 700 }}>DAY</div><div style={{ fontWeight: 700, fontSize: 20 }}>{ch.day} of {chalLength}</div></div>
            </div>
          </motion.section>
          {complete && <div className="card" style={{ background: 'var(--sage-t)', fontWeight: 600 }} data-testid="day-complete">Day complete. Streak is now {ch.streak + 1}.</div>}
          <div><GroupTitle>Today's rules</GroupTitle>
            <Group testId="rules">{ch.rules.map(r => { const [icon, col] = ICON[r.id]; const on = r.kind === 'water' ? water : !!chalToday[r.id]; return (
              <Row key={r.id} testId={'rule-' + r.id}>
                <span className="rule-tile" style={{ background: col }}>{icon}</span>
                <div className="grow"><div className="t" style={{ textDecoration: on ? 'line-through' : 'none', color: on ? 'var(--ink3)' : undefined }}>{r.label}</div><div className="s">{r.kind === 'water' ? `${waterMl} / ${ch.waterTargetMl} ml` : r.detail || ' '}</div></div>
                {r.kind === 'water' ? <div className="hstack" style={{ gap: 6 }}><button className="iconbtn press" aria-label="Less water" onClick={() => set({ waterMl: Math.max(0, waterMl - 250) })}><Minus size={15} /></button><button className="iconbtn press" data-testid="water-plus" aria-label="Add 250 ml" onClick={() => set({ waterMl: waterMl + 250 })} style={{ background: C.water, color: '#fff' }}><Plus size={15} /></button></div>
                  : r.kind === 'photo' ? <button className="btn sm tint press" onClick={() => { toggle(r.id); toast('Photo saved privately'); }}><Camera size={14} />{on ? 'Retake' : 'Photo'}</button> : null}
                {r.kind !== 'water' && <Check on={on} onChange={() => toggle(r.id)} color={col} />}
                {r.kind === 'water' && <Check on={on} onChange={() => set({ waterMl: water ? 0 : ch.waterTargetMl })} color={col} />}
              </Row>); })}</Group></div>
        </div>
        <div style={{ gridColumn: 'span 5' }} className="stack">
          <section className="card" data-testid="couple">
            <h3>Together</h3>
            <div className="hstack" style={{ gap: 20, justifyContent: 'space-around' }}>
              <div style={{ textAlign: 'center' }}><Ring size={84} pct={pctOf(checks, total)} color="var(--aarav)"><b>{checks}/{total}</b></Ring><div className="tiny">You</div></div>
              <div style={{ textAlign: 'center' }}><Ring size={84} pct={pctOf(ch.partnerSummary.done, ch.partnerSummary.total)} color="var(--meera)" delay={0.12}><b>{ch.partnerSummary.done}/{ch.partnerSummary.total}</b></Ring><div className="tiny">Meera</div></div>
              <div style={{ textAlign: 'center' }}><div className="num" style={{ fontSize: 34 }}>{ch.streak}</div><div className="tiny">joint streak</div></div>
            </div>
            <div className="hstack" style={{ marginTop: 12 }}><span className="tiny grow">You see Meera's status only: no rules, photos or weight.</span><button className="btn sm press" data-testid="nudge" disabled={nudged} onClick={() => { set({ nudged: true }); toast('Nudged Meera'); }}><Bell size={13} />{nudged ? 'Nudged' : 'Nudge Meera'}</button></div>
          </section>
          <section className="card" data-testid="dots"><h3>75 days · best streak {ch.best} · restarts {ch.restarts}</h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(15,1fr)', gap: 5 }}>{ch.history.map((h, i) => <motion.i key={i} initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: 'spring', duration: 0.4, bounce: 0.3, delay: i * 0.008 }} title={`Day ${i + 1}: ${h}`} style={{ aspectRatio: '1', borderRadius: '50%', background: dotColor[h], display: 'block', outline: h === 'today' ? '2px solid var(--rose)' : 'none', outlineOffset: 2 }} />)}</div>
            <div className="hstack tiny" style={{ marginTop: 10, gap: 12 }}><span><i className="dot" style={{ background: 'var(--sage)' }} /> done</span><span><i className="dot" style={{ background: 'var(--gold)' }} /> grace</span><span><i className="dot" style={{ background: 'var(--fill)' }} /> ahead</span></div></section>
          <section className="card"><h3><span className="grow">Weight</span><Lock size={12} /> <span className="tiny">Private</span></h3>
            <svg viewBox={`0 0 ${W} ${Hh}`} width="100%" role="img" aria-label="Weight from 81.4 to 78.6 kilograms"><MPath d={path} fill="none" stroke="var(--aarav)" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ type: 'spring', duration: 1.2, bounce: 0 }} />{wpts.map(p => <circle key={p.day} cx={px(p.day)} cy={py(p.kg)} r={3.5} fill="var(--surface)" stroke="var(--aarav)" strokeWidth={2} />)}</svg>
            <div className="hstack"><span className="num" style={{ fontSize: 24 }}>78.6 kg</span><span className="tiny" style={{ color: 'var(--sage)', fontWeight: 600 }}>−2.8 kg since day 1</span></div></section>
          <section className="card"><h3><span className="grow">Progress photos</span><Lock size={12} /></h3>
            <div style={{ position: 'relative', height: 150, borderRadius: 14, overflow: 'hidden', background: '#D9CFC2' }}><div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg,#B9AA95,#8E7E69)', display: 'grid', placeItems: 'center', color: '#fff', fontWeight: 600 }}>Today</div><div style={{ position: 'absolute', inset: 0, clipPath: `inset(0 ${100 - cmp}% 0 0)`, background: 'linear-gradient(135deg,#E4DACB,#C7B8A2)', display: 'grid', placeItems: 'center', color: '#5a4d3c', fontWeight: 600 }}>Day 1</div></div>
            <input type="range" min={0} max={100} value={cmp} onChange={e => setCmp(Number(e.target.value))} aria-label="Compare Day 1 and today" style={{ width: '100%', marginTop: 8, accentColor: 'var(--rose)' }} /></section>
          <div className="tiny" style={{ padding: '0 8px' }}>{challengeTips.map(t => <div key={t}>· {t}</div>)}</div>
        </div>
      </div>
      <SetupSheet open={setup} onClose={() => setSetup(false)} mode={chalMode} length={chalLength} />
    </Page>
  );
}

function SetupSheet({ open, onClose, mode, length }: { open: boolean; onClose: () => void; mode: 'Hard' | 'Steady'; length: number }) {
  const set = useStore(s => s.set); const [m, setM] = useState(mode); const [len, setLen] = useState(length); const [preset, setPreset] = useState('std'); const [doc, setDoc] = useState(false);
  const p = challengePresets.find(x => x.id === preset)!;
  return (
    <Sheet open={open} onClose={onClose} title="Challenge setup" testId="setup-sheet" right={<button className="btn sm press" disabled={!doc} data-testid="setup-save" onClick={() => { set({ chalMode: m, chalLength: len }); toast('Challenge updated'); onClose(); }}>Save</button>}>
      <GroupTitle>Mode</GroupTitle><Segmented full value={m} onChange={setM} options={[{ value: 'Steady', label: 'Steady · 3 grace days' }, { value: 'Hard', label: 'Hard · restart on a miss' }]} />
      <GroupTitle>Length</GroupTitle><Group><Row><span className="grow">{len} days</span><button className="iconbtn press" aria-label="Shorter" onClick={() => setLen(Math.max(30, len - 5))}><Minus size={15} /></button><button className="iconbtn press" aria-label="Longer" onClick={() => setLen(Math.min(100, len + 5))}><Plus size={15} /></button></Row></Group>
      <GroupTitle>Rules</GroupTitle><Segmented full value={preset} onChange={setPreset} options={challengePresets.map(x => ({ value: x.id, label: x.label }))} />
      <Group style={{ marginTop: 10 }}>{(p.rules.length ? p.rules : ['Add your own rules after saving']).map(r => <Row key={r}><span className="grow">{r}</span></Row>)}</Group>
      <GroupTitle>Safety</GroupTitle><Group><Row><span className="grow">I've checked with my doctor that this plan is safe for me.</span><Switch label="Doctor note" on={doc} onChange={setDoc} /></Row></Group>
      <div className="tiny" style={{ margin: '8px 16px' }}>This is a motivational tracker, not medical advice. Stop and see a doctor if something feels wrong.</div>
    </Sheet>
  );
}
