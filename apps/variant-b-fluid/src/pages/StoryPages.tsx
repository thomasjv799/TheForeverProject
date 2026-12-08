import { useState } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'motion/react';
import { Plus, Camera, Plane, Link2, Lock } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, Check, Ring, Sheet, Field, SharedOverlay, Avatars, toast, Avatar } from '../ui';
import { useStore, newId } from '../store';
import { Chip, pctOf } from '../components';
import { stays } from '../data/extra';

export function JourneyPage() {
  const { memories, set } = useStore(); const [sel, setSel] = useState<string | null>(null); const [add, setAdd] = useState(false);
  const [f, setF] = useState({ title: '', date: '', place: '', story: '' }); const m = memories.find(x => x.id === sel);
  return (
    <Page title="Our Journey" eyebrow="Our space" testId="journey-page" right={<button className="btn sm press" data-testid="memory-add" onClick={() => setAdd(true)}><Plus size={14} />Memory</button>}>
      <LayoutGroup>
        <div className="card" style={{ marginBottom: 20, background: 'var(--gold-t)' }} data-testid="on-this-day"><div className="eyebrow" style={{ color: '#8a6a2a' }}>On this day · {M.onThisDay.year}</div><div style={{ fontSize: 17, fontWeight: 600, marginTop: 4 }}>{M.onThisDay.text}</div></div>
        <div style={{ position: 'relative', paddingLeft: 28 }}>
          <div style={{ position: 'absolute', left: 8, top: 8, bottom: 8, width: 2, background: 'var(--hair)' }} />
          {memories.map(x => (
            <div key={x.id} style={{ position: 'relative', marginBottom: 16 }}>
              <i className="dot" style={{ position: 'absolute', left: -26, top: 22, width: 14, height: 14, background: 'var(--rose)', border: '3px solid var(--bg)' }} />
              <motion.button layoutId={'mem-' + x.id} className="press" data-testid={'memory-' + x.id} onClick={() => setSel(x.id)} transition={{ type: 'spring', duration: 0.5, bounce: 0.06 }} style={{ display: 'block', width: '100%', textAlign: 'left', background: x.tint, borderRadius: 22, padding: 18, color: '#2a2622' }}>
                <div className="tiny" style={{ fontWeight: 600, color: '#6b6258' }}>{x.date} · {x.place}</div><div style={{ fontSize: 22, fontWeight: 700, letterSpacing: '-0.02em' }}>{x.title}</div><div style={{ marginTop: 4, maxWidth: 560 }}>{x.story}</div>
                {x.hasPhoto && <div className="hstack tiny" style={{ marginTop: 8 }}><Camera size={13} />Photo</div>}
              </motion.button>
            </div>))}
        </div>
        <AnimatePresence>{m && <SharedOverlay key={m.id} layoutId={'mem-' + m.id} color={m.tint} label={m.title} onClose={() => setSel(null)}><div className="stack"><div><div className="eyebrow">{m.date} · {m.place}</div><h2 className="large-title">{m.title}</h2></div><p style={{ fontSize: 18 }}>{m.story}</p><div style={{ height: 220, borderRadius: 18, background: m.tint, display: 'grid', placeItems: 'center', color: '#6b6258', fontWeight: 600 }}>{m.hasPhoto ? 'Photo placeholder' : 'No photo yet'}</div></div></SharedOverlay>}</AnimatePresence>
      </LayoutGroup>
      <Sheet open={add} onClose={() => setAdd(false)} title="New memory" right={<button className="btn sm press" disabled={!f.title.trim()} data-testid="memory-save" onClick={() => { set({ memories: [...memories, { id: newId('mm'), date: f.date || 'Today', place: f.place || 'Jaipur', title: f.title.trim(), story: f.story, tint: '#EFE4D8', hasPhoto: false }] }); toast('Memory added'); setF({ title: '', date: '', place: '', story: '' }); setAdd(false); }}>Add</button>}>
        <Field label="Title"><input className="field" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></Field>
        <div className="hstack"><div className="grow"><Field label="When"><input className="field" placeholder="Dec 2026" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></Field></div><div className="grow"><Field label="Where"><input className="field" value={f.place} onChange={e => setF({ ...f, place: e.target.value })} /></Field></div></div>
        <Field label="Story"><textarea className="field" value={f.story} onChange={e => setF({ ...f, story: e.target.value })} /></Field>
      </Sheet>
    </Page>
  );
}

