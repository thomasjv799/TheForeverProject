import { useState } from 'react';
import { motion } from 'motion/react';
import { Footprints, Moon, Droplets, Lock, Bell, Plus, Camera, Dumbbell } from 'lucide-react';
import * as M from '@mock';
import { Page, Rings, Ring, Group, Row, GroupTitle, Check, Segmented, Sheet, Field, toast, VisChip, EditSheet, EditableRow, ImagePicker, Stepper, useDraft, Empty } from '../ui';
import { useStore, newId, live } from '../store';
import { usesApi } from '../data/source';
import { pctOf, Chip } from '../components';
import { fileToDataUrl } from '../data/extra';

const MAND: Record<string, [React.ReactNode, string]> = { walk: [<Footprints size={17} key="w" />, '#B08D57'], sleep: [<Moon size={17} key="s" />, '#5B6C9A'], water: [<Droplets size={17} key="d" />, '#3D8FD1'] };
const PAL = ['#7A8B6F', '#C77B5A', '#7B4B7A', '#2F6F73', '#8A6A2E', '#B08D57'];
const dotColor = { done: 'var(--sage)', partial: 'var(--gold)', grace: '#6C8EBF', missed: 'var(--red)', today: 'var(--rose)', future: 'var(--fill)' } as const;
const statusLabel = { done: 'Done', partial: 'Partly done', grace: 'Grace day', missed: 'Missed', today: 'In progress', future: 'Not started' } as const;
const blankRule = (): M.ChallengeRule => ({ id: newId('r'), label: '', detail: '', kind: 'check', mandatory: false });

/** In api mode the log arrives after the first render; until a day is "today" there's nothing to tick. */
export default function ChallengePage() {
  const ready = useStore(s => s.chalLog.some(l => l.status === 'today'));
  return ready ? <ChallengeBody /> : <Page title="Forever Challenge" eyebrow="My space" testId="challenge-page"><Empty>{usesApi ? 'Loading your challenge…' : 'No challenge day today.'}</Empty></Page>;
}

