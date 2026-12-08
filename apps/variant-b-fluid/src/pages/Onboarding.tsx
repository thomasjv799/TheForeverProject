import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Copy, Lock, Check as CheckIcon, Heart } from 'lucide-react';
import { Rings, Segmented, Switch, toast, Avatar, VisChip } from '../ui';
import { useStore } from '../store';
import { onboardingFunctions, budgetRanges, regRoutes, prepAreas } from '../data/extra';

const TITLES = ['Welcome', 'Who is getting married?', 'When and where?', 'Which functions?', 'Guests and budget', 'Registration route', 'Your personal prep', 'Your plan is ready'];

export default function Onboarding() {
  const nav = useNavigate(); const set = useStore(s => s.set);
  const [step, setStep] = useState(0); const [dir, setDir] = useState(1);
  const [names, setNames] = useState({ a: 'Aarav', b: 'Meera' }); const [date, setDate] = useState('2027-02-14'); const [unfixed, setUnfixed] = useState(false); const [month, setMonth] = useState('2027-02'); const [city, setCity] = useState('Jaipur');
  const [fns, setFns] = useState<Record<string, string>>({ Haldi: '2027-02-09', Mehendi: '2027-02-10', Sangeet: '2027-02-12', Wedding: '2027-02-14', Reception: '2027-02-15', Roka: '2026-03-12' });
  const [guests, setGuests] = useState(412); const [range, setRange] = useState('₹25 to 50L'); const [contrib, setContrib] = useState<string[]>(['Couple', "Bride's family"]); const [route, setRoute] = useState('sma'); const [prep, setPrep] = useState<string[]>(['Fitness', 'Skin']);
  const go = (n: number) => { setDir(n > step ? 1 : -1); setStep(n); };
  const tog = (arr: string[], v: string, fn: (a: string[]) => void) => fn(arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]);
  const last = step === 7;
  const body = [
    <div key="0" className="stack" style={{ alignItems: 'center', textAlign: 'center', paddingTop: 30 }}>
      <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', duration: 0.8, bounce: 0.3 }} className="logo" style={{ width: 92, height: 92, borderRadius: 24, fontSize: 48 }}>F</motion.div>
      <div className="num" style={{ fontSize: 44, lineHeight: 1.05, letterSpacing: '-0.035em' }}>Everything<br />before forever.</div>
      <div className="sub" style={{ maxWidth: 320, fontSize: 16 }}>Plan together. Prepare individually. Grow together. Let's set up your space in six quick steps.</div>
    </div>,
    <div key="1" className="stack">
      <div className="hstack" style={{ justifyContent: 'center', gap: 28 }}>{[['aarav', 'a'], ['meera', 'b']].map(([id, k]) => <div key={id} style={{ textAlign: 'center' }}><div style={{ position: 'relative', display: 'inline-block' }}><Avatar id={id} size={84} /></div><input className="field" style={{ marginTop: 10, textAlign: 'center', width: 130 }} value={names[k as 'a' | 'b']} onChange={e => setNames({ ...names, [k]: e.target.value })} aria-label={`Name ${k}`} /></div>)}</div>
      <div className="card"><div className="hstack"><div className="grow"><div style={{ fontWeight: 600 }}>Invite {names.b}</div><div className="tiny">forever.app/join/aarav-meera</div></div><button className="btn sm tint press" onClick={() => { navigator.clipboard?.writeText('https://forever.app/join/aarav-meera').catch(() => {}); toast('Link copied'); }}><Copy size={13} />Copy link</button></div><div className="hstack tiny" style={{ marginTop: 10 }}><motion.i className="dot" animate={{ opacity: [1, 0.3, 1] }} transition={{ repeat: Infinity, duration: 1.6 }} style={{ background: 'var(--gold)' }} />Waiting for {names.b} to join</div></div>
    </div>,
    <div key="2" className="stack"><div><label className="lbl">Wedding date</label>{unfixed ? <input className="field" type="month" value={month} onChange={e => setMonth(e.target.value)} /> : <input className="field" type="date" value={date} onChange={e => setDate(e.target.value)} />}</div><div className="card hstack"><span className="grow">Not fixed yet, pick a month</span><Switch label="Date not fixed" on={unfixed} onChange={setUnfixed} /></div><div><label className="lbl">City</label><input className="field" value={city} onChange={e => setCity(e.target.value)} /></div></div>,
    <div key="3" className="grid" style={{ gridTemplateColumns: 'repeat(2,1fr)', gap: 10 }}>{onboardingFunctions.map(f => { const on = f in fns; return (
      <div key={f} className={`tile ${on ? 'sel' : ''}`} style={{ padding: 0 }}><button className="press" style={{ padding: '12px 14px', textAlign: 'left', width: '100%' }} aria-pressed={on} onClick={() => { const n = { ...fns }; if (on) delete n[f]; else n[f] = ''; setFns(n); }}><div className="hstack"><b className="grow">{f}</b>{on && <CheckIcon size={16} color="var(--rose)" />}</div></button>
        <AnimatePresence initial={false}>{on && <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} style={{ overflow: 'hidden', padding: '0 12px' }}><input className="field" type="date" aria-label={`${f} date`} style={{ marginBottom: 12, padding: '6px 8px', fontSize: 13 }} value={fns[f]} onChange={e => setFns({ ...fns, [f]: e.target.value })} /></motion.div>}</AnimatePresence></div>); })}</div>,
    <div key="4" className="stack"><div className="card"><div className="hstack"><span className="grow" style={{ fontWeight: 600 }}>Guests</span><span className="num" style={{ fontSize: 28 }}>{guests}</span></div><input type="range" min={50} max={1000} step={10} value={guests} onChange={e => setGuests(Number(e.target.value))} aria-label="Guest count" style={{ width: '100%', accentColor: 'var(--rose)' }} /></div>
      <div><label className="lbl">Budget range</label><div className="hstack wrap">{budgetRanges.map(r => <button key={r} className="chip press" aria-pressed={range === r} onClick={() => setRange(r)} style={{ padding: '8px 14px', fontSize: 14, background: range === r ? 'var(--rose)' : undefined, color: range === r ? '#fff' : undefined }}>{r}</button>)}</div></div>
      <div><label className="lbl">Who is contributing?</label><div className="hstack wrap">{['Couple', "Bride's family", "Groom's family"].map(r => <button key={r} className="chip press" onClick={() => tog(contrib, r, setContrib)} style={{ padding: '8px 14px', fontSize: 14, background: contrib.includes(r) ? 'var(--sage)' : undefined, color: contrib.includes(r) ? '#fff' : undefined }}>{r}</button>)}</div></div></div>,
    <div key="5" className="group">{regRoutes.map(r => <button key={r.id} className="row press-row" onClick={() => setRoute(r.id)} style={{ textAlign: 'left' }}><div className="grow"><div className="t">{r.name}</div><div className="s">{r.line}</div></div>{route === r.id && <CheckIcon size={20} color="var(--rose)" />}</button>)}</div>,
    <div key="6" className="stack"><div className="hstack"><VisChip v="private" /><span className="tiny">Only you see this. Meera sees status, never details.</span></div><div className="hstack wrap">{prepAreas.map(a => <button key={a} className="chip press" onClick={() => tog(prep, a, setPrep)} style={{ padding: '10px 18px', fontSize: 15, background: prep.includes(a) ? 'var(--aarav)' : undefined, color: prep.includes(a) ? '#fff' : undefined }}>{a}</button>)}</div></div>,
    <div key="7" className="stack" style={{ alignItems: 'center', textAlign: 'center' }}>
      <Rings size={120} rings={[{ pct: 100, color: '#B5584A', stroke: 14 }, { pct: 100, color: '#7A8B6F', stroke: 14 }, { pct: 100, color: '#C9A15B', stroke: 14 }]}><Heart size={30} color="var(--rose)" fill="var(--rose)" /></Rings>
      <div className="group" style={{ width: '100%', textAlign: 'left' }} data-testid="plan-summary">{[[Object.keys(fns).length || 6, 'events'], [84, 'tasks scheduled'], [12, 'budget categories'], ['Day 1', 'Forever Challenge ready to start on 21 Nov']].map(([n, l]) => <div key={String(l)} className="row"><b className="num" style={{ fontSize: 22, width: 64 }}>{n}</b><span className="grow">{l}</span></div>)}</div>
    </div>,
  ][step];
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'var(--bg)', overflowY: 'auto' }} data-testid="onboarding">
      <div style={{ maxWidth: 520, margin: '0 auto', minHeight: '100%', display: 'flex', flexDirection: 'column', padding: '20px 20px 28px' }}>
        <div className="hstack" style={{ minHeight: 36 }}>{step > 0 && !last ? <button className="link press" onClick={() => go(step - 1)}>‹ Back</button> : <span />}<span className="grow" />{step > 0 && step < 7 && <button className="link press" data-testid="skip" onClick={() => go(step + 1)}>Skip</button>}</div>
        <div className="hstack" style={{ justifyContent: 'center', gap: 6, margin: '6px 0 18px' }} aria-label={`Step ${step} of 7`}>{TITLES.map((_, i) => <motion.i key={i} animate={{ width: i === step ? 22 : 7, background: i <= step ? 'var(--rose)' : 'var(--fill)' }} style={{ height: 7, borderRadius: 4, display: 'block' }} />)}</div>
        <div style={{ position: 'relative', flex: 1 }}>
          <AnimatePresence mode="wait" custom={dir} initial={false}>
            <motion.div key={step} custom={dir} variants={{ in: (d: number) => ({ x: d * 40, opacity: 0 }), on: { x: 0, opacity: 1 }, out: (d: number) => ({ x: -d * 40, opacity: 0 }) }} initial="in" animate="on" exit="out" transition={{ type: 'spring', duration: 0.4, bounce: 0 }}>
              {step > 0 && <div className="eyebrow">Step {Math.min(step, 6)} of 6</div>}
              {step === 0 ? null : <h1 className="large-title" style={{ margin: '4px 0 18px' }} data-testid="ob-title">{TITLES[step]}</h1>}
              {body}
            </motion.div>
          </AnimatePresence>
        </div>
        <div style={{ paddingTop: 20 }}>
          {last ? <button className="btn lg press" data-testid="ob-done" onClick={() => { set({ onboarded: true, onboardingDismissed: true }); nav('/'); }}>Go to dashboard</button>
            : <button className="btn lg press" data-testid="ob-next" onClick={() => go(step + 1)}>{step === 0 ? 'Get started' : step === 6 ? 'Build my plan' : 'Continue'}</button>}
        </div>
      </div>
    </div>
  );
}
