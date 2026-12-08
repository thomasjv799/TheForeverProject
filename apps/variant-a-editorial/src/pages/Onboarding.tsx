import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Copy, Lock, Church, Check } from 'lucide-react';
import { workspace } from '@mock';
import { onboardingFunctions, budgetRanges, regRoutes, focusAreas } from '../data/extra';
import { useStore } from '../store';
import { Arch, KasavuRule, Chip, Field, EASE } from '../components/ui';

const TITLES = ['You two', 'The date', 'Functions', 'Guests & budget', 'Registration', 'Your personal prep'];
export default function Onboarding() {
  const nav = useNavigate(); const say = useStore(s => s.say); const set = useStore(s => s.set);
  const [step, setStep] = useState(-1); // -1 welcome, 0-5 steps, 6 ready
  const [fns, setFns] = useState<Record<string, string>>({ 'Engagement (Manasammatham)': '16 Aug 2026', 'Pre-marriage course': '12 Dec 2026', 'Marriage banns': '10 Jan 2027', 'Holy Matrimony (Wedding Mass)': '30 Jan 2027', Reception: '30 Jan 2027' });
  const [guests, setGuests] = useState(600); const [range, setRange] = useState('₹10–20L'); const [contrib, setContrib] = useState<string[]>(['Couple', "Bride's family", "Groom's family"]);
  const [route, setRoute] = useState('church-local'); const [focus, setFocus] = useState<string[]>(['Fitness', 'Skin']);
  const [name, setName] = useState('Thomas'); const [date, setDate] = useState('2027-01-30'); const [city, setCity] = useState('Poonthoppu, Alappuzha');
  const toggle = (arr: string[], v: string, f: (a: string[]) => void) => f(arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]);
  const finish = () => { set({ onboarded: true }); nav('/'); };
  const next = () => setStep(s => s + 1);
  const eventsChosen = Object.keys(fns).length;
  return (
    <div className="onb">
      <div className="onb-art"><Arch size={300} className="" /><div style={{ position: 'absolute', bottom: 40, left: 48, right: 48 }}><KasavuRule style={{ marginBottom: 20, width: 200 }} /><p className="verse" data-testid="verse" style={{ fontSize: 26 }}>“{workspace.verse.text}”<small>{workspace.verse.ref}</small></p></div></div>
      <div className="onb-main">
        <div className="hstack" style={{ justifyContent: 'space-between' }}><span className="brand"><span className="brand-mark"><Church size={18} /></span><span className="brand-name">The Forever Project</span></span>{step >= 0 && step < 6 && <button className="btn ghost sm" onClick={next}>Skip this step</button>}</div>
        {step >= 0 && step < 6 && <div><div className="progress-dots" aria-label={`Step ${step + 1} of 6`}>{TITLES.map((t, i) => <i key={t} className={i <= step ? 'on' : ''} />)}</div><div className="eyebrow" style={{ marginTop: 10 }}>Step {step + 1} of 6 · {TITLES[step]}</div></div>}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25, ease: EASE }} className="stack l" style={{ flex: 1 }}>
            {step === -1 && <><h1 className="display" style={{ fontSize: 'clamp(34px, 4.4vw, 54px)' }}>Welcome. Let's plan the Wedding Mass, and everything before it.</h1><p className="verse mobile-only">“{workspace.verse.text}”<small>{workspace.verse.ref}</small></p><p className="mute" style={{ fontSize: 17, maxWidth: 520 }}>Six short steps, each skippable. Takes about three minutes. Everything can be changed later.</p><div><button className="btn primary" onClick={next} data-testid="onb-start">Begin</button></div></>}
            {step === 0 && <><h2 className="display" style={{ fontSize: 42 }}>First, who is planning?</h2><Field label="Your name"><input className="input" value={name} onChange={e => setName(e.target.value)} /></Field><div className="hstack"><span className="avatar lg" style={{ background: 'var(--thomas)' }}>{name[0] ?? 'A'}</span><button className="btn sm">Add a photo</button></div><div className="panel stack s"><b>Invite your partner</b><div className="hstack"><input className="input" readOnly aria-label="Invite link" value="foreverproject.app/join/thomas-helena" style={{ flex: 1 }} /><button className="btn" onClick={() => { navigator.clipboard?.writeText('foreverproject.app/join/thomas-helena').catch(() => undefined); say('Link copied'); }}><Copy size={14} /> Copy link</button></div><span className="small mute"><span className="dotc" style={{ background: 'var(--gold)' }} /> Waiting for Helena to join</span></div></>}
            {step === 1 && <><h2 className="display" style={{ fontSize: 42 }}>When and where?</h2><Field label="Wedding date"><input className="input" type="date" value={date} onChange={e => setDate(e.target.value)} /></Field><label className="hstack" style={{ cursor: 'pointer' }}><input type="checkbox" /> Not fixed yet, pick a month instead</label><Field label="Church and place"><input className="input" value={city} onChange={e => setCity(e.target.value)} /></Field></>}
            {step === 2 && <><h2 className="display" style={{ fontSize: 42 }}>Which functions are you having?</h2><div className="grid2" style={{ gap: 12 }}>{[...onboardingFunctions, '+ Add your own'].map(f => <div key={f} className={`opt ${fns[f] !== undefined ? 'on' : ''}`} role="button" tabIndex={0} aria-pressed={fns[f] !== undefined} onClick={() => setFns(s => { const n = { ...s }; if (f in n) delete n[f]; else n[f] = ''; return n; })} onKeyDown={e => e.key === 'Enter' && setFns(s => ({ ...s, [f]: s[f] ?? '' }))}><b>{f}</b>{fns[f] !== undefined && <input className="input" style={{ marginTop: 6 }} placeholder="Date (optional)" aria-label={`${f} date`} value={fns[f]} onClick={e => e.stopPropagation()} onChange={e => setFns(s => ({ ...s, [f]: e.target.value }))} />}</div>)}</div></>}
            {step === 3 && <><h2 className="display" style={{ fontSize: 42 }}>Guests and budget</h2><Field label={`Guest count · ${guests}`}><input type="range" min={50} max={1000} step={10} value={guests} onChange={e => setGuests(Number(e.target.value))} aria-label="Guest count" /></Field><div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Budget range</span><div className="hstack">{budgetRanges.map(r => <Chip key={r} on={range === r} onClick={() => setRange(r)}>{r}</Chip>)}</div></div><div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Who is contributing</span><div className="hstack">{['Couple', "Bride's family", "Groom's family"].map(c => <Chip key={c} on={contrib.includes(c)} onClick={() => toggle(contrib, c, setContrib)}>{c}</Chip>)}</div></div></>}
            {step === 4 && <><h2 className="display" style={{ fontSize: 42 }}>How will you register?</h2><div className="stack">{regRoutes.map(r => <button key={r.id} className={`opt ${route === r.id ? 'on' : ''}`} onClick={() => setRoute(r.id)}><b>{r.name}</b><span className="small mute">{r.line}</span></button>)}</div></>}
            {step === 5 && <><h2 className="display" style={{ fontSize: 42 }}>Your personal prep</h2><div className="banner" style={{ background: 'var(--plum-soft)' }}><Lock size={15} /> Private. Helena never sees what you pick here.</div><div className="hstack">{focusAreas.map(a => <Chip key={a} on={focus.includes(a)} onClick={() => toggle(focus, a, setFocus)}>{a}</Chip>)}</div></>}
            {step === 6 && <><div className="eyebrow">All set</div><h2 className="display" style={{ fontSize: 52 }}>Your plan is ready</h2><div className="rows" data-testid="plan-summary">{[[`${eventsChosen} functions`, 'from the pre-marriage course to the reception'], ['84 tasks scheduled', 'sorted into five time buckets'], ['12 budget categories', `for the ${range} range`], ['Forever Challenge ready', 'Flexible mode, starts 21 Nov']].map(([a, b]) => <div className="row" key={a}><Check size={16} className="sage" /><b>{a}</b><span className="mute">{b}</span></div>)}</div><div><button className="btn primary" onClick={finish} data-testid="onb-finish">Go to your dashboard</button></div></>}
          </motion.div>
        </AnimatePresence>
        {step >= 0 && step < 6 && <div className="hstack" style={{ justifyContent: 'space-between' }}><button className="btn" onClick={() => setStep(s => s - 1)}>Back</button><button className="btn primary" onClick={next} data-testid="onb-next">{step === 5 ? 'Build my plan' : 'Continue'}</button></div>}
      </div>
    </div>
  );
}
