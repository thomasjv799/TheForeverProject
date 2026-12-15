import { useState } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'motion/react';
import { Plus, Camera, Link2, Lock, ThumbsUp, ThumbsDown, Pencil, ExternalLink } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, Check, Ring, Field, SharedOverlay, Avatars, Avatar, toast, EditSheet, EditableRow, ImagePicker, useDraft, WithContext, Empty, ChoiceChips } from '../ui';
import { useStore, newId } from '../store';
import { usesApi, TODAY, daysUntil } from '../data/source';
import { showMemoryDate } from '@data/journeyApi';
import { Chip, pctOf } from '../components';
import { fileToDataUrl } from '../data/extra';
import { LilyMark } from '../countdown';

/* ================= Our Journey ================= */
const blankMemory = (): M.Memory => ({ id: newId('mm'), date: '', place: '', title: '', story: '', tint: '#EFE4D8' });
export function JourneyPage() {
  const { memories, upsert, remove } = useStore(); const [sel, setSel] = useState<string | null>(null); const [target, setTarget] = useState<M.Memory | 'new' | null>(null);
  const m = memories.find(x => x.id === sel);
  const del = (id: string) => { remove('memories', id); setSel(null); setTarget(null); toast('Memory deleted'); };
  return (
    <Page title="Our Journey" eyebrow="Our space" testId="journey-page" right={<button className="btn sm press" data-testid="memory-add" onClick={() => setTarget('new')}><Plus size={14} />Memory</button>}>
      <LayoutGroup>
        <div className="card" style={{ marginBottom: 20, background: 'var(--gold-t)' }} data-testid="on-this-day"><div className="eyebrow" style={{ color: '#8a6a2a' }}>On this day · {M.onThisDay.year}</div><div style={{ fontSize: 17, fontWeight: 600, marginTop: 4 }}>{M.onThisDay.text}</div></div>
        <div style={{ position: 'relative', paddingLeft: 28 }}>
          <div style={{ position: 'absolute', left: 8, top: 8, bottom: 8, width: 2, background: 'var(--hair)' }} />
          {memories.map(x => (
            <div key={x.id} style={{ position: 'relative', marginBottom: 16 }}>
              <i className="dot" style={{ position: 'absolute', left: -26, top: 22, width: 14, height: 14, background: 'var(--rose)', border: '3px solid var(--bg)' }} />
              <WithContext menu={[{ label: 'Open', run: () => setSel(x.id) }, { label: 'Edit', run: () => setTarget(x) }, { label: 'Delete', run: () => del(x.id), danger: true }]}>
                <motion.div layoutId={'mem-' + x.id} role="button" tabIndex={0} className="press" data-testid={'memory-' + x.id} onClick={() => setSel(x.id)} onKeyDown={e => e.key === 'Enter' && setSel(x.id)} transition={{ type: 'spring', duration: 0.5, bounce: 0.06 }} style={{ display: 'block', width: '100%', textAlign: 'left', background: x.tint, borderRadius: 22, padding: 0, color: '#2a2622', overflow: 'hidden', cursor: 'pointer', position: 'relative' }}>
                  {x.photo && <div className="photo-thumb" data-testid={'memory-photo-' + x.id} style={{ height: 180, backgroundImage: `url(${x.photo})` }} />}
                  <div style={{ padding: 18 }}>
                    <div className="tiny" style={{ fontWeight: 600, color: '#6b6258' }}>{x.date} · {x.place}</div><div style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>{x.title}</div><div style={{ marginTop: 4, maxWidth: 560 }}>{x.story}</div>
                  </div>
                  <button className="iconbtn press" aria-label={'Edit ' + x.title} data-testid={'memory-edit-' + x.id} style={{ position: 'absolute', top: 10, right: 10, background: 'rgba(255,255,255,.7)' }} onClick={e => { e.stopPropagation(); setTarget(x); }}><Pencil size={15} /></button>
                </motion.div>
              </WithContext>
            </div>))}
          {memories.length === 0 && <Empty>No memories yet. Add the first one.</Empty>}
        </div>
        <AnimatePresence>{m && <SharedOverlay key={m.id} layoutId={'mem-' + m.id} color={m.tint} label={m.title} onClose={() => setSel(null)}>
          <div className="stack">
            <div><div className="eyebrow">{usesApi ? showMemoryDate(m.date) : m.date} · {m.place}</div><h2 className="large-title">{m.title}</h2></div>
            <p style={{ fontSize: 18 }}>{m.story}</p>
            {m.photo ? <div className="photo-thumb" style={{ height: 260, borderRadius: 18, backgroundImage: `url(${m.photo})` }} /> : <div style={{ height: 120, borderRadius: 18, background: m.tint, display: 'grid', placeItems: 'center', color: '#6b6258' }}><span className="hstack" style={{ gap: 6 }}><Camera size={16} />No photo yet</span></div>}
            <div className="hstack"><button className="btn tint press" data-testid="memory-detail-edit" onClick={() => setTarget(m)}><Pencil size={14} />Edit</button><button className="btn red press" onClick={() => del(m.id)}>Delete</button></div>
          </div></SharedOverlay>}</AnimatePresence>
      </LayoutGroup>
      <MemorySheet target={target} onClose={() => setTarget(null)} onSave={f => { upsert('memories', f); toast(target === 'new' ? 'Memory added' : 'Memory updated'); setTarget(null); }} onDelete={id => del(id)} />
    </Page>
  );
}
function MemorySheet({ target, onClose, onSave, onDelete }: { target: M.Memory | 'new' | null; onClose: () => void; onSave: (m: M.Memory) => void; onDelete: (id: string) => void }) {
  const [f, p, isNew] = useDraft(target, blankMemory);
  return (
    <EditSheet open={!!target} onClose={onClose} title={isNew ? 'New memory' : 'Edit memory'} testId="memory-sheet" canSave={!!f.title.trim()} onSave={() => onSave({ ...f, title: f.title.trim(), date: f.date || 'Today', place: f.place || 'Poonthoppu' })} onDelete={isNew ? undefined : () => onDelete(f.id)}>
      <Field label="Photo"><ImagePicker testId="memory-photo-input" value={f.photo} height={150} onPick={async file => p({ photo: await fileToDataUrl(file) })} onClear={() => p({ photo: undefined })} /></Field>
      <Field label="Title"><input className="field" data-testid="memory-title" value={f.title} onChange={e => p({ title: e.target.value })} /></Field>
      <div className="hstack"><div className="grow"><Field label="When"><input className="field" placeholder="Dec 2026" value={f.date} onChange={e => p({ date: e.target.value })} /></Field></div><div className="grow"><Field label="Where"><input className="field" value={f.place} onChange={e => p({ place: e.target.value })} /></Field></div></div>
      <Field label="Story"><textarea className="field" value={f.story} onChange={e => p({ story: e.target.value })} /></Field>
    </EditSheet>
  );
}

