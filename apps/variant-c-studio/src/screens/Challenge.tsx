import { useState } from 'react';
import { Lock, Flame, Minus, Plus, Trash2, Bell, Camera, Droplets } from 'lucide-react';
import { fmtDate, fmtShort, type DayLog } from '@mock';
import { challenge, workspace, partner, short } from '../data/live';
import { daysUntil, usesApi } from '../data/source';
import { useStore } from '../store';
import { Avatar, Bar, Cell, Check_, Empty, PageHeader, Pill, Ring, Seg, Vis } from '../components/ui';
import { done } from '../hooks';
import { readImage } from '../lib';

const MyChip = () => <Pill kind="outline" style={{ marginBottom: 8 }}><Lock size={10} />My space · private to you</Pill>;
const WATER = () => challenge.waterTargetMl;
const statusLabel: Record<DayLog['status'], string> = { done: 'All rules done', partial: 'Partly done', grace: 'Grace day', missed: 'Missed', today: 'Today', future: 'Not started' };

/** In api mode the log arrives after the first render; until a day is "today" there's nothing to tick. */
export function Challenge() {
  const ready = useStore(s => s.ch.log.some(l => l.status === 'today'));
  return ready ? <ChallengeBody /> : <div className="page"><PageHeader title="Forever Challenge" chip={<MyChip />} /><Empty sub={usesApi ? 'Loading your challenge…' : 'No challenge day today.'} /></div>;
}

