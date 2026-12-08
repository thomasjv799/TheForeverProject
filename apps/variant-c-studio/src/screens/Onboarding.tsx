import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Copy, Lock, Link2, Check } from 'lucide-react';
import { onboardingFunctions, budgetRanges, regRoutes } from '../data/extra';
import { useStore } from '../store';
import { copyText, done } from '../hooks';
import { Field } from '../components/ui';
import { workspace } from '@mock';

const LAST = 6;
export function Onboarding() {
  const nav = useNavigate(); const setOnboarded = useStore(s => s.setOnboarded);
  const [step, setStep] = useState(0); // 0 welcome, 1..6, 7 ready
  const [fns, setFns] = useState<string[]>(['Pre-marriage course', 'Banns', 'Madhuram Vaikkal', 'Holy Matrimony', 'Reception']); const [guests, setGuests] = useState(600); const [range, setRange] = useState('₹20–40L'); const [route, setRoute] = useState('church'); const [focus, setFocus] = useState<string[]>(['Fitness']);
  const [contrib, setContrib] = useState<string[]>(['Couple', "Bride's family"]);
  const [invite, setInvite] = useState(false); const [date, setDate] = useState('2027-01-30');
  const tog = (arr: string[], set: (a: string[]) => void, v: string) => set(arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v]);
  const finish = () => { setOnboarded(true); nav('/'); };
  const next = () => setStep(s => Math.min(7, s + 1));
  const titles = ['', 'Your names', 'Wedding date and city', 'Functions', 'Guests and budget', 'Registration route', 'Your personal prep'];
  return (
    <div style={{ minHeight: '100%', background: 'var(--canvas)', display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '28px 18px', overflow: 'auto', height: '100vh' }}>
      <div className="flex ai-c g8"><span className="logo-mark"><i /><i /></span><span className="brand">The Forever Project</span></div>
      {step >= 1 && step <= LAST && <div className="flex g6 mt16" aria-label={`Step ${step} of ${LAST}`}>{Array.from({ length: LAST }, (_, i) => <i key={i} className={'step-dot' + (i < step ? ' on' : '')} />)}</div>}
      <div style={{ width: 'min(620px, 100%)', margin: 'auto 0', padding: '28px 0' }}>
        <AnimatePresence mode="wait"><motion.div key={step} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
          {step === 0 && <div style={{ textAlign: 'center' }}><div className="disp" style={{ fontSize: 'clamp(44px,8vw,72px)', lineHeight: 1 }}>Everything before forever.</div><p className="muted mt12" style={{ fontSize: 16 }}>Plan together. Prepare individually. Grow together.</p><p className="verse mt16" data-testid="verse">“{workspace.verse.text}” <span className="tiny muted" style={{ fontFamily: 'var(--ui)' }}>· {workspace.verse.ref}</span></p><div className="flex col g8 mt24" style={{ alignItems: 'center' }}><button className="btn primary" style={{ height: 44, padding: '0 28px', fontSize: 15 }} onClick={next}>Begin</button><button className="btn ghost" onClick={() => { done('Invite link accepted', undefined, 'Joined Thomas & Helena’s workspace'); setStep(7); }}><Link2 size={14} />I have an invite link</button><button className="btn ghost" onClick={finish}>Skip setup</button></div></div>}
          {step >= 1 && step <= LAST && <div className="card" style={{ padding: 28 }}>
            <div className="eyebrow">Step {step} of {LAST}</div><div className="h1 mt4" style={{ fontSize: 34 }}>{titles[step]}</div>
            {step === 1 && <div className="flex col g12 mt16"><div className="grid g2"><Field label="Your name"><input className="input" defaultValue="Thomas Varghese" aria-label="Your name" /></Field><Field label="Partner's name"><input className="input" defaultValue="Helena" aria-label="Partner's name" /></Field></div>
              <div className="card" style={{ background: 'var(--sunk)', border: 0 }}><div className="small med mb8">Invite Helena</div><div className="flex g8"><input className="input" readOnly value="forever.app/join/thomas-helena-7f3k" aria-label="Invite link" /><button className="btn" onClick={async () => { await copyText('https://forever.app/join/thomas-helena-7f3k'); setInvite(true); done('Invite link copied'); }}><Copy size={14} />Copy</button></div><div className="small muted mt8">{invite ? 'Waiting for Helena to join…' : 'Share the link, she can join any time.'}</div></div></div>}
            {step === 2 && <div className="flex col g12 mt16"><Field label="Wedding date"><input type="date" className="input" value={date} onChange={e => setDate(e.target.value)} /></Field><button className="btn ghost sm" style={{ alignSelf: 'flex-start' }} onClick={() => setDate('2027-01-30')}>Not fixed yet: pick a month instead</button><Field label="Church and place"><input className="input" defaultValue={`${workspace.church}, ${workspace.place}`} aria-label="Church and place" /></Field></div>}
            {step === 3 && <div className="grid g2 mt16" style={{ gap: 10 }}>{onboardingFunctions.map(f => <button key={f} className={'opt' + (fns.includes(f) ? ' on' : '')} aria-pressed={fns.includes(f)} onClick={() => tog(fns, setFns, f)}><div className="flex jc-b ai-c"><b>{f}</b>{fns.includes(f) && <Check size={14} color="var(--gold)" />}</div>{fns.includes(f) && <input type="date" className="input mt8" aria-label={f + ' date'} onClick={e => e.stopPropagation()} />}</button>)}<button className="opt" onClick={() => done('Custom function added')}>+ Add your own</button></div>}
            {step === 4 && <div className="flex col g16 mt16"><Field label={`Guest count · ${guests}`}><input type="range" min={50} max={1000} value={guests} onChange={e => setGuests(+e.target.value)} aria-label="Guest count" /></Field><div><div className="small muted mb8">Budget range</div><div className="flex g8 wrap">{budgetRanges.map(r => <button key={r} className={'chip' + (range === r ? ' on' : '')} onClick={() => setRange(r)}>{r}</button>)}</div></div><div><div className="small muted mb8">Who is contributing</div><div className="flex g8 wrap">{['Couple', "Bride's family", "Groom's family"].map(r => <button key={r} className={'chip' + (contrib.includes(r) ? ' on' : '')} onClick={() => tog(contrib, setContrib, r)}>{r}</button>)}</div></div></div>}
            {step === 5 && <div className="flex col g8 mt16">{regRoutes.map(r => <button key={r.id} className={'opt' + (route === r.id ? ' on' : '')} aria-pressed={route === r.id} onClick={() => setRoute(r.id)}><b>{r.name}</b><div className="small muted">{r.line}</div></button>)}</div>}
            {step === 6 && <div className="mt16"><div className="small muted flex ai-c g6 mb12"><Lock size={13} />Private to you. Helena never sees these choices.</div><div className="flex g8 wrap">{['Fitness', 'Skin', 'Hair', 'Mindfulness', 'Other'].map(f => <button key={f} className={'chip' + (focus.includes(f) ? ' on' : '')} onClick={() => tog(focus, setFocus, f)}>{f}</button>)}</div></div>}
            <div className="flex jc-b ai-c mt24"><button className="btn ghost" onClick={() => setStep(s => s - 1)}>Back</button><div className="flex g8"><button className="btn ghost" onClick={next}>Skip</button><button className="btn primary" onClick={next}>{step === LAST ? 'Finish' : 'Continue'}</button></div></div>
          </div>}
          {step === 7 && <div style={{ textAlign: 'center' }}><div className="disp" style={{ fontSize: 56, lineHeight: 1 }}>Your plan is ready</div><div className="card mt24" style={{ textAlign: 'left' }}>{[[`${fns.length || 6} events`, 'from the engagement to the Reception'], ['84 tasks scheduled', 'grouped by how close the date is'], ['12 budget categories', 'starting from your Sheets template'], ['Forever Challenge', 'Flexible mode, started 21 Nov']].map(([a, b]) => <div key={a} className="row-line"><span className="check on"><Check size={12} /></span><div><b>{a}</b><div className="small muted">{b}</div></div></div>)}</div><button className="btn primary mt16" style={{ height: 44, padding: '0 28px' }} onClick={finish}>Go to my dashboard</button></div>}
        </motion.div></AnimatePresence>
      </div>
      {step >= 1 && step <= LAST && <button className="btn ghost sm" onClick={finish}>Skip setup</button>}
    </div>
  );
}
