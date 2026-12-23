import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Droplets, Flame, Bell, ArrowLeft, Lock, Plus, Minus, Pencil, Trash2, Camera, Check, ImagePlus } from 'lucide-react';
import { challenge, daysUntil, fmtDate, todayISO, workspace } from '@mock';
import { usesApi } from '../data/source';
import type { DayLog } from '@mock';
import { challengePresets } from '../data/extra';
import { useStore } from '../store';
import { pickImage } from '../images';
import { Page, PageHead, Ring, Chip, CheckBox, ScrollHeading, Field, Seg, Drawer, useSaving } from '../components/ui';
import { motion } from 'motion/react';
import { useCouple, Partner } from '../people';

const TARGET = challenge.waterTargetMl;
/** What the API takes (docs/openapi.yaml, ChallengeInput). */
const MIN_DAYS = 7, MAX_DAYS = 365;
const LENGTHS = [30, 45, 60, 75];
const MODES = ['Flexible', 'Steady', 'Hard'] as const;
const fmtLong = (iso: string) => new Date(iso + 'T00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtDay = (iso: string) => new Date(iso + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const statusLabel: Record<DayLog['status'], string> = { done: 'Done', partial: 'Partly done', grace: 'Grace day', missed: 'Missed', today: 'In progress', future: 'Not started' };
const statusTone: Record<DayLog['status'], string> = { done: 'sage', partial: 'sage', grace: 'gold', missed: 'rose', today: 'teal', future: '' };

function WeightChart({ pts, length }: { pts: { day: number; kg: number }[]; length: number }) {
  if (pts.length < 2) return <p className="small mute">Log your weight on two days to see a line.</p>;
  const w = 560, h = 190, p = 30; const span = Math.max(1, length - 1);
  const min = Math.min(...pts.map(x => x.kg)) - 0.5, max = Math.max(...pts.map(x => x.kg)) + 0.5;
  const X = (d: number) => p + ((d - 1) / span) * (w - 2 * p), Y = (k: number) => h - p - ((k - min) / (max - min)) * (h - 2 * p);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', height: 'auto' }} role="img" aria-label="Weight over time">
      {[0, 1, 2].map(i => <line key={i} x1={p} x2={w - p} y1={p + i * ((h - 2 * p) / 2)} y2={p + i * ((h - 2 * p) / 2)} stroke="var(--line)" />)}
      <motion.polyline fill="none" stroke="var(--joel)" strokeWidth="2" points={pts.map(x => `${X(x.day)},${Y(x.kg)}`).join(' ')} initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1 }} />
      {pts.map(x => <g key={x.day}><circle cx={X(x.day)} cy={Y(x.kg)} r="4" fill="var(--joel)" /><text x={X(x.day)} y={Y(x.kg) - 9} fontSize="12" textAnchor="middle" fill="var(--mute)">{x.kg}</text></g>)}
      <text x={p} y={h - 6} fontSize="12" fill="var(--faint)">Day 1</text><text x={w - p} y={h - 6} fontSize="12" textAnchor="end" fill="var(--faint)">Day {length}</text>
    </svg>
  );
}

const addWater = (ml: number) => (d: DayLog) => ({ waterMl: Math.max(0, d.waterMl + ml) });

function WaterStepper({ ml, onAdd }: { ml: number; onAdd: (ml: number) => void }) {
  return (
    <div className="row" style={{ minHeight: 76 }} data-testid="water-row">
      <Droplets size={22} className="accent" />
      <div className="grow"><b>Water · {(TARGET / 1000).toFixed(1)} L</b> <Chip tone="solid"><Lock size={12} /> Mandatory</Chip>
        <div className="small mute" data-testid="water">{(ml / 1000).toFixed(2)} L so far{ml >= TARGET ? ' · target reached' : ''}</div>
        <div className="bar" style={{ marginTop: 8, maxWidth: 300 }}><i style={{ width: `${Math.min(100, (ml / TARGET) * 100)}%`, background: 'var(--joel)' }} /></div></div>
      <div className="hstack" style={{ gap: 6, flexWrap: 'nowrap' }}>
        <button type="button" className="icon-btn" aria-label="Remove 250 ml water" onClick={() => onAdd(-250)}><Minus size={16} /></button>
        <button type="button" className="btn" onClick={() => onAdd(250)} aria-label="Add 250 ml water"><Plus size={16} /> 250 ml</button>
      </div>
    </div>
  );
}

