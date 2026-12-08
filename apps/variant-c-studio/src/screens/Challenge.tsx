import { useState } from 'react';
import { Flame, Droplets, Camera, Lock, Bell, Plus, Minus, Settings2, Stethoscope } from 'lucide-react';
import { challenge, fmtDate } from '@mock';
import { presets } from '../data/extra';
import { useStore } from '../store';
import { Bar, Check_, Modal, PageHeader, Pill, Ring, Field } from '../components/ui';
import { done } from '../hooks';

function WeightChart() {
  const pts = challenge.weightKg; const W = 420, H = 150, p = 24;
  const xs = (d: number) => p + ((d - 1) / 16) * (W - 2 * p), min = 78, max = 82, ys = (k: number) => H - p - ((k - min) / (max - min)) * (H - 2 * p);
  const path = pts.map((q, i) => (i ? 'L' : 'M') + xs(q.day) + ' ' + ys(q.kg)).join(' ');
  return <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%' }} role="img" aria-label="Weight over 17 days"><path d={path} fill="none" stroke="var(--aarav)" strokeWidth="2.5" strokeLinecap="round" />{pts.map(q => <g key={q.day}><circle cx={xs(q.day)} cy={ys(q.kg)} r="3.5" fill="var(--aarav)" /><text x={xs(q.day)} y={ys(q.kg) - 8} fontSize="9.5" textAnchor="middle" fill="var(--ink3)">{q.kg}</text></g>)}<text x={p} y={H - 6} fontSize="9.5" fill="var(--ink3)">Day 1</text><text x={W - p} y={H - 6} fontSize="9.5" textAnchor="end" fill="var(--ink3)">Day 17</text></svg>;
}

function Setup({ open, onClose }: { open: boolean; onClose: () => void }) {
  const set = useStore(s => s.setChallengeSetup);
  const [name, setName] = useState('Forever Challenge'); const [len, setLen] = useState(75); const [mode, setMode] = useState<'Hard' | 'Steady'>('Steady'); const [doc, setDoc] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Set up your challenge" foot={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!doc} onClick={() => { set({ name, len, mode }); onClose(); done('Challenge saved', undefined, `${len} days · ${mode}`); }}>Save setup</button></>}>
      <div className="flex col g12">
        <div className="flex g6 wrap">{presets.map(p => <button key={p.name} className="chip" onClick={() => { setName(p.name); setLen(p.len); setMode(p.mode as 'Hard'); }}>{p.name}</button>)}</div>
        <Field label="Name"><input className="input" value={name} onChange={e => setName(e.target.value)} /></Field>
        <div className="grid g2"><Field label={`Length · ${len} days`}><input type="range" min={21} max={100} value={len} onChange={e => setLen(+e.target.value)} aria-label="Length in days" /></Field>
          <Field label="Mode"><select className="select" value={mode} onChange={e => setMode(e.target.value as 'Hard')}><option value="Steady">Steady · 3 grace days</option><option value="Hard">Hard · miss a rule and restart</option></select></Field></div>
        <div className="small muted">Rules start from the preset: workout, diet, water, reading, progress photo. Edit them later.</div>
        <label className="flex g8 ai-s small" style={{ background: 'var(--gold-t)', padding: 12, borderRadius: 12 }}><Stethoscope size={16} color="var(--gold)" style={{ flex: 'none', marginTop: 2 }} /><span className="grow">Doctor note: please check with your doctor before starting a new fitness or diet routine.</span><input type="checkbox" checked={doc} onChange={e => setDoc(e.target.checked)} aria-label="I have checked with a doctor" /></label>
      </div>
    </Modal>
  );
}

