import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Droplets, Flame, Bell, ArrowLeft, Lock } from 'lucide-react';
import { challenge, fmtDate, member } from '@mock';
import { challengePresets } from '../data/extra';
import { useStore } from '../store';
import { Page, PageHead, Ring, Chip, CheckBox, ScrollHeading, Avatar, Field, Seg } from '../components/ui';
import { motion } from 'motion/react';

function WeightChart() {
  const pts = challenge.weightKg; const w = 560, h = 180, p = 28;
  const min = Math.min(...pts.map(x => x.kg)) - 0.5, max = Math.max(...pts.map(x => x.kg)) + 0.5;
  const X = (d: number) => p + ((d - 1) / 74) * (w - 2 * p), Y = (k: number) => h - p - ((k - min) / (max - min)) * (h - 2 * p);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label="Weight over time">
      {[0, 1, 2].map(i => <line key={i} x1={p} x2={w - p} y1={p + i * ((h - 2 * p) / 2)} y2={p + i * ((h - 2 * p) / 2)} stroke="var(--line)" />)}
      <motion.polyline fill="none" stroke="var(--aarav)" strokeWidth="2" points={pts.map(x => `${X(x.day)},${Y(x.kg)}`).join(' ')} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1 }} />
      {pts.map(x => <g key={x.day}><circle cx={X(x.day)} cy={Y(x.kg)} r="3.5" fill="var(--aarav)" /><text x={X(x.day)} y={Y(x.kg) - 8} fontSize="10" textAnchor="middle" fill="var(--mute)">{x.kg}</text></g>)}
      <text x={p} y={h - 6} fontSize="10" fill="var(--faint)">Day 1</text><text x={w - p} y={h - 6} fontSize="10" textAnchor="end" fill="var(--faint)">Day 75</text>
    </svg>
  );
}

export default function ChallengePage() {
  const { challengeToday, waterMl, nudged, say } = useStore();
  const checks = challenge.rules.filter(r => r.kind !== 'water');
  const waterDone = waterMl >= challenge.waterTargetMl;
  const done = checks.filter(r => challengeToday[r.id]).length + (waterDone ? 1 : 0);
  const total = challenge.rules.length;
  const tick = (id: string) => useStore.setState(s => ({ challengeToday: { ...s.challengeToday, [id]: !s.challengeToday[id] } }));
  return (
    <Page>
      <PageHead eyebrow="My space · private to you" title={<>Day {challenge.day} <span className="mute">of {challenge.length}</span></>} sub={`Ends ${fmtDate(challenge.endDate)}, a week before the first function.`}>
        <Chip tone="gold">{challenge.mode} · {challenge.graceLeft} grace days left</Chip>
        <Link to="/challenge/setup" className="btn">Setup</Link>
      </PageHead>
      <div className="split">
        <section>
          <ScrollHeading title="Today's check-in" aside={<span className="small mute" data-testid="done-count">{done}/{total} done</span>} />
          <div className="rows">
            {challenge.rules.map(r => r.kind === 'water' ? (
              <div key={r.id} className="row" style={{ minHeight: 64 }}><Droplets size={18} className="aarav" /><div className="grow"><b>Water · {(challenge.waterTargetMl / 1000).toFixed(1)} L</b><div className="small mute" data-testid="water">{(waterMl / 1000).toFixed(2)} L so far</div><div className="bar" style={{ marginTop: 6, maxWidth: 260 }}><i style={{ width: `${Math.min(100, (waterMl / challenge.waterTargetMl) * 100)}%`, background: 'var(--aarav)' }} /></div></div><button className="btn" onClick={() => useStore.setState(s => ({ waterMl: s.waterMl + 250 }))} aria-label="Add 250 ml water">+250 ml</button></div>
            ) : r.kind === 'photo' ? (
              <div key={r.id} className="row" style={{ minHeight: 64 }}><CheckBox on={!!challengeToday[r.id]} onChange={() => tick(r.id)} label={r.label} /><div className="grow"><b>{r.label}</b><div className="small mute">{r.detail}</div></div><button className="btn sm" onClick={() => { tick(r.id); say('Photo saved privately'); }}><Camera size={13} /> Camera</button></div>
            ) : (
              <div key={r.id} className="row" style={{ minHeight: 60, cursor: 'pointer' }} onClick={() => tick(r.id)}><CheckBox on={!!challengeToday[r.id]} onChange={() => tick(r.id)} label={r.label} /><div className="grow"><b>{r.label}</b>{r.detail && <div className="small mute">{r.detail}</div>}</div></div>
            ))}
          </div>
        </section>
        <section className="stack l">
          <div><ScrollHeading title="Couple" />
            <div className="hstack" style={{ gap: 28, flexWrap: 'nowrap' }}>
              <div className="stack s" style={{ alignItems: 'center' }}><Ring pct={(done / total) * 100} size={88} stroke={8} color="var(--aarav)" label={`${done}/${total}`} /><span className="small">Aarav</span></div>
              <div className="stack s" style={{ alignItems: 'center' }}><Ring pct={100} size={88} stroke={8} color="var(--meera)" label={`${challenge.partnerSummary.done}/${challenge.partnerSummary.total}`} /><span className="small">Meera</span></div>
              <div className="stack s"><div className="small"><Flame size={14} style={{ verticalAlign: -2, color: 'var(--rose)' }} /> Joint streak <b>{challenge.streak}</b></div><button className="btn sm" disabled={nudged} onClick={() => { useStore.setState({ nudged: true }); say('Nudge sent to Meera'); }}><Bell size={13} /> {nudged ? 'Nudged' : 'Nudge Meera'}</button></div>
            </div>
            <p className="small mute" style={{ marginTop: 8 }}><Lock size={11} style={{ verticalAlign: -1 }} /> You see Meera's status only, never her rules or notes.</p>
          </div>
          <div className="grid2" style={{ gap: 16 }}><div className="stat"><b>{challenge.streak}</b><span>current streak</span></div><div className="stat"><b>{challenge.best}</b><span>best streak · {challenge.restarts} restart</span></div></div>
        </section>
      </div>
      <section>
        <ScrollHeading title="75 days" aside={<span className="tiny mute"><span className="dotc" style={{ background: 'var(--sage)' }} /> done <span className="dotc" style={{ background: 'var(--gold)' }} /> grace <span className="dotc" style={{ background: 'var(--rose)' }} /> missed</span>} />
        <div className="heat" role="img" aria-label="75 day heatmap" data-testid="heatmap">{challenge.history.map((h, i) => <i key={i} className={h} title={`Day ${i + 1}: ${h}`} />)}</div>
      </section>
      <section className="grid2" style={{ gap: 48 }}>
        <div><ScrollHeading title="Weight" /><WeightChart /></div>
        <div><ScrollHeading title="Progress photos" />
          <div className="grid3" style={{ gap: 12 }}>{['Day 1', 'Day 9', 'Today'].map((d, i) => <div key={d} className="stack s"><div className="photo" style={{ aspectRatio: '3/4', background: ['#EFE4D3', '#E6EBE1', '#DDEBEB'][i], display: 'grid', placeItems: 'center' }}><Lock size={18} className="mute" /></div><span className="tiny mute">{d}</span></div>)}</div>
          <p className="small mute" style={{ marginTop: 8 }}>Private gallery. Day 1 vs today slider arrives with the real app.</p></div>
      </section>
    </Page>
  );
}