function DayPanel({ date, onClose }: { date: string | null; onClose: () => void }) {
  const couple = useCouple();
  const { chal, patchDay, commitDay } = useStore();
  const d = chal.log.find(x => x.date === date);
  const idx = d ? chal.log.indexOf(d) : -1;
  const editable = d?.date === todayISO();
  return (
    <Drawer open={!!d} onClose={onClose} title={d ? `Day ${idx + 1} · ${fmtDay(d.date)}` : ''} label="Day log">
      {d && (
        <div className="stack l" data-testid="day-log">
          <div className="hstack"><span className="h2" style={{ fontSize: 24 }}>{fmtLong(d.date)}</span><Chip tone={statusTone[d.status]} >{statusLabel[d.status]}</Chip></div>
          {d.status === 'future' ? (
            <div className="locked"><Lock size={22} /><b>Not started</b><span>Day {idx + 1} opens on {fmtDay(d.date)}.</span></div>
          ) : (
            <>
              <div className="rows">
                {chal.rules.filter(r => r.kind === 'check').map(r => {
                  const v = d.done[r.id];
                  return (
                    <div key={r.id} className="row" data-testid="day-rule">
                      {editable ? <CheckBox on={!!v} label={`${r.label} on this day`} onChange={() => patchDay(d.date, x => ({ done: { [r.id]: !x.done[r.id] } }))} />
                        : <span className={`dotc`} style={{ width: 14, height: 14, background: v ? 'var(--sage)' : v === false ? 'var(--rose)' : 'var(--line-strong)' }} aria-hidden />}
                      <div className="grow"><b>{r.label}</b>{r.mandatory && <span className="tiny mute"> · mandatory</span>}</div>
                      {!editable && <span className="small mute">{v ? 'Done' : v === false ? 'Missed' : 'Not tracked'}</span>}
                    </div>
                  );
                })}
              </div>
              {editable ? <WaterStepper ml={d.waterMl} onAdd={ml => patchDay(d.date, addWater(ml))} /> : (
                <div className="stack s"><div className="hstack" style={{ justifyContent: 'space-between' }}><b>Water</b><span className="small mute num">{d.waterMl} ml of {TARGET} ml</span></div><div className="bar"><i style={{ width: `${Math.min(100, (d.waterMl / TARGET) * 100)}%`, background: 'var(--joel)' }} /></div></div>
              )}
              {editable
                ? <Field label="Note for today"><textarea className="textarea" aria-label="Day note" maxLength={2000} placeholder="How did today go?" value={d.note ?? ''} onChange={e => patchDay(d.date, () => ({ note: e.target.value }), false)} onBlur={() => commitDay(d.date)} /></Field>
                : <div className="stack s"><span className="eyebrow">Note</span><p>{d.note || <span className="mute">No note for this day.</span>}</p></div>}
              <p className="small mute"><Lock size={12} style={{ verticalAlign: -1 }} /> Private. {Partner(couple)} sees only your daily status.</p>
            </>
          )}
        </div>
      )}
    </Drawer>
  );
}