function ChallengeBody() {
  const { ch, setMode, setCheck, setWater, addRule, editRule, removeRule, restoreRule, setWeekPhoto, setNudged, setDayNote } = useStore();
  const [sel, setSel] = useState<string | null>(null); const [rule, setRule] = useState('');
  const todayLog = ch.log.find(l => l.status === 'today')!; const tIdx = ch.log.indexOf(todayLog);
  const isDone = (l: DayLog, id: string, kind: string) => (kind === 'water' ? l.waterMl >= WATER() : !!l.done[id]);
  const doneToday = ch.rules.filter(r => isDone(todayLog, r.id, r.kind)).length;
  const day = ch.log.find(l => l.date === sel);
  const dayIdx = day ? ch.log.indexOf(day) : -1;
  const today = workspace.today;
  return (
    <div className="page">
      <PageHeader title="Forever Challenge" chip={<MyChip />} sub={`${challenge.name} · day ${tIdx + 1} of ${challenge.length} · ${fmtDate(challenge.startDate)} to ${fmtDate(challenge.endDate)}`} actions={<Seg value={ch.mode} onChange={m => { setMode(m); done(`Mode: ${m}`, undefined, challenge.modeHelp[m]); }} options={(['Flexible', 'Steady', 'Hard'] as const).map(m => ({ v: m, label: m, title: challenge.modeHelp[m] }))} />} />
      <div className="card mb16 flex ai-c g16 wrap" style={{ background: 'var(--accent-t)', border: 0 }}>
        <Ring pct={((tIdx + 1) / challenge.length) * 100} size={78} stroke={7} color="var(--gold)"><b>{tIdx + 1}</b></Ring>
        <div className="grow" style={{ minWidth: 220 }}><div className="disp" style={{ fontSize: 26 }}>{ch.mode} mode</div><div className="small ink2" data-testid="mode-help">{challenge.modeHelp[ch.mode]}</div></div>
        <div className="flex g16 small"><div><div className="muted tiny">Streak</div><b className="flex ai-c g4"><Flame size={13} color="var(--gold)" />{challenge.streak}</b></div><div><div className="muted tiny">Best</div><b>{challenge.best}</b></div><div><div className="muted tiny">Restarts</div><b>{challenge.restarts}</b></div>{ch.mode === 'Steady' && <div><div className="muted tiny">Grace left</div><b>{challenge.graceLeft}</b></div>}</div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(340px,1fr))', alignItems: 'start' }}>
        <div className="card" data-testid="today-card">
          <div className="card-h"><span className="h3">Today · {fmtShort(today)}</span><span className="tiny muted">{doneToday}/{ch.rules.length} rules</span></div>
          {ch.rules.map((r, ri) => {
            const on = isDone(todayLog, r.id, r.kind);
            return (
              <div key={r.id} className="row-line small" data-testid={r.mandatory ? 'rule-mandatory' : 'rule-custom'}>
                {r.kind === 'water' ? <Droplets size={16} color="var(--thomas)" /> : <Check_ on={on} onChange={v => setCheck(r.id, v)} label={'Done: ' + r.label} />}
                <div className="grow">{r.mandatory ? <><span className="med">{r.label}</span><div className="tiny muted">{r.detail}</div></> : <Cell value={r.label} ariaLabel={'Rule name ' + r.label} onCommit={v => v.trim() && editRule(r.id, { label: v.trim() })} />}</div>
                {r.kind === 'water' && <div className="flex ai-c g6" data-testid="water-stepper"><button className="btn icon sm" aria-label="Less water" onClick={() => setWater(todayLog.waterMl - 250)}><Minus size={12} /></button><b className="num nowrap" data-testid="water-value">{(todayLog.waterMl / 1000).toFixed(2).replace(/\.?0+$/, '')} / {WATER() / 1000} L</b><button className="btn icon sm" aria-label="More water" onClick={() => setWater(todayLog.waterMl + 250)}><Plus size={12} /></button></div>}
                {r.mandatory ? <span className="tiny muted flex ai-c g4" title="Mandatory rules can't be edited or removed"><Lock size={11} />Mandatory</span>
                  : <button className="btn ghost icon sm" aria-label={'Remove rule ' + r.label} onClick={() => { const copy = { ...r }; removeRule(r.id); done(`Rule “${r.label}” removed`, () => restoreRule(copy, ri)); }}><Trash2 size={13} /></button>}
              </div>
            );
          })}
          <form className="flex g8 mt12" onSubmit={e => { e.preventDefault(); if (rule.trim()) { addRule(rule.trim()); done(`Rule “${rule.trim()}” added`); setRule(''); } }}><input className="input" aria-label="New rule" placeholder="Add your own rule, e.g. Stretch 10 min" value={rule} onChange={e => setRule(e.target.value)} /><button className="btn">Add rule</button></form>
          <div className="field mt12"><label>Note for today</label><textarea className="textarea" rows={2} aria-label="Note for today" value={todayLog.note ?? ''} onChange={e => setDayNote(todayLog.date, e.target.value)} /></div>
          <div className="tiny muted mt8 flex ai-c g4"><Vis v="private" />Only the three mandatory rules are the same for everyone.</div>
        </div>

        <div className="flex col g16">
          <div className="card" data-testid="heatmap-card">
            <div className="card-h"><span className="h3">History</span><span className="tiny muted">Click any day to open its log</span></div>
            <div className="heat">{ch.log.map((l, i) => <button key={l.date} className={'hd ' + l.status + (sel === l.date ? ' sel' : '')} aria-label={`Day ${i + 1}, ${fmtShort(l.date)}, ${statusLabel[l.status]}`} data-testid={`day-${i + 1}`} onClick={() => setSel(l.date)}>{i + 1}</button>)}</div>
            <div className="flex g12 wrap tiny muted mt12">{[['done', 'Done'], ['partial', 'Partial'], ['grace', 'Grace'], ['today', 'Today'], ['future', 'Not started']].map(([k, l]) => <span key={k} className="flex ai-c g4"><i className={'hd ' + k} style={{ width: 12, height: 12, display: 'inline-block', aspectRatio: 'auto' }} />{l}</span>)}</div>
            {day && (
              <div className="mt16" data-testid="day-panel" style={{ borderTop: '1px solid var(--line)', paddingTop: 14 }}>
                <div className="flex jc-b ai-c mb8"><div><div className="h3">Day {dayIdx + 1} · {fmtShort(day.date)}</div><div className="tiny muted">{day.status === 'future' ? `Starts in ${daysUntil(day.date)} days` : day.status === 'today' ? 'Editable today' : 'Read only'}</div></div><Pill kind={day.status === 'done' ? 'sage' : day.status === 'grace' || day.status === 'partial' ? 'gold' : ''}>{statusLabel[day.status]}</Pill></div>
                {day.status === 'future' ? <div className="small muted">Not started. This day opens on {fmtShort(day.date)}.</div> : <>
                  {ch.rules.map(r => <div key={r.id} className="row-line small"><span className="grow">{r.label}</span>{r.kind === 'water' ? <b className="num">{(day.waterMl / 1000).toFixed(2).replace(/\.?0+$/, '')} L</b> : day.status === 'today' ? <Check_ on={!!day.done[r.id]} onChange={v => setCheck(r.id, v)} label={`Day panel: ${r.label}`} /> : <Pill kind={day.done[r.id] ? 'sage' : r.mandatory ? 'rose' : ''}>{day.done[r.id] ? 'Done' : r.id in day.done ? 'Missed' : '–'}</Pill>}</div>)}
                  <div className="small mt8"><b>Water</b> {day.waterMl / 1000} of {WATER() / 1000} L</div>
                  {day.note ? <div className="small ink2 mt8">“{day.note}”</div> : <div className="small muted mt8">No note for this day.</div>}</>}
              </div>
            )}
          </div>

          <div className="card" data-testid="photos-card">
            <div className="card-h"><span className="h3 flex ai-c g6"><Camera size={14} />Weekly progress photo</span><Vis v="private" /></div>
            <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(92px,1fr))', gap: 8 }}>
              {ch.weekly.map(w => { const open = w.date <= today; const isNow = open && daysUntil(w.date) > -7; return (
                <div key={w.week} data-testid={`week-${w.week}`} style={{ border: '1px solid ' + (isNow ? 'var(--accent)' : 'var(--line)'), borderRadius: 12, overflow: 'hidden', background: 'var(--surface)' }}>
                  <div style={{ height: 78, background: w.url ? `center/cover url(${w.url})` : w.uploaded ? 'linear-gradient(135deg, var(--sage-t), var(--accent-t))' : 'var(--sunk)', display: 'grid', placeItems: 'center' }} data-testid={w.url ? `week-${w.week}-preview` : undefined}>{!w.url && <span className="tiny muted">{w.uploaded ? 'Uploaded' : open ? 'Due' : 'Soon'}</span>}</div>
                  <div style={{ padding: '5px 7px' }}><div className="tiny med">Week {w.week}</div>{open ? <label className="tiny" style={{ cursor: 'pointer', color: 'var(--accent)' }}>{w.uploaded ? 'Replace' : 'Upload'}<input type="file" accept="image/*" hidden aria-label={`Upload week ${w.week} photo`} onChange={async e => { const f = e.target.files?.[0]; if (f) { setWeekPhoto(w.week, await readImage(f)); done(`Week ${w.week} photo saved`, undefined, 'Private to you'); } e.target.value = ''; }} /></label> : <span className="tiny muted">{fmtShort(w.date)}</span>}</div>
                </div>); })}
            </div>
            <div className="tiny muted mt8 flex ai-c g4"><Lock size={11} />Photos stay on this device and are never shown to Helena or the AI.</div>
          </div>

          <div className="card">
            <div className="card-h"><span className="h3">{short(partner)}'s challenge</span><span className="tiny muted">Status only</span></div>
            <div className="flex ai-c g12"><Avatar id={partner} size={36} /><Ring pct={100} size={56} color={`var(--${partner})`}><b className="tiny">{challenge.partnerSummary.done}/{challenge.partnerSummary.total}</b></Ring><div className="grow small">Done for today. You see the ring, never her rules.</div><button className="btn" onClick={() => { setNudged(true); done('Nudge sent to Helena'); }}><Bell size={13} />Nudge Helena</button></div>
            {ch.nudged && <div className="tiny sage mt8">Nudge sent.</div>}
          </div>
          <div className="card"><div className="card-h"><span className="h3">Weight</span><span className="tiny muted">kg · private</span></div>
            <svg viewBox="0 0 300 70" style={{ width: '100%', height: 70 }} role="img" aria-label="Weight trend"><polyline fill="none" stroke="var(--gold)" strokeWidth="2.5" points={challenge.weightKg.map((p, i) => `${10 + (i / (challenge.weightKg.length - 1)) * 280},${10 + ((p.kg - 78.5) / (81.6 - 78.5)) * -50 + 50}`).join(' ')} /></svg>
            <div className="flex jc-b small"><span className="muted">{challenge.weightKg[0].kg} kg</span><b>{challenge.weightKg.at(-1)!.kg} kg</b></div></div>
        </div>
      </div>
    </div>
  );
}