export function ChallengeSetup() {
  const say = useStore(s => s.say);
  const [len, setLen] = useState(75); const [mode, setMode] = useState<'Hard' | 'Steady'>('Steady'); const [preset, setPreset] = useState('steady'); const [doc, setDoc] = useState(false); const [custom, setCustom] = useState('');
  const p = challengePresets.find(x => x.id === preset)!;
  return (
    <Page>
      <div><Link to="/challenge" className="small mute"><ArrowLeft size={13} style={{ verticalAlign: -2 }} /> Back to challenge</Link></div>
      <PageHead title="Set up your challenge" sub="Pick a length, a mode and the rules. Only you see the details; Meera sees how many you completed." />
      <div className="split">
        <div className="stack l">
          <Field label="Length"><div className="hstack"><Seg value={String(len) as '30'} onChange={v => setLen(Number(v))} options={[{ id: '30', label: '30 days' }, { id: '50', label: '50 days' }, { id: '75', label: '75 days' }]} /></div></Field>
          <Field label="Mode"><Seg value={mode} onChange={setMode} options={[{ id: 'Steady', label: 'Steady · 3 grace days' }, { id: 'Hard', label: 'Hard · miss a rule, restart' }]} /></Field>
          <div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Rule preset</span><div className="grid3" style={{ gap: 12 }}>{challengePresets.map(c => <button key={c.id} className={`opt ${preset === c.id ? 'on' : ''}`} onClick={() => { setPreset(c.id); setMode(c.mode as 'Hard'); }}><b>{c.name}</b><span className="small mute">{c.rules.length} rules</span></button>)}</div></div>
          <div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Rules</span>{p.rules.map(r => <div key={r} className="row" style={{ minHeight: 40 }}>{r}</div>)}<form className="hstack" style={{ flexWrap: 'nowrap' }} onSubmit={e => { e.preventDefault(); if (custom.trim()) { say('Custom rule added (mock)'); setCustom(''); } }}><input className="input" placeholder="Add a custom rule" aria-label="Custom rule" value={custom} onChange={e => setCustom(e.target.value)} /><button className="btn sm">Add</button></form></div>
        </div>
        <div className="stack">
          <div className="banner"><span>Check with your doctor before starting a new training or diet plan, especially if you have a health condition.</span></div>
          <label className="hstack" style={{ cursor: 'pointer' }}><input type="checkbox" checked={doc} onChange={e => setDoc(e.target.checked)} aria-label="I have checked with my doctor" /> I have checked with my doctor</label>
          <button className="btn primary" disabled={!doc} onClick={() => say(`${len}-day ${mode} challenge saved`)}>Start on 21 Nov</button>
        </div>
      </div>
    </Page>
  );
}