/* ================= Honeymoon ================= */
const KINDS: { value: M.ResearchItem['kind']; label: string }[] = [{ value: 'destination', label: 'Destination' }, { value: 'stay', label: 'Stay' }, { value: 'activity', label: 'Activity' }, { value: 'flight', label: 'Flight' }, { value: 'other', label: 'Other' }];
const RSTATUS: { value: M.ResearchItem['status']; label: string }[] = [{ value: 'idea', label: 'Idea' }, { value: 'shortlisted', label: 'Shortlisted' }, { value: 'booked', label: 'Booked' }, { value: 'dropped', label: 'Dropped' }];
const blankResearch = (): M.ResearchItem => ({ id: newId('rs'), title: '', kind: 'destination', notes: '', status: 'idea', votes: {} });
const blankDay = (): M.Trip['days'][number] => ({ id: newId('td'), date: useStore.getState().trip.from, title: '', items: [] });

export function HoneymoonPage() {
  const { trip, set } = useStore(); const [kind, setKind] = useState<'all' | M.ResearchItem['kind']>('all');
  const [rt, setRt] = useState<M.ResearchItem | 'new' | null>(null); const [dt, setDt] = useState<M.Trip['days'][number] | 'new' | null>(null); const [decide, setDecide] = useState(false); const [tripEdit, setTripEdit] = useState(false);
  const [who, setWho] = useState<'mine' | 'partner' | 'shared'>('mine'); const [newPack, setNewPack] = useState(''); const [newDoc, setNewDoc] = useState('');
  const setTrip = (p: Partial<M.Trip>) => set({ trip: { ...trip, ...p } });
  const nights = daysUntil(trip.to) - daysUntil(trip.from);
  const research = trip.research.filter(r => kind === 'all' || r.kind === kind);
  const vote = (id: string, v: 'up' | 'down') => setTrip({ research: trip.research.map(r => (r.id === id ? { ...r, votes: { ...r.votes, thomas: r.votes.thomas === v ? undefined : v } } : r)) });
  const prog = (k: 'mine' | 'partner' | 'shared') => { if (k === 'partner' && trip.partnerPacked) return [trip.partnerPacked.packed, trip.partnerPacked.total] as const; const l = trip.packing[k]; return [l.filter(x => x.packed).length, l.length] as const; };
  const packList = trip.packing[who];
  const setPack = (k: 'mine' | 'partner' | 'shared', list: { id?: string; item: string; packed: boolean }[]) => setTrip({ packing: { ...trip.packing, [k]: list } });
  const score = (r: M.ResearchItem) => Object.values(r.votes).reduce((a, v) => a + (v === 'up' ? 1 : v === 'down' ? -1 : 0), 0);
  return (
    <Page title="Honeymoon" eyebrow="Our space" testId="honeymoon-page" right={!trip.decided ? <button className="btn sm press" data-testid="decide-open" onClick={() => setDecide(true)}>Decide destination</button> : undefined}>
      <div className="card" style={{ background: 'linear-gradient(135deg, #2F6F73, #7A8B6F)', color: '#fff', marginBottom: 6 }} data-testid="trip-card">
        <div className="hstack"><div className="eyebrow grow" style={{ color: 'rgba(255,255,255,.85)' }}>{M.fmtDate(trip.from)} to {M.fmtDate(trip.to)} · {nights} nights</div><button className="iconbtn press" aria-label="Edit trip" onClick={() => setTripEdit(true)} style={{ background: 'rgba(255,255,255,.2)', color: '#fff' }}><Pencil size={15} /></button></div>
        <div className="num" style={{ fontSize: 40 }} data-testid="trip-destination">{trip.decided ? trip.destination : 'Destination not decided'}</div>
        {!trip.decided && <div style={{ fontSize: 14, opacity: .9 }}>Pick from the research board below, then tap Decide destination.</div>}
        <div className="bar" style={{ background: 'rgba(255,255,255,.25)', margin: '12px 0 6px' }}><i style={{ width: pctOf(trip.booked, trip.budget) + '%', background: '#fff' }} /></div><div style={{ fontSize: 13.5 }}>{M.inr(trip.booked)} booked of {M.inr(trip.budget)} budget</div>
      </div>

      <GroupTitle right={<button className="link press" data-testid="research-add" onClick={() => setRt('new')}><Plus size={14} style={{ verticalAlign: -2 }} /> Add</button>}>Research board</GroupTitle>
      <div style={{ marginBottom: 8 }}><Segmented value={kind} onChange={setKind} testId="research-kind" options={[{ value: 'all', label: 'All' }, ...KINDS]} /></div>
      <Group testId="research">
        {research.length === 0 && <Row><span className="sub">Nothing here yet. Add a destination, stay, activity or flight.</span></Row>}
        {research.map(r => (
          <EditableRow key={r.id} testId={'research-' + r.id} onEdit={() => setRt(r)} onDelete={() => { setTrip({ research: trip.research.filter(x => x.id !== r.id) }); toast('Removed'); }}>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <div className="grow">
                <div className="t">{r.title} <Chip>{KINDS.find(k => k.value === r.kind)?.label}</Chip> <Chip tone={r.status === 'booked' ? 'sage' : r.status === 'shortlisted' ? 'gold' : r.status === 'dropped' ? 'red' : undefined}>{RSTATUS.find(k => k.value === r.status)?.label}</Chip></div>
                <div className="s">{[r.price ? M.inr(r.price) : '', r.notes].filter(Boolean).join(' · ')}</div>
                {r.link && <a className="s link" href={r.link} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} style={{ display: 'inline-flex', gap: 3, alignItems: 'center' }}><ExternalLink size={11} />Open link</a>}
              </div>
              <div className="hstack" style={{ gap: 4 }} onPointerDown={e => e.stopPropagation()}>
                <Avatar id="helena" size={20} /><span className="tiny" data-testid={'votes-helena-' + r.id}>{r.votes.helena === 'up' ? '👍' : r.votes.helena === 'down' ? '👎' : '–'}</span>
                <button className={`iconbtn press ${r.votes.thomas === 'up' ? '' : 'plain'}`} data-testid={'vote-up-' + r.id} aria-label={'Vote up ' + r.title} aria-pressed={r.votes.thomas === 'up'} style={{ width: 30, height: 30, ...(r.votes.thomas === 'up' ? { background: 'var(--sage)', color: '#fff' } : null) }} onClick={e => { e.stopPropagation(); vote(r.id, 'up'); }}><ThumbsUp size={14} /></button>
                <button className={`iconbtn press ${r.votes.thomas === 'down' ? '' : 'plain'}`} data-testid={'vote-down-' + r.id} aria-label={'Vote down ' + r.title} aria-pressed={r.votes.thomas === 'down'} style={{ width: 30, height: 30, ...(r.votes.thomas === 'down' ? { background: 'var(--red)', color: '#fff' } : null) }} onClick={e => { e.stopPropagation(); vote(r.id, 'down'); }}><ThumbsDown size={14} /></button>
                <b className="tiny" data-testid={'score-' + r.id} style={{ minWidth: 18, textAlign: 'center' }}>{score(r) > 0 ? '+' : ''}{score(r)}</b>
              </div>
            </div>
          </EditableRow>))}
      </Group>
      <div className="tiny" style={{ margin: '6px 16px' }}>Votes from both of you. Swipe left to edit or delete.</div>

      <GroupTitle right={<button className="link press" data-testid="day-add" onClick={() => setDt('new')}><Plus size={14} style={{ verticalAlign: -2 }} /> Day</button>}>Day-by-day plan</GroupTitle>
      <Group testId="itinerary">
        {trip.days.length === 0 && <Row><span className="sub">No days planned yet.</span></Row>}
        {[...trip.days].sort((a, b) => a.date.localeCompare(b.date)).map(d => (
          <EditableRow key={d.id} testId={'day-' + d.id} onEdit={() => setDt(d)} onDelete={() => { setTrip({ days: trip.days.filter(x => x.id !== d.id) }); toast('Day removed'); }}>
            <div className="row" style={{ alignItems: 'flex-start' }}><div style={{ width: 74 }}><div className="tiny" style={{ fontWeight: 700, color: 'var(--rose)' }}>{M.fmtShort(d.date)}</div></div><div className="grow"><div className="t">{d.title}</div>{d.items.map(x => <div key={x} className="s">· {x}</div>)}</div></div>
          </EditableRow>))}
      </Group>

      <GroupTitle right={<Segmented value={who} onChange={setWho} testId="pack-seg" options={[{ value: 'mine', label: 'Mine' }, { value: 'partner', label: "Helena's" }, { value: 'shared', label: 'Shared' }]} />}>Packing</GroupTitle>
      {who === 'partner' ? (
        <div className="card hstack" data-testid="partner-packing" style={{ gap: 16 }}><Ring size={72} pct={pctOf(...prog('partner'))} color="var(--helena)"><b>{prog('partner')[0]}/{prog('partner')[1]}</b></Ring><div><div style={{ fontWeight: 600 }}>Helena has packed {prog('partner')[0]} of {prog('partner')[1]}</div><div className="sub hstack" style={{ gap: 4 }}><Lock size={12} />You see progress only, not her list.</div></div></div>
      ) : <Group testId="packing">
        {packList.map((x, i) => <EditableRow key={x.item + i} onEdit={() => setPack(who, packList.map((y, j) => (j === i ? { ...y, packed: !y.packed } : y)))} onDelete={() => setPack(who, packList.filter((_, j) => j !== i))}><div className="row"><Check on={x.packed} onChange={() => setPack(who, packList.map((y, j) => (j === i ? { ...y, packed: !y.packed } : y)))} /><span className="grow">{x.item}</span></div></EditableRow>)}
        <form className="row" onSubmit={e => { e.preventDefault(); if (newPack.trim()) { setPack(who, [...packList, { id: newId('pk'), item: newPack.trim(), packed: false }]); setNewPack(''); } }}><Plus size={18} color="var(--rose)" /><input className="cell" style={{ flex: 1 }} placeholder="Add an item" value={newPack} onChange={e => setNewPack(e.target.value)} data-testid="pack-input" /></form>
      </Group>}

      <GroupTitle>Travel documents</GroupTitle>
      <Group testId="trip-docs">
        {trip.documents.map((d, i) => <EditableRow key={d.name + i} onEdit={() => setTrip({ documents: trip.documents.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })} onDelete={() => setTrip({ documents: trip.documents.filter((_, j) => j !== i) })}><div className="row"><Check on={d.done} onChange={() => setTrip({ documents: trip.documents.map((x, j) => (j === i ? { ...x, done: !x.done } : x)) })} /><span className="grow">{d.name}</span></div></EditableRow>)}
        <form className="row" onSubmit={e => { e.preventDefault(); if (newDoc.trim()) { setTrip({ documents: [...trip.documents, { id: newId('tdoc'), name: newDoc.trim(), done: false }] }); setNewDoc(''); } }}><Plus size={18} color="var(--rose)" /><input className="cell" style={{ flex: 1 }} placeholder="Add a document" value={newDoc} onChange={e => setNewDoc(e.target.value)} /></form>
      </Group>

      <ResearchSheet target={rt} onClose={() => setRt(null)} onSave={r => { setTrip({ research: trip.research.some(x => x.id === r.id) ? trip.research.map(x => (x.id === r.id ? r : x)) : [...trip.research, r] }); toast('Saved'); setRt(null); }} onDelete={id => { setTrip({ research: trip.research.filter(x => x.id !== id) }); setRt(null); toast('Removed'); }} />
      <DaySheet target={dt} onClose={() => setDt(null)} onSave={d => { setTrip({ days: trip.days.some(x => x.id === d.id) ? trip.days.map(x => (x.id === d.id ? d : x)) : [...trip.days, d] }); toast('Day saved'); setDt(null); }} onDelete={id => { setTrip({ days: trip.days.filter(x => x.id !== id) }); setDt(null); }} />
      <DecideSheet open={decide} onClose={() => setDecide(false)} />
      <TripSheet open={tripEdit} onClose={() => setTripEdit(false)} />
    </Page>
  );
}