/** Today's weight, saved on its own; an empty field clears it. */
function WeightForm({ saved }: { saved: number | null }) {
  const couple = useCouple();
  const { logWeight, say } = useStore();
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const text = draft ?? (saved === null ? '' : String(saved));
  const kg = text === '' ? null : Math.round(Number(text) * 10) / 10;
  const save = () => {
    if (busy) return;
    setBusy(true); setError('');
    logWeight(kg).then(() => { setDraft(null); say(kg === null ? 'Weight cleared' : 'Weight saved'); }, e => setError((e as Error).message || "Couldn't save it. Try again."))
      .finally(() => setBusy(false));
  };
  return (
    <form className="stack s" style={{ marginTop: 16 }} data-testid="weight-form" onSubmit={e => { e.preventDefault(); save(); }}>
      <div className="hstack" style={{ alignItems: 'flex-end' }}>
        <Field label="Today's weight (kg)"><input className="input num" style={{ width: 140 }} type="number" inputMode="decimal" step="0.1" min="1" max="499" value={text} onChange={e => setDraft(e.target.value)} /></Field>
        <button type="submit" className="btn" disabled={busy || draft === null}>{busy ? 'Saving…' : 'Save weight'}</button>
      </div>
      {error && <p className="small rose" role="alert">{error}</p>}
      <p className="small mute"><Lock size={12} style={{ verticalAlign: -1 }} /> Private. {Partner(couple)} never sees your weight.</p>
    </form>
  );
}

/** Adds a rule of the person's own. Saved at once, apart from the plan in Setup. */
function AddRule() {
  const { addRule, say } = useStore();
  const [label, setLabel] = useState(''); const [detail, setDetail] = useState(''); const [error, setError] = useState('');
  const [busy, run] = useSaving();
  const add = () => run(async () => {
    if (!label.trim()) { setError('Write the rule first.'); return; }
    if (await addRule(label.trim(), detail.trim())) { setLabel(''); setDetail(''); say('Rule added'); }
  });
  return (
    <form className="stack" style={{ marginTop: 16 }} onSubmit={e => { e.preventDefault(); void add(); }}>
      <div className="grid2" style={{ gap: 12 }}>
        <Field label="New rule" error={error}><input className="input" aria-label="New rule label" maxLength={120} placeholder="e.g. Stretch for 10 minutes" value={label} onChange={e => { setLabel(e.target.value); setError(''); }} /></Field>
        <Field label="Detail (optional)"><input className="input" aria-label="New rule detail" maxLength={300} value={detail} onChange={e => setDetail(e.target.value)} /></Field>
      </div>
      <div><button type="submit" className="btn" data-testid="add-rule" disabled={busy}><Plus size={15} /> Add rule</button></div>
    </form>
  );
}

