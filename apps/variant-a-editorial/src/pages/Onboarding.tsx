import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Copy, Lock, Flower2, Check } from 'lucide-react';
import { onboardingFunctions, budgetRanges, regRoutes, focusAreas } from '../data/extra';
import { useStore } from '../store';
import { Mandala, Chip, Field, EASE } from '../components/ui';

const TITLES = ['You two', 'The date', 'Functions', 'Guests & budget', 'Registration', 'Your personal prep'];
export default function Onboarding() {
  const nav = useNavigate(); const say = useStore(s => s.say); const set = useStore(s => s.set);
  const [step, setStep] = useState(-1); // -1 welcome, 0-5 steps, 6 ready
  const [fns, setFns] = useState<Record<string, string>>({ Roka: '12 Mar 2026', Haldi: '', Mehendi: '', Sangeet: '', Wedding: '14 Feb 2027', Reception: '' });
  const [guests, setGuests] = useState(412); const [range, setRange] = useState('₹25–50L'); const [contrib, setContrib] = useState<string[]>(['Couple', "Bride's family", "Groom's family"]);
  const [route, setRoute] = useState('sma'); const [focus, setFocus] = useState<string[]>(['Fitness', 'Skin']);
  const [name, setName] = useState('Aarav'); const [date, setDate] = useState('2027-02-14'); const [city, setCity] = useState('Jaipur');
  const toggle = (arr: string[], v: string, f: (a: string[]) => void) => f(arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]);
  const finish = () => { set({ onboarded: true }); nav('/'); };
  const next = () => setStep(s => s + 1);
  const eventsChosen = Object.keys(fns).length;
  return (
    <div className="onb">
      <div className="onb-art"><Mandala size={380} /><div style={{ position: 'absolute', bottom: 40, left: 48, right: 48 }}><div className="display" style={{ fontSize: 40 }}>Everything before forever.</div><p className="mute" style={{ marginTop: 8 }}>Plan together. Prepare individually. Grow together.</p></div></div>
      <div className="onb-main">
        <div className="hstack" style={{ justifyContent: 'space-between' }}><span className="brand"><span className="brand-mark"><Flower2 size={16} /></span><span className="brand-name">The Forever Project</span></span>{step >= 0 && step < 6 && <button className="btn ghost sm" onClick={next}>Skip this step</button>}</div>
        {step >= 0 && step < 6 && <div><div className="progress-dots" aria-label={`Step ${step + 1} of 6`}>{TITLES.map((t, i) => <i key={t} className={i <= step ? 'on' : ''} />)}</div><div className="eyebrow" style={{ marginTop: 10 }}>Step {step + 1} of 6 · {TITLES[step]}</div></div>}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25, ease: EASE }} className="stack l" style={{ flex: 1 }}>
            {step === -1 && <><h1 className="display" style={{ fontSize: 56 }}>Welcome. Let's make a plan you can trust.</h1><p className="mute" style={{ fontSize: 16, maxWidth: 480 }}>Six short steps, each skippable. Takes about three minutes. Everything can be changed later.</p><div><button className="btn primary" onClick={next} data-testid="onb-start">Begin</button></div></>}
            {step === 0 && <><h2 className="display" style={{ fontSize: 38 }}>First, who is planning?</h2><Field label="Your name"><input className="input" value={name} onChange={e => setName(e.target.value)} /></Field><div className="hstack"><span className="avatar lg" style={{ background: 'var(--aarav)' }}>{name[0] ?? 'A'}</span><button className="btn sm">Add a photo</button></div><div className="panel stack s"><b>Invite your partner</b><div className="hstack"><input className="input" readOnly aria-label="Invite link" value="foreverproject.app/join/aarav-meera" style={{ flex: 1 }} /><button className="btn" onClick={() => { navigator.clipboard?.writeText('foreverproject.app/join/aarav-meera').catch(() => undefined); say('Link copied'); }}><Copy size={14} /> Copy link</button></div><span className="small mute"><span className="dotc" style={{ background: 'var(--gold)' }} /> Waiting for Meera to join</span></div></>}
            {step === 1 && <><h2 className="display" style={{ fontSize: 38 }}>When and where?</h2><Field label="Wedding date"><input className="input" type="date" value={date} onChange={e => setDate(e.target.value)} /></Field><label className="hstack" style={{ cursor: 'pointer' }}><input type="checkbox" /> Not fixed yet, pick a month instead</label><Field label="City"><input className="input" value={city} onChange={e => setCity(e.target.value)} /></Field></>}
            {step === 2 && <><h2 className="display" style={{ fontSize: 38 }}>Which functions are you having?</h2><div className="grid2" style={{ gap: 12 }}>{[...onboardingFunctions, '+ Add your own'].map(f => <div key={f} className={`opt ${fns[f] !== undefined ? 'on' : ''}`} role="button" tabIndex={0} aria-pressed={fns[f] !== undefined} onClick={() => setFns(s => { const n = { ...s }; if (f in n) delete n[f]; else n[f] = ''; return n; })} onKeyDown={e => e.key === 'Enter' && setFns(s => ({ ...s, [f]: s[f] ?? '' }))}><b>{f}</b>{fns[f] !== undefined && <input className="input" style={{ marginTop: 6 }} placeholder="Date (optional)" aria-label={`${f} date`} value={fns[f]} onClick={e => e.stopPropagation()} onChange={e => setFns(s => ({ ...s, [f]: e.target.value }))} />}</div>)}</div></>}
            {step === 3 && <><h2 className="display" style={{ fontSize: 38 }}>Guests and budget</h2><Field label={`Guest count · ${guests}`}><input type="range" min={50} max={1000} step={10} value={guests} onChange={e => setGuests(Number(e.target.value))} aria-label="Guest count" /></Field><div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Budget range</span><div className="hstack">{budgetRanges.map(r => <Chip key={r} on={range === r} onClick={() => setRange(r)}>{r}</Chip>)}</div></div><div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Who is contributing</span><div className="hstack">{['Couple', "Bride's family", "Groom's family"].map(c => <Chip key={c} on={contrib.includes(c)} onClick={() => toggle(contrib, c, setContrib)}>{c}</Chip>)}</div></div></>}
            {step === 4 && <><h2 className="display" style={{ fontSize: 38 }}>How will you register?</h2><div className="stack">{regRoutes.map(r => <button key={r.id} className={`opt ${route === r.id ? 'on' : ''}`} onClick={() => setRoute(r.id)}><b>{r.name}</b><span className="small mute">{r.line}</span></button>)}</div></>}
            {step === 5 && <><h2 className="display" style={{ fontSize: 38 }}>Your personal prep</h2><div className="banner" style={{ background: 'var(--plum-soft)' }}><Lock size={15} /> Private. Your partner never sees what you pick here.</div><div className="hstack">{focusAreas.map(a => <Chip key={a} on={focus.includes(a)} onClick={() => toggle(focus, a, setFocus)}>{a}</Chip>)}</div></>}
            {step === 6 && <><div className="eyebrow">All set</div><h2 className="display" style={{ fontSize: 56 }}>Your plan is ready</h2><div className="rows" data-testid="plan-summary">{[[`${eventsChosen} events`, 'across the week of the wedding'], ['84 tasks scheduled', 'sorted into five time buckets'], ['12 budget categories', `for the ${range} range`], ['Forever Challenge ready', 'to start on 21 Nov']].map(([a, b]) => <div className="row" key={a}><Check size={16} className="sage" /><b>{a}</b><span className="mute">{b}</span></div>)}</div><div><button className="btn primary" onClick={finish} data-testid="onb-finish">Go to your dashboard</button></div></>}
          </motion.div>
        </AnimatePresence>
        {step >= 0 && step < 6 && <div className="hstack" style={{ justifyContent: 'space-between' }}><button className="btn" onClick={() => setStep(s => s - 1)}>Back</button><button className="btn primary" onClick={next} data-testid="onb-next">{step === 5 ? 'Build my plan' : 'Continue'}</button></div>}
      </div>
    </div>
  );
}