function ChallengeBody() {
  const { chalRules, chalLog, chalMode, weeklyPhotos, nudged, set, setLog, upsert, remove } = useStore();
  const ch = { ...M.challenge, ...live.chalStats }; const today = chalLog.find(l => l.status === 'today')!; const waterMl = today.waterMl;
  const [ruleT, setRuleT] = useState<M.ChallengeRule | 'new' | null>(null); const [dayOpen, setDayOpen] = useState<string | null>(null);
  const checks = chalRules.filter(r => r.kind === 'check' && today.done[r.id]).length + (waterMl >= ch.waterTargetMl ? 1 : 0);
  const total = chalRules.length; const complete = checks === total;
  const week = Math.floor((ch.day - 1) / 7) + 1;
  const setWater = (v: number) => setLog(today.date, { waterMl: v });
  const toggle = (id: string) => setLog(today.date, { done: { ...today.done, [id]: !today.done[id] } });
  const wpts = ch.weightKg; const W = 300, Hh = 110; const mn = 77.5, mx = 82; const px = (d: number) => 10 + ((d - 1) / 17) * (W - 20); const py = (k: number) => 10 + ((mx - k) / (mx - mn)) * (Hh - 20);
  const path = wpts.map((p, i) => `${i ? 'L' : 'M'}${px(p.day).toFixed(1)},${py(p.kg).toFixed(1)}`).join(' ');
  const mandatory = chalRules.filter(r => r.mandatory); const custom = chalRules.filter(r => !r.mandatory);
  const upload = async (w: number, file: File) => { const url = await fileToDataUrl(file); set({ weeklyPhotos: weeklyPhotos.map(p => (p.week === w ? { ...p, url, uploaded: true } : p)) }); toast(`Week ${w} photo saved privately`); };
  const day = chalLog.find(l => l.date === dayOpen);
  return (
    <Page title="Forever Challenge" eyebrow={`My space · Day ${ch.day} of ${ch.length}`} testId="challenge-page">
      <div style={{ marginBottom: 16 }} className="stack">
        <Segmented full value={chalMode} onChange={v => set({ chalMode: v })} testId="chal-mode" options={(['Flexible', 'Steady', 'Hard'] as const).map(m => ({ value: m, label: m }))} />
        <div className="hstack wrap"><Chip tone="sage">{chalMode}</Chip><span className="sub" data-testid="mode-help">{ch.modeHelp[chalMode]}{chalMode === 'Steady' ? ` ${ch.graceLeft} grace days left.` : ''}</span></div>
        <div className="tiny">{M.fmtDate(ch.startDate)} to {M.fmtDate(ch.endDate)} · {ch.length} days · streak {ch.streak} · best {ch.best} · restarts {ch.restarts}</div>
      </div>
      <div className="desk-two">
        <div style={{ gridColumn: 'span 7' }} className="stack">
          <motion.section className="card hstack" animate={complete ? { scale: [1, 1.025, 1] } : {}} transition={{ duration: 0.5 }} style={{ gap: 20 }} data-testid="daily-ring">
            <Rings size={150} label={`${checks} of ${total} rules done`} rings={[{ pct: pctOf(checks, total), color: '#B08D57', stroke: 15 }, { pct: pctOf(waterMl, ch.waterTargetMl), color: '#3D8FD1', stroke: 15 }, { pct: pctOf(ch.day, ch.length), color: '#7A8B6F', stroke: 15 }]}>
              <div><div className="num" style={{ fontSize: 30 }} data-testid="rules-count">{checks}/{total}</div><div className="tiny">today</div></div>
            </Rings>
            <div className="stack" style={{ gap: 8 }}>
              <div><div className="tiny" style={{ color: '#B08D57', fontWeight: 700 }}>RULES</div><div style={{ fontWeight: 700, fontSize: 20 }}>{checks} of {total}</div></div>
              <div><div className="tiny" style={{ color: '#3D8FD1', fontWeight: 700 }}>WATER</div><div style={{ fontWeight: 700, fontSize: 20 }} data-testid="water-label">{(waterMl / 1000).toFixed(2)} of {ch.waterTargetMl / 1000} L</div></div>
              <div><div className="tiny" style={{ color: '#7A8B6F', fontWeight: 700 }}>DAY</div><div style={{ fontWeight: 700, fontSize: 20 }}>{ch.day} of {ch.length}</div></div>
            </div>
          </motion.section>
          {complete && <div className="card" style={{ background: 'var(--sage-t)', fontWeight: 600 }} data-testid="day-complete">Day complete. Streak is now {ch.streak + 1}.</div>}

          <div><GroupTitle right={<span className="tiny hstack" style={{ gap: 4 }}><Lock size={11} />Fixed for everyone</span>}>Mandatory rules</GroupTitle>
            <Group testId="mandatory-rules">{mandatory.map(r => { const [icon, col] = MAND[r.id] ?? [<Dumbbell size={17} key="x" />, '#7A8B6F']; const water = r.kind === 'water'; const on = water ? waterMl >= ch.waterTargetMl : !!today.done[r.id]; return (
              <Row key={r.id} testId={'rule-' + r.id} style={{ opacity: .98 }}>
                <span className="rule-tile" style={{ background: col }}>{icon}</span>
                <div className="grow"><div className="t hstack" style={{ gap: 6, textDecoration: on ? 'line-through' : 'none', color: on ? 'var(--ink3)' : undefined }}>{water ? 'Water 2.5 L' : r.label}<span data-testid={'lock-' + r.id} aria-label="Mandatory, locked" style={{ display: 'inline-flex', color: 'var(--ink3)' }}><Lock size={12} /></span></div><div className="s">{water ? `${waterMl} / ${ch.waterTargetMl} ml` : 'Every day · mandatory'}</div></div>
                {water && <Stepper testId="water" value={waterMl} onChange={setWater} step={250} max={6000} format={v => (v / 1000).toFixed(2) + ' L'} />}
                {!water && <Check on={on} onChange={() => toggle(r.id)} color={col} />}
                {water && <Check on={on} onChange={() => setWater(on ? 0 : ch.waterTargetMl)} color={col} />}
              </Row>); })}</Group></div>

          <div><GroupTitle right={<button className="link press" data-testid="rule-add" onClick={() => setRuleT('new')}><Plus size={14} style={{ verticalAlign: -2 }} /> Rule</button>}>My rules</GroupTitle>
            <Group testId="custom-rules">
              {custom.length === 0 && <Row><span className="sub">No personal rules yet. Add one, like Workout or Read 10 pages.</span></Row>}
              {custom.map((r, i) => { const on = !!today.done[r.id]; return (
                <EditableRow key={r.id} testId={'rule-' + r.id} onEdit={() => setRuleT(r)} onDelete={() => { remove('chalRules', r.id); toast('Rule removed'); }}>
                  <div className="row"><span className="rule-tile" style={{ background: PAL[i % PAL.length] }}>{(r.label[0] ?? '·').toUpperCase()}</span>
                    <div className="grow"><div className="t" style={{ textDecoration: on ? 'line-through' : 'none', color: on ? 'var(--ink3)' : undefined }}>{r.label}</div>{r.detail && <div className="s">{r.detail}</div>}</div>
                    <Check on={on} onChange={() => toggle(r.id)} color={PAL[i % PAL.length]} /></div>
                </EditableRow>); })}
            </Group>
            <div className="tiny" style={{ margin: '6px 16px' }}>Swipe left to edit or delete. Mandatory rules cannot be changed.</div></div>

          <div><GroupTitle>All {ch.length} days · tap a day</GroupTitle>
            <div className="card" data-testid="day-dots"><div className="hstack wrap" style={{ gap: 6 }}>
              {chalLog.map((l, i) => <button key={l.date} className={`daydot press ${l.status}`} data-testid={`day-dot-${i + 1}`} data-status={l.status} aria-label={`Day ${i + 1}, ${statusLabel[l.status]}`} onClick={() => setDayOpen(l.date)} style={l.status === 'future' ? undefined : { background: dotColor[l.status] }}>{i + 1}</button>)}
            </div>
              <div className="hstack wrap tiny" style={{ marginTop: 12, gap: 12 }}>{(['done', 'partial', 'grace', 'missed', 'today', 'future'] as const).map(s => <span key={s} className="hstack" style={{ gap: 4 }}><i className="dot" style={{ width: 9, height: 9, background: dotColor[s] }} />{statusLabel[s]}</span>)}</div></div></div>
        </div>

        <div style={{ gridColumn: 'span 5' }} className="stack">
          <section className="card" data-testid="couple">
            <h3>Together</h3>
            <div className="hstack" style={{ gap: 20, justifyContent: 'space-around' }}>
              <div style={{ textAlign: 'center' }}><Ring size={84} pct={pctOf(checks, total)} color="var(--thomas)"><b>{checks}/{total}</b></Ring><div className="tiny">You</div></div>
              <div style={{ textAlign: 'center' }}><Ring size={84} pct={pctOf(ch.partnerSummary.done, ch.partnerSummary.total)} color="var(--helena)" delay={0.12}><b>{ch.partnerSummary.done}/{ch.partnerSummary.total}</b></Ring><div className="tiny">Helena</div></div>
              <div style={{ textAlign: 'center' }}><div className="num" style={{ fontSize: 34 }}>{ch.streak}</div><div className="tiny">day streak</div></div>
            </div>
            <div className="hstack" style={{ marginTop: 12 }}><span className="tiny grow hstack" style={{ gap: 4 }}><Lock size={11} />Helena shares status only, never her rules or notes.</span>
              <button className="btn sm tint press" data-testid="nudge" disabled={nudged} onClick={() => { set({ nudged: true }); toast('Nudge sent to Helena'); }}><Bell size={13} />{nudged ? 'Nudged' : 'Nudge'}</button></div>
          </section>

          <section className="card" data-testid="weekly-photos">
            <h3><span className="grow">Weekly progress photo</span><VisChip v="private" /></h3>
            <div className="sub" style={{ marginBottom: 10 }}>One photo a week, same light, same spot. Only you can see these.</div>
            <ImagePicker testId="week-photo-input" value={weeklyPhotos.find(p => p.week === week)?.url} height={170} label={`Upload week ${week} photo`} onPick={f => upload(week, f)} onClear={() => set({ weeklyPhotos: weeklyPhotos.map(p => (p.week === week ? { ...p, url: undefined, uploaded: false } : p)) })} />
            <div className="hstack wrap" style={{ marginTop: 12, gap: 8 }}>
              {weeklyPhotos.map(p => (
                <label key={p.week} className="photo-thumb press" data-testid={`week-tile-${p.week}`} data-uploaded={p.uploaded ? '1' : '0'} style={{ width: 54, height: 66, borderRadius: 10, display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 700, color: p.url ? '#fff' : 'var(--ink3)', cursor: p.week <= week ? 'pointer' : 'default', opacity: p.week > week ? .45 : 1, outline: p.week === week ? '2px solid var(--kasavu)' : undefined, backgroundImage: p.url ? `url(${p.url})` : undefined, position: 'relative' }}>
                  {p.url ? '' : <span style={{ textAlign: 'center' }}>W{p.week}<br /><Camera size={11} /></span>}
                  {p.week <= week && <input type="file" accept="image/*" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) upload(p.week, f); e.target.value = ''; }} />}
                </label>))}
            </div>
            <div className="tiny" style={{ marginTop: 8 }} data-testid="photo-count">{weeklyPhotos.filter(p => p.uploaded).length} of {weeklyPhotos.length} weeks uploaded</div>
          </section>

          <section className="card"><h3>Weight (private)</h3>
            <svg viewBox={`0 0 ${W} ${Hh}`} width="100%" role="img" aria-label="Weight trend"><path d={path} fill="none" stroke="var(--thomas)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />{wpts.map(p => <circle key={p.day} cx={px(p.day)} cy={py(p.kg)} r="3.5" fill="var(--thomas)" />)}</svg>
            <div className="tiny">{wpts[0].kg} kg to {wpts[wpts.length - 1].kg} kg over {wpts[wpts.length - 1].day} days</div></section>
        </div>
      </div>

      <RuleSheet target={ruleT} onClose={() => setRuleT(null)} onSave={r => { upsert('chalRules', r); toast(ruleT === 'new' ? 'Rule added' : 'Rule updated'); setRuleT(null); }} onDelete={id => { remove('chalRules', id); setRuleT(null); toast('Rule removed'); }} />
      <DaySheet day={day} open={!!day} onClose={() => setDayOpen(null)} index={day ? chalLog.indexOf(day) + 1 : 0} />
    </Page>
  );
}