function ResearchSheet({ target, onClose, onSave, onDelete }: { target: M.ResearchItem | 'new' | null; onClose: () => void; onSave: (r: M.ResearchItem) => void; onDelete: (id: string) => void }) {
  const [f, p, isNew] = useDraft(target, blankResearch);
  return (
    <EditSheet open={!!target} onClose={onClose} title={isNew ? 'New research item' : 'Edit research item'} testId="research-sheet" canSave={!!f.title.trim()} onSave={() => onSave({ ...f, title: f.title.trim() })} onDelete={isNew ? undefined : () => onDelete(f.id)}>
      <Field label="Title"><input className="field" data-testid="research-title" value={f.title} onChange={e => p({ title: e.target.value })} /></Field>
      <Field label="Type"><ChoiceChips value={f.kind} onChange={v => p({ kind: v })} options={KINDS} /></Field>
      <div className="hstack"><div className="grow"><Field label="Price (₹)"><input className="field" inputMode="numeric" value={f.price ?? ''} onChange={e => p({ price: Number(e.target.value.replace(/\D/g, '')) || undefined })} /></Field></div><div className="grow"><Field label="Status"><select className="field" value={f.status} onChange={e => p({ status: e.target.value as M.ResearchItem['status'] })}>{RSTATUS.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}</select></Field></div></div>
      <Field label="Link"><input className="field" placeholder="https://" value={f.link ?? ''} onChange={e => p({ link: e.target.value || undefined })} /></Field>
      <Field label="Notes"><textarea className="field" value={f.notes} onChange={e => p({ notes: e.target.value })} /></Field>
    </EditSheet>
  );
}
function DaySheet({ target, onClose, onSave, onDelete }: { target: M.Trip['days'][number] | 'new' | null; onClose: () => void; onSave: (d: M.Trip['days'][number]) => void; onDelete: (id: string) => void }) {
  const [f, p, isNew] = useDraft(target, blankDay); const [text, setText] = useState('');
  const open = !!target; const [last, setLast] = useState<string>('');
  if (open && last !== f.id) { setLast(f.id); setText(f.items.join('\n')); }
  if (!open && last) setLast('');
  return (
    <EditSheet open={open} onClose={onClose} title={isNew ? 'New day' : 'Edit day'} testId="day-sheet" canSave={!!f.title.trim()} onSave={() => onSave({ ...f, title: f.title.trim(), items: text.split('\n').map(s => s.trim()).filter(Boolean) })} onDelete={isNew ? undefined : () => onDelete(f.id)}>
      <Field label="Date"><input className="field" type="date" value={f.date} onChange={e => p({ date: e.target.value })} /></Field>
      <Field label="Title"><input className="field" data-testid="day-title" value={f.title} onChange={e => p({ title: e.target.value })} /></Field>
      <Field label="Plan (one item per line)"><textarea className="field" value={text} onChange={e => setText(e.target.value)} /></Field>
    </EditSheet>
  );
}
function DecideSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { trip, set } = useStore(); const dests = trip.research.filter(r => r.kind === 'destination' && r.status !== 'dropped'); const [pick, setPick] = useState(''); const [other, setOther] = useState('');
  const chosen = other.trim() || dests.find(d => d.id === pick)?.title || '';
  return (
    <EditSheet open={open} onClose={onClose} title="Decide destination" testId="decide-sheet" saveLabel="Decide" canSave={!!chosen} onSave={() => { set({ trip: { ...trip, destination: chosen, decided: true, research: trip.research.map(r => (r.id === pick && !other.trim() ? { ...r, status: 'shortlisted' as const } : r)) } }); toast(`Destination: ${chosen}`); setPick(''); setOther(''); onClose(); }}>
      <div className="sub" style={{ marginBottom: 10 }}>Pick one of your shortlisted destinations, or type a new one.</div>
      <Group>{dests.map(d => <Row key={d.id} onClick={() => { setPick(d.id); setOther(''); }}><div className="grow"><div className="t">{d.title}</div><div className="s">{d.price ? M.inr(d.price) : ''} · {Object.entries(d.votes).map(([k, v]) => `${M.member(k)?.short} ${v === 'up' ? '👍' : '👎'}`).join(' · ') || 'no votes'}</div></div>{pick === d.id && !other.trim() && <Chip tone="sage">Chosen</Chip>}</Row>)}</Group>
      <div style={{ marginTop: 12 }}><Field label="Or somewhere else"><input className="field" value={other} onChange={e => setOther(e.target.value)} placeholder="Destination" /></Field></div>
    </EditSheet>
  );
}
function TripSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { trip, set } = useStore(); const [f, setF] = useState({ from: trip.from, to: trip.to, budget: trip.budget, booked: trip.booked, destination: trip.destination, decided: trip.decided });
  return (
    <EditSheet open={open} onClose={onClose} title="Edit trip" testId="trip-sheet" onSave={() => { set({ trip: { ...trip, ...f } }); onClose(); toast('Trip updated'); }}>
      <div className="hstack"><div className="grow"><Field label="From"><input className="field" type="date" value={f.from} onChange={e => setF({ ...f, from: e.target.value })} /></Field></div><div className="grow"><Field label="To"><input className="field" type="date" value={f.to} onChange={e => setF({ ...f, to: e.target.value })} /></Field></div></div>
      <div className="hstack"><div className="grow"><Field label="Budget (₹)"><input className="field" inputMode="numeric" value={f.budget} onChange={e => setF({ ...f, budget: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></Field></div><div className="grow"><Field label="Booked (₹)"><input className="field" inputMode="numeric" value={f.booked} onChange={e => setF({ ...f, booked: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></Field></div></div>
      <Field label="Destination"><input className="field" value={f.destination} onChange={e => setF({ ...f, destination: e.target.value })} /></Field>
      <Group><Row><span className="grow">Destination decided</span><input type="checkbox" checked={f.decided} onChange={e => setF({ ...f, decided: e.target.checked })} aria-label="Decided" /></Row></Group>
    </EditSheet>
  );
}

/* ================= Decisions ================= */
const blankDecision = (): M.Decision => ({ id: newId('dc'), question: '', options: [], chosen: 0, decidedBy: ['thomas', 'helena'], date: TODAY, reason: '' });
export function DecisionsPage() {
  const { decisions, upsert, remove } = useStore(); const [target, setTarget] = useState<M.Decision | 'new' | null>(null);
  const del = (id: string) => { remove('decisions', id); setTarget(null); toast('Decision deleted'); };
  return (
    <Page title="Decisions" eyebrow="Our space" testId="decisions-page" right={<button className="btn sm press" data-testid="decision-add" onClick={() => setTarget('new')}><Plus size={14} />Log</button>}>
      <div className="hstack tiny" style={{ marginBottom: 10, gap: 6 }}><LilyMark size={14} />Every decision you have made together, and why. Swipe left to edit or delete.</div>
      <Group testId="decision-list">
        {decisions.length === 0 && <Row><span className="sub">No decisions logged yet.</span></Row>}
        {decisions.map(d => (
          <EditableRow key={d.id} testId={'decision-' + d.id} onEdit={() => setTarget(d)} onDelete={() => del(d.id)}>
            <div className="row" style={{ alignItems: 'flex-start' }}>
              <div className="grow">
                <div style={{ fontSize: 16.5, fontWeight: 650, letterSpacing: '-0.01em' }}>{d.question}</div>
                <div className="hstack wrap" style={{ margin: '6px 0', gap: 6 }}>{d.options.map((o, i) => <span key={o + i} className={`chip ${i === d.chosen ? 'sage' : ''}`} style={i === d.chosen ? { fontWeight: 700 } : { textDecoration: 'line-through', opacity: .6 }}>{o}</span>)}</div>
                <div className="sub">{d.reason}</div>
                <div className="hstack" style={{ marginTop: 8 }}><Avatars ids={d.decidedBy} size={20} /><span className="tiny grow">{M.fmtDate(d.date)}</span>{d.linked && <span className="chip"><Link2 size={11} />{d.linked}</span>}</div>
              </div>
            </div>
          </EditableRow>))}
      </Group>
      <DecisionSheet target={target} onClose={() => setTarget(null)} onSave={d => { upsert('decisions', d, target === 'new'); toast(target === 'new' ? 'Decision logged' : 'Decision updated'); setTarget(null); }} onDelete={del} />
    </Page>
  );
}
function DecisionSheet({ target, onClose, onSave, onDelete }: { target: M.Decision | 'new' | null; onClose: () => void; onSave: (d: M.Decision) => void; onDelete: (id: string) => void }) {
  const [f, p, isNew] = useDraft(target, blankDecision); const [opts, setOpts] = useState(''); const [last, setLast] = useState('');
  if (target && last !== f.id) { setLast(f.id); setOpts(f.options.join(', ')); }
  if (!target && last) setLast('');
  const list = opts.split(',').map(s => s.trim()).filter(Boolean);
  const toggle = (id: M.MemberId) => p({ decidedBy: f.decidedBy.includes(id) ? f.decidedBy.filter(x => x !== id) : [...f.decidedBy, id] });
  return (
    <EditSheet open={!!target} onClose={onClose} title={isNew ? 'Log a decision' : 'Edit decision'} testId="decision-sheet" canSave={!!f.question.trim()} onSave={() => { const o = list.length ? list : ['Yes', 'No']; onSave({ ...f, question: f.question.trim(), options: o, chosen: Math.min(f.chosen, o.length - 1) }); }} onDelete={isNew ? undefined : () => onDelete(f.id)}>
      <Field label="Question"><input className="field" data-testid="decision-question" value={f.question} onChange={e => p({ question: e.target.value })} /></Field>
      <Field label="Options (comma separated)"><input className="field" data-testid="decision-options" value={opts} onChange={e => setOpts(e.target.value)} /></Field>
      <Field label="Chosen"><select className="field" data-testid="decision-chosen" value={Math.min(f.chosen, Math.max(list.length - 1, 0))} onChange={e => p({ chosen: Number(e.target.value) })}>{(list.length ? list : ['Yes', 'No']).map((o, i) => <option key={o + i} value={i}>{o}</option>)}</select></Field>
      <Field label="Reason"><textarea className="field" data-testid="decision-reason" value={f.reason} onChange={e => p({ reason: e.target.value })} /></Field>
      <div className="hstack"><div className="grow"><Field label="Date"><input className="field" type="date" value={f.date} onChange={e => p({ date: e.target.value })} /></Field></div><div className="grow"><Field label="Linked to"><input className="field" placeholder="Vendor · Grace Caterers" value={f.linked ?? ''} onChange={e => p({ linked: e.target.value || undefined })} /></Field></div></div>
      <Field label="Decided by"><div className="hstack">{(['thomas', 'helena'] as M.MemberId[]).map(id => <button key={id} type="button" className="chip press" aria-pressed={f.decidedBy.includes(id)} onClick={() => toggle(id)} style={f.decidedBy.includes(id) ? { background: M.member(id)!.color, color: '#fff' } : undefined}><Avatar id={id} size={18} />{M.member(id)!.short}</button>)}</div></Field>
    </EditSheet>
  );
}