export default function ChallengePage() {
  const couple = useCouple();
  const { chal, nudged, say, patchDay, commitDay, setChallengeMode, patchRule, commitRule, removeRule, setWeeklyPhoto, partnerStatus } = useStore();
  const [edit, setEdit] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const found = chal.log.find(d => d.date === todayISO());
  if (!found) return <Page><PageHead eyebrow="My space · private to you" title="Forever Challenge" sub={usesApi && !chal.log.length ? 'Loading your challenge…' : 'Today is outside your challenge. Change its dates or add rules in Setup.'}><Link to="/challenge/setup" className="btn">Setup</Link></PageHead></Page>;
  const today = found;
  const dayNo = usesApi ? chal.day : chal.log.indexOf(today) + 1;
  // Her ring and the streak you share: numbers only, from her status in api mode.
  const hers = usesApi ? partnerStatus?.challenge : null;
  const herDone = usesApi ? hers?.doneToday ?? 0 : challenge.partnerSummary.done;
  const herTotal = usesApi ? hers?.totalToday ?? 0 : challenge.partnerSummary.total;
  const coupleStreak = usesApi ? hers?.jointStreak ?? 0 : chal.streak;
  const weights = chal.log.flatMap((d, i) => d.weightKg ? [{ day: i + 1, kg: d.weightKg }] : []);
  const waterDone = today.waterMl >= TARGET;
  const checks = chal.rules.filter(r => r.kind === 'check');
  const done = checks.filter(r => today.done[r.id]).length + (waterDone ? 1 : 0);
  const total = chal.rules.length;
  const mandatory = chal.rules.filter(r => r.mandatory); const custom = chal.rules.filter(r => !r.mandatory);
  const tick = (id: string) => patchDay(today.date, d => ({ done: { [id]: !d.done[id] } }));
  const thisWeek = [...chal.weeklyPhotos].filter(w => w.date <= todayISO()).pop();
  const ruleRow = (r: (typeof chal.rules)[number]) => (
    <div key={r.id} className="row" style={{ minHeight: 64 }} data-testid={r.mandatory ? 'rule-mandatory' : 'rule-custom'} data-rule={r.id}>
      <CheckBox on={!!today.done[r.id]} onChange={() => tick(r.id)} label={r.label} />
      <div className="grow">
        {edit && !r.mandatory ? (
          <div className="stack s">
            <input className="input" aria-label={`Rule label ${r.label}`} value={r.label} onChange={e => patchRule(r.id, { label: e.target.value })} onBlur={() => commitRule(r.id)} />
            <input className="input" aria-label={`Rule detail ${r.label}`} placeholder="Detail (optional)" value={r.detail} onChange={e => patchRule(r.id, { detail: e.target.value })} onBlur={() => commitRule(r.id)} />
          </div>
        ) : (
          <><b style={{ fontSize: 17 }}>{r.label}</b>{r.mandatory && <> <Chip tone="solid"><Lock size={12} /> Mandatory</Chip></>}{r.detail && <div className="small mute">{r.detail}</div>}</>
        )}
      </div>
      {edit && !r.mandatory && <button type="button" className="icon-btn sm bare" aria-label={`Remove rule ${r.label}`} onClick={() => { removeRule(r.id); say('Rule removed'); }}><Trash2 size={17} /></button>}
    </div>
  );
  return (
    <Page>
      <PageHead eyebrow="My space · private to you" title={<>Forever Challenge · Day {dayNo} <span className="mute">of {usesApi ? chal.length : chal.log.length}</span></>} sub={usesApi || chal.endDate !== challenge.endDate ? `Ends ${fmtDate(chal.endDate)}.` : `Ends ${fmtDate(challenge.endDate)}, ${daysUntil(workspace.weddingDate) - daysUntil(challenge.endDate)} days before the Wedding Mass.`}>
        <Chip tone="gold" >{chal.mode}{chal.mode === 'Steady' ? ` · ${chal.graceLeft} grace days left` : ''}</Chip>
        <Link to="/challenge/setup" className="btn">Setup</Link>
      </PageHead>

      <section aria-label="Mode">
        <div className="hstack" style={{ alignItems: 'flex-start', gap: 24 }}>
          <Seg value={chal.mode} onChange={setChallengeMode} label="Challenge mode" options={MODES.map(m => ({ id: m, label: m }))} />
          <p className="mute grow" style={{ minWidth: 240, paddingTop: 8 }} data-testid="mode-help">{challenge.modeHelp[chal.mode]}</p>
        </div>
      </section>

      <div className="split">
        <section>
          <ScrollHeading title="Today's check-in" aside={<div className="hstack"><span className="small mute" data-testid="done-count">{done}/{total} done</span><button type="button" className={`btn sm ${edit ? 'primary' : ''}`} data-testid="edit-rules" aria-pressed={edit} onClick={() => setEdit(e => !e)}><Pencil size={14} /> {edit ? 'Done editing' : 'Edit rules'}</button></div>} />
          <div className="eyebrow" style={{ margin: '16px 0 0' }}>For everyone · cannot be changed</div>
          <div className="rows">
            {mandatory.map(r => r.kind === 'water' ? <WaterStepper key={r.id} ml={today.waterMl} onAdd={ml => patchDay(today.date, addWater(ml))} /> : ruleRow(r))}
          </div>
          <div className="eyebrow" style={{ margin: '24px 0 0' }}>Your own rules{edit ? ' · edit, rename or remove' : ''}</div>
          <div className="rows">
            {custom.map(r => ruleRow(r))}
            {custom.length === 0 && <div className="small mute" style={{ padding: '16px 4px' }}>No rules of your own yet. Add one below.</div>}
          </div>
          <AddRule />
        </section>
        <section className="stack l">
          <div><ScrollHeading title="Couple" />
            <div className="hstack" style={{ gap: 28 }}>
              <div className="stack s" style={{ alignItems: 'center' }}><Ring pct={(done / total) * 100} size={96} stroke={9} color="var(--joel)" label={`${done}/${total}`} /><span className="small">{couple.me?.short ?? 'You'}</span></div>
              <div className="stack s" style={{ alignItems: 'center' }}><Ring pct={herTotal ? (herDone / herTotal) * 100 : 0} size={96} stroke={9} color="var(--tara)" label={herTotal ? `${herDone}/${herTotal}` : '–'} /><span className="small">{Partner(couple)}</span></div>
              <div className="stack s"><div className="small"><Flame size={15} style={{ verticalAlign: -2, color: 'var(--rose)' }} /> {usesApi ? 'Together' : 'Streak'} <b>{coupleStreak}</b></div>{/* Notifications aren't built, so there is nothing to send (#32). */}{!usesApi && <button className="btn sm" disabled={nudged} onClick={() => { useStore.setState({ nudged: true }); say(`Nudge sent to ${couple.partnerName}`); }}><Bell size={14} /> {nudged ? 'Nudged' : `Nudge ${couple.partnerName}`}</button>}</div>
            </div>
            <p className="small mute" style={{ marginTop: 10 }}><Lock size={12} style={{ verticalAlign: -1 }} /> You see {couple.partnerName === 'your partner' ? "your partner's" : `${couple.partnerName}'s`} status only, never their rules, notes or photos.</p>
          </div>
          <div className="grid2" style={{ gap: 16 }}><div className="stat"><b>{chal.streak}</b><span>current streak</span></div><div className="stat"><b>{chal.best}</b><span>best streak · {chal.restarts} restarts</span></div></div>
        </section>
      </div>

      <section>
        <ScrollHeading title={`${chal.log.length} days`} aside={<span className="tiny mute"><span className="dotc" style={{ background: 'var(--sage)' }} /> done <span className="dotc" style={{ background: 'color-mix(in srgb, var(--sage) 45%, var(--surface))' }} /> partly <span className="dotc" style={{ background: 'var(--kasavu)' }} /> grace <span className="dotc" style={{ background: 'var(--rose)' }} /> missed</span>} />
        <p className="small mute" style={{ margin: '8px 0 14px' }}>Tap any day to open its log.</p>
        <div className="heat" role="group" aria-label={`${chal.log.length} day grid`} data-testid="heatmap">
          {chal.log.map((d, i) => (
            <button key={d.date} type="button" className={`${d.status} ${open === d.date ? 'open' : ''}`} data-day={i + 1} data-status={d.status} aria-label={`Day ${i + 1}, ${fmtDay(d.date)}: ${statusLabel[d.status]}`} onClick={() => setOpen(d.date)}>{i + 1}</button>
          ))}
        </div>
      </section>

      <section data-testid="weekly-photos">
        <ScrollHeading title="Weekly progress photos" aside={<span className="small mute"><Lock size={12} style={{ verticalAlign: -1 }} /> private to you</span>} />
        {thisWeek && (
          <div className="banner" style={{ margin: '14px 0 20px' }} data-testid="week-prompt">
            <Camera size={20} />
            <div className="grow"><b>This week's photo</b><div className="small mute">Week {thisWeek.week} · from {fmtDate(thisWeek.date)}. {thisWeek.uploaded ? 'Added. Upload again to replace it.' : 'One photo a week, same spot and light if you can.'}</div></div>
          </div>
        )}
        <div className="grid4" style={{ gap: 20 }}>
          {chal.weeklyPhotos.map(w => {
            const future = w.date > todayISO(); const current = w.week === thisWeek?.week;
            return (
              <div key={w.week} className="week-slot" data-testid={`week-${w.week}`}>
                <div className={`frame ${w.uploaded ? 'has' : ''}`} style={current && !w.uploaded ? { borderColor: 'var(--accent)', borderStyle: 'solid' } : undefined}>
                  {w.url ? <img src={w.url} alt={`Week ${w.week} progress`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} data-testid={`week-img-${w.week}`} />
                    : w.uploaded ? <span style={{ background: 'linear-gradient(135deg, var(--sage-soft), var(--soft))', width: '100%', height: '100%', display: 'grid', placeItems: 'center' }}><span className="stack s" style={{ alignItems: 'center' }}><Check size={20} className="sage" /><span className="tiny">Saved privately</span></span></span>
                    : future ? <span className="stack s" style={{ alignItems: 'center' }}><Lock size={18} /><span className="tiny">Opens {fmtDay(w.date)}</span></span>
                    : <span className="stack s" style={{ alignItems: 'center' }}><ImagePlus size={22} /><span className="tiny">{current ? 'Add this week\'s photo' : 'Missed week'}</span></span>}
                </div>
                <div className="hstack" style={{ justifyContent: 'space-between' }}><b className="small">Week {w.week}</b><span className="tiny mute">{fmtDay(w.date)}</span></div>
                {!future && (
                  <label className="btn sm file-btn" style={{ alignSelf: 'flex-start' }}><Camera size={14} /> {w.uploaded ? 'Replace' : 'Upload'}
                    <input type="file" accept="image/*" aria-label={`Upload photo for week ${w.week}`} data-testid={current ? 'weekly-photo-input' : `weekly-photo-input-${w.week}`} onChange={async e => {
                      const f = e.target.files?.[0]; if (!f) return; const r = await pickImage(f); setWeeklyPhoto(w.week, r.url);
                      say(r.persisted ? `Week ${w.week} photo saved privately` : 'Large photo kept for this session only (over 1 MB after resizing)'); e.target.value = '';
                    }} /></label>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <section><ScrollHeading title="Weight" /><div style={{ maxWidth: 720, marginTop: 8 }}><WeightChart pts={weights} length={chal.log.length} /><WeightForm saved={today.weightKg ?? null} /></div></section>
      <DayPanel date={open} onClose={() => { if (open) commitDay(open); setOpen(null); }} />
    </Page>
  );
}

export function ChallengeSetup() {
  const couple = useCouple();
  const { chal, say, saveChallenge, removeRule } = useStore();
  // Only what's changed here; the rest follows the challenge, which may load after this opens.
  const [plan, setPlan] = useState<{ length?: number; startDate?: string; mode?: typeof chal.mode }>({});
  const [days, setDays] = useState<string | null>(null);  // the length as typed, until it's saved
  const [preset, setPreset] = useState(''); const [doc, setDoc] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const { length, startDate, mode } = { length: usesApi ? chal.length : chal.log.length, startDate: chal.startDate, mode: chal.mode, ...plan };
  const typed = days ?? (length ? String(length) : '');
  const badLength = days !== null && !(/^\d+$/.test(days) && +days >= MIN_DAYS && +days <= MAX_DAYS);
  const typeDays = (v: string) => { setDays(v); if (/^\d+$/.test(v) && +v >= MIN_DAYS && +v <= MAX_DAYS) setPlan({ ...plan, length: Number(v) }); };
  const newRules = (challengePresets.find(x => x.id === preset)?.rules ?? []).filter(r => !chal.rules.some(x => x.label === r));
  const save = () => {
    if (busy || badLength) return;
    setBusy(true); setError('');
    saveChallenge(plan, newRules).then(() => { setPlan({}); setDays(null); setPreset(''); say(`${length}-day ${mode} challenge saved`); }, e => setError((e as Error).message || "Couldn't save it. Try again."))
      .finally(() => setBusy(false));
  };
  const mandatory = chal.rules.filter(r => r.mandatory); const own = chal.rules.filter(r => !r.mandatory);
  return (
    <Page>
      <div><Link to="/challenge" className="small mute"><ArrowLeft size={14} style={{ verticalAlign: -2 }} /> Back to challenge</Link></div>
      <PageHead title="Set up your Forever Challenge" sub={`Pick a length, a mode and any rules of your own. Three rules are mandatory for everyone. Only you see the details; ${Partner(couple)} sees how many you completed.`} />
      <div className="split">
        <div className="stack l">
          <div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Length</span><div className="hstack" style={{ alignItems: 'flex-start' }}><Seg value={typed} onChange={typeDays} label="Length" options={LENGTHS.map(n => ({ id: String(n), label: `${n} days` }))} />
            <Field label="Or your own number of days" error={badLength && `Enter a whole number from ${MIN_DAYS} to ${MAX_DAYS}.`}><input className="input num" style={{ width: 120 }} type="number" inputMode="numeric" min={MIN_DAYS} max={MAX_DAYS} step={1} aria-label="Number of days" value={typed} onChange={e => typeDays(e.target.value)} /></Field></div><p className="small mute">Changing the length keeps your start date and logs, and moves the end date.</p></div>
          <Field label="Start date"><input className="input" style={{ maxWidth: 220 }} type="date" required value={startDate} onChange={e => setPlan({ ...plan, startDate: e.target.value })} /></Field>
          <div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Mode</span><Seg value={mode} onChange={m => setPlan({ ...plan, mode: m })} label="Mode" options={MODES.map(m => ({ id: m, label: m }))} /><p className="small mute">{challenge.modeHelp[mode]}</p></div>
          <div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Mandatory rules · for everyone</span>
            <div className="rows">{mandatory.map(r => <div key={r.id} className="row" style={{ minHeight: 52 }}><Lock size={16} className="mute" /><b className="grow">{r.label}</b><span className="small mute">{r.detail}</span></div>)}</div></div>
          <div className="stack s" data-testid="setup-own-rules"><span className="tiny mute" style={{ fontWeight: 500 }}>Your own rules · saved as you add them</span>
            <div className="rows">{own.map(r => <div key={r.id} className="row" style={{ minHeight: 52 }}><b className="grow">{r.label}</b><span className="small mute">{r.detail}</span><button type="button" className="icon-btn sm bare" aria-label={`Remove rule ${r.label}`} onClick={() => { removeRule(r.id); say('Rule removed'); }}><Trash2 size={17} /></button></div>)}</div>
            <AddRule /></div>
          <div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Add rules from a preset</span><div className="grid3" style={{ gap: 12 }}>{challengePresets.map(c => <button key={c.id} type="button" className={`opt ${preset === c.id ? 'on' : ''}`} aria-pressed={preset === c.id} onClick={() => setPreset(preset === c.id ? '' : c.id)}><b>{c.name}</b><span className="small mute">{c.rules.length} extra rules</span></button>)}</div>
            {newRules.map(r => <div key={r} className="row" style={{ minHeight: 48 }}>{r}</div>)}</div>
        </div>
        <div className="stack">
          <div className="banner"><span>Check with your doctor before starting a new training or diet plan, especially if you have a health condition.</span></div>
          <label className="hstack" style={{ cursor: 'pointer', minHeight: 44 }}><input type="checkbox" style={{ width: 22, height: 22 }} checked={doc} onChange={e => setDoc(e.target.checked)} aria-label="I have checked with my doctor" /> I have checked with my doctor</label>
          <button className="btn primary" disabled={!doc || busy || !startDate || badLength} onClick={save}>{busy ? 'Saving…' : 'Save plan'}</button>
          {error && <p className="small rose" role="alert">{error}</p>}
        </div>
      </div>
    </Page>
  );
}