export function Challenge() {
  const { checks, setCheck, water, setWater, nudged, setNudged, challengeSetup } = useStore();
  const [setup, setSetup] = useState(false); const [slide, setSlide] = useState(50);
  const total = challenge.rules.length; const doneN = challenge.rules.filter(r => r.kind === 'water' ? water >= challenge.waterTargetMl : checks[r.id]).length;
  const len = challengeSetup?.len ?? challenge.length; const mode = challengeSetup?.mode ?? challenge.mode;
  return (
    <div className="page">
      <PageHeader title="Forever Challenge" chip={<Pill kind="outline" style={{ marginBottom: 8 }}><Lock size={10} />My space · private</Pill>} sub={<>Day {challenge.day} of {len} · ends {fmtDate(challenge.endDate)}, a week before the first function</>}
        actions={<><Pill kind={mode === 'Hard' ? 'rose' : 'sage'}>{mode === 'Hard' ? 'Hard · miss a rule and restart' : `Steady · ${challenge.graceLeft} grace days left`}</Pill><button className="btn" onClick={() => setSetup(true)}><Settings2 size={14} />Setup</button></>} />
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(320px,1fr))', alignItems: 'start' }}>
        <div className="card"><div className="card-h"><span className="h3">Today's check-in</span><span className="small muted">{doneN}/{total}</span></div>
          {challenge.rules.map(r => r.kind === 'water' ? (
            <div key={r.id} className="row-line"><Droplets size={18} color="var(--aarav)" /><div className="grow"><div className="small med">Water · {(water / 1000).toFixed(2)} of {(challenge.waterTargetMl / 1000).toFixed(1)} L</div><Bar pct={(water / challenge.waterTargetMl) * 100} color="var(--aarav)" /></div><button className="btn icon sm" aria-label="Remove 250 ml" onClick={() => setWater(Math.max(0, water - 250))}><Minus size={13} /></button><button className="btn sm" onClick={() => { setWater(water + 250); if (water + 250 >= challenge.waterTargetMl) done('Water target reached'); }}><Plus size={13} />250 ml</button></div>
          ) : r.kind === 'photo' ? (
            <div key={r.id} className="row-line"><Camera size={18} color="var(--ink3)" /><div className="grow"><div className="small med">{r.label}</div><div className="tiny muted flex ai-c g4"><Lock size={10} />{r.detail}</div></div><button className="btn sm" onClick={() => { setCheck(r.id, true); done('Photo saved privately'); }}>{checks[r.id] ? 'Saved' : 'Take photo'}</button></div>
          ) : (
            <div key={r.id} className="row-line"><Check_ on={!!checks[r.id]} label={r.label} onChange={v => { setCheck(r.id, v); if (v) done(`${r.label} done`, () => setCheck(r.id, false)); }} /><div className="grow"><div className="small med">{r.label}</div>{r.detail && <div className="tiny muted">{r.detail}</div>}</div></div>
          ))}</div>
        <div className="flex col g16">
          <div className="card"><div className="card-h"><span className="h3">Couple</span><span className="small flex ai-c g4"><Flame size={14} color="var(--rose)" />Joint streak {challenge.streak}</span></div>
            <div className="flex ai-c g24"><div className="flex col ai-c g4"><Ring pct={(doneN / total) * 100} size={84} stroke={8} color="var(--aarav)"><b>{doneN}/{total}</b></Ring><span className="small">You</span></div><div className="flex col ai-c g4"><Ring pct={100} size={84} stroke={8} color="var(--meera)"><b>5/5</b></Ring><span className="small">Meera</span></div>
              <div className="grow"><button className="btn" disabled={nudged} onClick={() => { setNudged(true); done('Nudge sent to Meera'); }}><Bell size={14} />{nudged ? 'Nudged' : 'Nudge Meera'}</button></div></div>
            <div className="tiny muted mt12 flex ai-c g4"><Lock size={11} />Meera sees only your daily ring, never details.</div></div>
          <div className="card"><div className="card-h"><span className="h3">75-day heatmap</span><span className="tiny muted">best {challenge.best} · restarts {challenge.restarts}</span></div><div className="heat" data-testid="heatmap">{challenge.history.map((h, i) => <i key={i} className={h} title={`Day ${i + 1}: ${h}`} />)}</div><div className="flex g12 tiny muted mt8"><span>Done</span><span>Grace</span><span>Today</span></div></div>
        </div>
        <div className="card"><div className="card-h"><span className="h3">Weight</span><span className="tiny muted">Private · 81.4 to 78.6 kg</span></div><WeightChart /></div>
        <div className="card"><div className="card-h"><span className="h3">Day 1 vs today</span><span className="tiny muted flex ai-c g4"><Lock size={10} />Private gallery</span></div>
          <div style={{ position: 'relative', height: 190, borderRadius: 12, overflow: 'hidden', background: 'var(--sunk)' }}><div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg,#E8D9C5,#D7C3A8)' }}><span className="tiny" style={{ position: 'absolute', left: 10, top: 8 }}>Day 1</span></div><div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(135deg,#C8D8D2,#9CB8B0)', clipPath: `inset(0 0 0 ${slide}%)` }}><span className="tiny" style={{ position: 'absolute', right: 10, top: 8 }}>Today</span></div><div style={{ position: 'absolute', top: 0, bottom: 0, left: slide + '%', width: 2, background: '#fff' }} /></div>
          <input type="range" min={0} max={100} value={slide} onChange={e => setSlide(+e.target.value)} aria-label="Compare Day 1 and today" style={{ width: '100%', marginTop: 8 }} /><div className="tiny muted">Photo placeholders. Real progress photos stay on your device.</div></div>
      </div>
      <Setup open={setup} onClose={() => setSetup(false)} />
    </div>
  );
}