function RuleSheet({ target, onClose, onSave, onDelete }: { target: M.ChallengeRule | 'new' | null; onClose: () => void; onSave: (r: M.ChallengeRule) => void; onDelete: (id: string) => void }) {
  const [f, p, isNew] = useDraft(target, blankRule);
  return (
    <EditSheet open={!!target} onClose={onClose} title={isNew ? 'New rule' : 'Edit rule'} testId="rule-sheet" canSave={!!f.label.trim()} onSave={() => onSave({ ...f, label: f.label.trim() })} onDelete={isNew ? undefined : () => onDelete(f.id)}>
      <Field label="Rule"><input className="field" data-testid="rule-label" autoFocus placeholder="Read 10 pages" value={f.label} onChange={e => p({ label: e.target.value })} /></Field>
      <Field label="Detail (optional)"><input className="field" value={f.detail} onChange={e => p({ detail: e.target.value })} /></Field>
    </EditSheet>
  );
}

function DaySheet({ day, open, onClose, index }: { day?: M.DayLog; open: boolean; onClose: () => void; index: number }) {
  const { chalRules, setLog } = useStore(); const ch = { ...M.challenge, ...live.chalStats };
  const isToday = day?.status === 'today'; const future = day?.status === 'future';
  return (
    <Sheet open={open} onClose={onClose} title={day ? `Day ${index} · ${M.fmtShort(day.date)}` : 'Day'} testId="day-sheet">
      {day && (future ? (
        <div style={{ padding: '24px 4px', textAlign: 'center' }} data-testid="day-future"><div className="num" style={{ fontSize: 22 }}>Not started</div><div className="sub" style={{ marginTop: 6 }}>This day opens on {M.fmtDate(day.date)}.</div></div>
      ) : (
        <div className="stack" data-testid="day-log">
          <div className="hstack"><Chip tone={day.status === 'done' ? 'sage' : day.status === 'missed' ? 'red' : day.status === 'today' ? 'rose' : 'gold'}>{statusLabel[day.status]}</Chip>{!isToday && <span className="tiny">Past days are read-only.</span>}</div>
          <Group>
            {chalRules.map(r => {
              if (r.kind === 'water') { const ok = day.waterMl >= ch.waterTargetMl; return <Row key={r.id}><Droplets size={18} color="#3D8FD1" /><div className="grow"><div className="t">Water 2.5 L</div><div className="s">{(day.waterMl / 1000).toFixed(2)} L</div></div>{isToday ? <Stepper testId="daysheet-water" value={day.waterMl} onChange={v => setLog(day.date, { waterMl: v })} step={250} max={6000} format={v => (v / 1000).toFixed(2) + ' L'} /> : <Chip tone={ok ? 'sage' : 'red'}>{ok ? 'Met' : 'Short'}</Chip>}</Row>; }
              const on = !!day.done[r.id]; return <Row key={r.id}><div className="grow"><div className="t hstack" style={{ gap: 6 }}>{r.label}{r.mandatory && <Lock size={11} color="var(--ink3)" />}</div></div>{isToday ? <Check on={on} onChange={() => setLog(day.date, { done: { ...day.done, [r.id]: !on } })} /> : <Chip tone={on ? 'sage' : 'red'}>{on ? 'Done' : 'Missed'}</Chip>}</Row>;
            })}
          </Group>
          <Field label="Note">{isToday ? <textarea className="field" data-testid="day-note" placeholder="How did today go?" value={day.note ?? ''} onChange={e => setLog(day.date, { note: e.target.value })} /> : <div className="card" style={{ padding: 12 }}>{day.note || <span className="sub">No note.</span>}</div>}</Field>
        </div>))}
    </Sheet>
  );
}