export function HoneymoonPage() {
  const { packed, tripDocs, set } = useStore(); const [who, setWho] = useState<'mine' | 'partner' | 'shared'>('mine'); const t = M.trip;
  const isPacked = (k: string, i: number, base: boolean) => packed[`${k}-${i}`] ?? base;
  const prog = (k: 'mine' | 'partner' | 'shared') => { const l = t.packing[k]; const n = l.filter((x, i) => isPacked(k, i, x.packed)).length; return [n, l.length] as const; };
  const nights = M.daysUntil(t.to) - M.daysUntil(t.from);
  return (
    <Page title="Honeymoon" eyebrow="Our space" testId="honeymoon-page">
      <div className="card" style={{ background: 'linear-gradient(135deg, #2F6F73, #7A8B6F)', color: '#fff', marginBottom: 6 }} data-testid="trip-card">
        <div className="eyebrow" style={{ color: 'rgba(255,255,255,.8)' }}>{M.fmtDate(t.from)} to {M.fmtDate(t.to)} · {nights} nights</div><div className="num" style={{ fontSize: 44 }}>{t.destination}</div>
        <div className="bar" style={{ background: 'rgba(255,255,255,.25)', margin: '12px 0 6px' }}><i style={{ width: pctOf(t.booked, t.budget) + '%', background: '#fff' }} /></div><div style={{ fontSize: 13.5 }}>{M.inr(t.booked)} booked of {M.inr(t.budget)} budget</div>
      </div>
      <GroupTitle>Itinerary</GroupTitle>
      <Group testId="itinerary">{t.days.map((d, i) => <Row key={i} style={{ alignItems: 'flex-start' }}><div style={{ width: 70 }}><div className="tiny" style={{ fontWeight: 700, color: 'var(--rose)' }}>{d.day}</div></div><div className="grow"><div className="t">{d.title}</div>{d.items.map(x => <div key={x} className="s">{x.includes('DEL') ? <Plane size={11} style={{ verticalAlign: -1 }} /> : '·'} {x}</div>)}</div></Row>)}</Group>
      <GroupTitle>Stays</GroupTitle><Group>{stays.map(s => <Row key={s.name}><div className="grow"><div className="t">{s.name}</div><div className="s">{s.place}</div></div><Chip>{s.nights ? `${s.nights} nights` : 'Day trip'}</Chip></Row>)}</Group>
      <GroupTitle right={<Segmented value={who} onChange={setWho} testId="pack-seg" options={[{ value: 'mine', label: 'Mine' }, { value: 'partner', label: "Meera's" }, { value: 'shared', label: 'Shared' }]} />}>Packing</GroupTitle>
      {who === 'partner' ? (
        <div className="card hstack" data-testid="partner-packing" style={{ gap: 16 }}><Ring size={72} pct={pctOf(...prog('partner'))} color="var(--meera)"><b>{prog('partner')[0]}/{prog('partner')[1]}</b></Ring><div><div style={{ fontWeight: 600 }}>Meera has packed {prog('partner')[0]} of {prog('partner')[1]}</div><div className="sub hstack" style={{ gap: 4 }}><Lock size={12} />You see progress only, not her list.</div></div></div>
      ) : <Group testId="packing">{t.packing[who].map((x, i) => <Row key={x.item}><Check on={isPacked(who, i, x.packed)} onChange={() => set({ packed: { ...packed, [`${who}-${i}`]: !isPacked(who, i, x.packed) } })} /><span className="grow">{x.item}</span></Row>)}</Group>}
      <GroupTitle>Travel documents</GroupTitle>
      <Group>{t.documents.map((d, i) => <Row key={d.name}><Check on={tripDocs[i] ?? d.done} onChange={() => set({ tripDocs: { ...tripDocs, [i]: !(tripDocs[i] ?? d.done) } })} /><span className="grow">{d.name}</span></Row>)}</Group>
    </Page>
  );
}

export function DecisionsPage() {
  const { decisions, set } = useStore(); const [add, setAdd] = useState(false); const [f, setF] = useState({ q: '', opts: '', reason: '' });
  return (
    <Page title="Decisions" eyebrow="Our space" testId="decisions-page" right={<button className="btn sm press" data-testid="decision-add" onClick={() => setAdd(true)}><Plus size={14} />Log</button>}>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(300px,1fr))' }}>{decisions.map(d => (
        <motion.div layout key={d.id} className="card" data-testid={'decision-' + d.id}>
          <div style={{ fontSize: 18, fontWeight: 700, letterSpacing: '-0.015em' }}>{d.question}</div>
          <div className="hstack wrap" style={{ margin: '10px 0' }}>{d.options.map((o, i) => <span key={o} className={`chip ${i === d.chosen ? 'sage' : ''}`} style={i === d.chosen ? { fontWeight: 700 } : { textDecoration: 'line-through', opacity: .6 }}>{o}</span>)}</div>
          <div className="sub">{d.reason}</div>
          <div className="hstack" style={{ marginTop: 12 }}><Avatars ids={d.decidedBy} size={22} /><span className="tiny grow">{M.fmtDate(d.date)}</span>{d.linked && <span className="chip"><Link2 size={11} />{d.linked}</span>}</div>
        </motion.div>))}</div>
      <Sheet open={add} onClose={() => setAdd(false)} title="Log a decision" right={<button className="btn sm press" disabled={!f.q.trim()} onClick={() => { const opts = f.opts.split(',').map(s => s.trim()).filter(Boolean); set({ decisions: [{ id: newId('dc'), question: f.q.trim(), options: opts.length ? opts : ['Yes', 'No'], chosen: 0, decidedBy: ['aarav', 'meera'], date: M.workspace.today, reason: f.reason }, ...decisions] }); toast('Decision logged'); setF({ q: '', opts: '', reason: '' }); setAdd(false); }}>Save</button>}>
        <Field label="Question"><input className="field" value={f.q} onChange={e => setF({ ...f, q: e.target.value })} /></Field>
        <Field label="Options (comma separated, first is chosen)"><input className="field" value={f.opts} onChange={e => setF({ ...f, opts: e.target.value })} /></Field>
        <Field label="Reason"><textarea className="field" value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} /></Field>
      </Sheet>
    </Page>
  );
}
