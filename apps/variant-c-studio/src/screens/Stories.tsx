import { useState } from 'react';
import { Plus, Plane, Pencil, Trash2, ThumbsUp, ThumbsDown, ExternalLink, Camera, Check, CalendarPlus } from 'lucide-react';
import { onThisDay, inr, fmtDate, fmtShort, type ResearchItem, type Memory } from '@mock';
import { daysUntil, usesApi } from '../data/source';
import { tripMeta } from '../data/live';
import { showMemoryDate } from '@data/journeyApi';
import { useStore, uid, TODAY } from '../store';
import { Avatar, Bar, Check_, Cell, Empty, Modal, PageHeader, Pill } from '../components/ui';
import { EntityModal } from '../components/Forms';
import { done, useReducedMotion } from '../hooks';
import { motion } from 'motion/react';
import { bgImg } from '../lib';

export function Journey() {
  const { memories, remove } = useStore(); const [edit, setEdit] = useState<{ item?: Memory } | null>(null);
  const reduce = useReducedMotion();
  const days = Math.round((new Date(TODAY).getTime() - new Date(2022, 2, 12).getTime()) / 864e5);
  const rise = (d = 0) => reduce ? {} : { initial: { opacity: 0, y: 24 }, whileInView: { opacity: 1, y: 0 }, viewport: { once: true, margin: '-60px' }, transition: { duration: 0.6, delay: d, ease: [0.22, 1, 0.36, 1] as const } };
  return (
    <div className="page" style={{ maxWidth: 1080 }}>
      <div className="flex col ai-c" style={{ textAlign: 'center', padding: '28px 0 12px', gap: 10 }}>
        <div className="eyebrow">Our Journey</div>
        <h1 className="disp num" style={{ fontSize: 'clamp(44px, 7vw, 84px)', lineHeight: 1.02 }}>{days.toLocaleString('en-IN')} days <span style={{ color: 'var(--gold)' }}>together</span></h1>
        <p className="ink2" style={{ maxWidth: 540, fontSize: 16 }}>From a spilled coffee in Fort Kochi to a Wedding Mass in Poonthoppu.</p>
        <button className="btn primary mt8" onClick={() => setEdit({})}><Plus size={14} />Add memory <span className="kbd">n m</span></button>
      </div>
      <div className="journey" data-testid="journey">
        {memories.map((m, i) => (
          <div key={m.id} className={'j-item' + (i % 2 ? ' flip' : '')} data-testid="memory">
            <motion.div className="j-text" {...rise()} style={{ textAlign: i % 2 ? 'left' : 'right', alignItems: i % 2 ? 'flex-start' : 'flex-end' }}>
              <div className="eyebrow">{usesApi ? showMemoryDate(m.date) : m.date} · {m.place}</div>
              <h2 className="disp" style={{ fontSize: 36, lineHeight: 1.1 }}>{m.title}</h2>
              <p className="ink2" style={{ maxWidth: 400, lineHeight: 1.65, fontSize: 15 }}>{m.story}</p>
              <span className="flex g4"><button className="btn ghost icon sm" aria-label={'Edit memory ' + m.title} onClick={() => setEdit({ item: m })}><Pencil size={12} /></button><button className="btn ghost icon sm" aria-label={'Delete memory ' + m.title} onClick={() => remove('memories', m.id, m.title)}><Trash2 size={12} /></button></span>
            </motion.div>
            <motion.div className="j-photo" {...rise(0.08)}>
              {m.photo
                ? <div data-testid="memory-photo" role="img" aria-label={m.title + ' photo'} className="j-img" style={{ ...bgImg(m.photo), backgroundSize: 'cover', backgroundPosition: 'center' }} />
                : <button className="j-img j-empty" style={{ background: m.tint }} onClick={() => setEdit({ item: m })}><Camera size={16} />Add a photo</button>}
            </motion.div>
          </div>
        ))}
        {!memories.length && <Empty title="No memories yet" sub="Add the first chapter with n m." />}
      </div>
      <motion.div className="card mt24" {...rise()} style={{ maxWidth: 600, margin: '24px auto 0', textAlign: 'center', background: 'var(--accent-t)', border: 0 }} data-testid="on-this-day"><div className="eyebrow">On this day · {onThisDay.year}</div><div className="disp mt4" style={{ fontSize: 24 }}>{onThisDay.text}</div></motion.div>
      <motion.div className="flex col ai-c" {...rise()} style={{ textAlign: 'center', padding: '40px 0 16px', gap: 6 }}><div className="eyebrow">Next chapter</div><div className="disp" style={{ fontSize: 44 }}>30 January 2027</div><div className="ink2">Holy Matrimony · St. Francis Assisi Church, Poonthoppu</div></motion.div>
      {edit && <EntityModal kind="memory" item={edit.item} onClose={() => setEdit(null)} />}
    </div>
  );
}

const kinds: { id: ResearchItem['kind']; label: string }[] = [{ id: 'destination', label: 'Destinations' }, { id: 'stay', label: 'Stays' }, { id: 'activity', label: 'Activities' }, { id: 'flight', label: 'Flights' }, { id: 'other', label: 'Other' }];
const statusKind: Record<string, string> = { idea: '', shortlisted: 'gold', booked: 'sage', dropped: 'rose' };

function ResearchCard({ r, onEdit, onDecide }: { r: ResearchItem; onEdit: () => void; onDecide: () => void }) {
  const { patch, remove } = useStore();
  const ups = Object.values(r.votes).filter(v => v === 'up').length, downs = Object.values(r.votes).filter(v => v === 'down').length;
  const me = tripMeta.voters?.me ?? 'thomas'; const mine = r.votes[me];
  const vote = (v: 'up' | 'down') => patch('research', r.id, { votes: { ...r.votes, [me]: mine === v ? undefined : v } });
  return (
    <div className="card" data-testid="research-card" data-title={r.title} style={{ padding: 14, opacity: r.status === 'dropped' ? 0.6 : 1 }}>
      <div className="flex jc-b ai-s g8"><div className="grow"><div className="med">{r.title}</div>{r.price ? <div className="small num">{inr(r.price)}</div> : null}</div><Pill kind={statusKind[r.status]}>{r.status}</Pill></div>
      {r.notes && <div className="small ink2 mt8">{r.notes}</div>}
      {r.link && <a className="small flex ai-c g4 mt8" style={{ color: 'var(--accent)' }} href={r.link} target="_blank" rel="noreferrer"><ExternalLink size={12} />{r.link.replace(/^https?:\/\//, '')}</a>}
      <div className="flex ai-c g8 mt12 wrap">
        <button className={'btn sm' + (mine === 'up' ? ' rose' : '')} aria-label={'Vote up ' + r.title} aria-pressed={mine === 'up'} onClick={() => vote('up')}><ThumbsUp size={12} />{ups}</button>
        <button className={'btn sm' + (mine === 'down' ? ' rose' : '')} aria-label={'Vote down ' + r.title} aria-pressed={mine === 'down'} onClick={() => vote('down')}><ThumbsDown size={12} />{downs}</button>
        <span className="tiny muted" data-testid={'votes-' + r.id}>{ups} up · {downs} down</span>
        <span className="stack">{(Object.entries(r.votes) as [string, string][]).map(([m, v]) => <span key={m} title={`${m}: ${v}`} style={{ position: 'relative' }}><Avatar id={m} size={20} /></span>)}</span>
        <span className="grow" />
        <select className="cell-sel" aria-label={'Status of ' + r.title} value={r.status} onChange={e => patch('research', r.id, { status: e.target.value as ResearchItem['status'] })}>{['idea', 'shortlisted', 'booked', 'dropped'].map(s => <option key={s}>{s}</option>)}</select>
      </div>
      <div className="flex g4 mt8">{r.kind === 'destination' && <button className="btn sm" onClick={onDecide}><Check size={12} />Decide destination</button>}<span className="grow" /><button className="btn ghost icon sm" aria-label={'Edit ' + r.title} onClick={onEdit}><Pencil size={12} /></button><button className="btn ghost icon sm" aria-label={'Delete ' + r.title} onClick={() => remove('research', r.id, r.title)}><Trash2 size={12} /></button></div>
    </div>
  );
}

export function Honeymoon() {
  const { trip, setTrip, research, tripDays, upsert, remove, packing, setPacking, tripDocs, setTripDocs } = useStore();
  const [edit, setEdit] = useState<{ item?: ResearchItem } | null>(null); const [pick, setPick] = useState(false); const [np, setNp] = useState<Record<string, string>>({}); const [nd, setNd] = useState('');
  const dests = research.filter(r => r.kind === 'destination' && r.status !== 'dropped');
  const nights = Math.max(0, daysUntil(trip.to) - daysUntil(trip.from));
  const decide = (r: ResearchItem) => { const prev = { destination: trip.destination, decided: trip.decided }; setTrip({ destination: r.title, decided: true }); setPick(false); done(`Destination decided: ${r.title}`, () => setTrip(prev)); };
  const groups: ['mine' | 'partner' | 'shared', string][] = [['mine', 'Mine'], ['partner', "Helena's"], ['shared', 'Shared']];
  return (
    <div className="page">
      <PageHeader title="Honeymoon" sub="After the wedding Mass, the long exhale." actions={<><button className="btn" onClick={() => setPick(true)}><Check size={14} />Decide destination</button><button className="btn primary" onClick={() => setEdit({})}><Plus size={14} />Add research item <span className="kbd">n r</span></button></>} />
      <div className="card mb16" style={{ background: 'linear-gradient(135deg, var(--sage-t), var(--accent-t))', border: 0 }} data-testid="trip-header"><div className="flex ai-c g12 wrap"><Plane size={28} color="var(--sage)" /><div className="grow"><div className="disp" style={{ fontSize: 34 }} data-testid="trip-destination">{trip.destination}</div><div className="small ink2">{trip.decided ? 'Destination decided' : 'Not decided yet · vote on the research board below'} · {fmtDate(trip.from)} to {fmtDate(trip.to)} · {nights} nights</div></div><div style={{ minWidth: 220 }}><div className="flex jc-b small"><span>Booked {inr(trip.booked)}</span><span className="muted">of {inr(trip.budget)}</span></div><Bar pct={(trip.booked / trip.budget) * 100} color="var(--sage)" /></div>{trip.decided && <button className="btn sm" onClick={() => { setTrip({ destination: 'Not decided yet', decided: false }); done('Destination cleared'); }}>Change</button>}</div></div>

      <div className="h2 mb12">Research board</div>
      {kinds.map(k => { const items = research.filter(r => r.kind === k.id); if (!items.length && k.id !== 'destination') return null; return (
        <div key={k.id} className="mb24"><div className="flex ai-c g8 mb8"><span className="h3">{k.label}</span><span className="tiny muted">{items.length}</span></div>
          <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 12 }}>{items.map(r => <ResearchCard key={r.id} r={r} onEdit={() => setEdit({ item: r })} onDecide={() => decide(r)} />)}</div>
          {!items.length && <div className="small muted">No destinations yet. Add one to start voting.</div>}</div>); })}

      <div className="flex jc-b ai-c mb12 mt24"><div className="h2">Day by day</div><button className="btn sm" onClick={() => { const last = tripDays.at(-1); const id = uid('td'); upsert('tripDays', { id, date: last ? new Date(new Date(last.date + 'T00:00:00').getTime() + 864e5).toISOString().slice(0, 10) : trip.from, title: 'New day', items: [] }); done('Day added', () => remove('tripDays', id, undefined, true)); }}><CalendarPlus size={13} />Add day</button></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', alignItems: 'start' }}>
        <div className="card">{tripDays.map(d => (
          <div key={d.id} className="mb16" data-testid="trip-day">
            <div className="flex ai-c g8"><input className="input" type="date" style={{ width: 150, height: 30 }} aria-label="Day date" value={d.date} onChange={e => upsert('tripDays', { ...d, date: e.target.value })} /><div className="grow"><Cell value={d.title} bold ariaLabel={'Day title ' + d.title} onCommit={v => upsert('tripDays', { ...d, title: v })} /></div><button className="btn ghost icon sm" aria-label={'Delete day ' + d.title} onClick={() => remove('tripDays', d.id, d.title)}><Trash2 size={12} /></button></div>
            {d.items.map((it, i) => <div key={i} className="flex ai-c g6 small" style={{ paddingLeft: 8 }}><span className="grow"><Cell value={it} ariaLabel={'Plan item ' + it} onCommit={v => upsert('tripDays', { ...d, items: v.trim() ? d.items.map((x, j) => (j === i ? v : x)) : d.items.filter((_, j) => j !== i) })} /></span><button className="btn ghost icon sm" aria-label={'Remove ' + it} onClick={() => upsert('tripDays', { ...d, items: d.items.filter((_, j) => j !== i) })}><Trash2 size={11} /></button></div>)}
            <form className="flex g6 mt4" style={{ paddingLeft: 8 }} onSubmit={e => { e.preventDefault(); const v = (np[d.id] ?? '').trim(); if (!v) return; upsert('tripDays', { ...d, items: [...d.items, v] }); setNp(s => ({ ...s, [d.id]: '' })); }}><input className="input" style={{ height: 28, fontSize: 12 }} aria-label={'Add plan to ' + d.title} placeholder="Add a plan" value={np[d.id] ?? ''} onChange={e => setNp(s => ({ ...s, [d.id]: e.target.value }))} /><button className="btn sm">Add</button></form>
          </div>))}{!tripDays.length && <Empty sub="No days planned yet." />}</div>
        <div className="flex col g16">
          <div className="card"><div className="card-h"><span className="h3">Packing</span></div>{groups.map(([k, l]) => <div key={k} className="mb12"><div className="eyebrow mb8">{l}</div>{usesApi && k === 'partner' ? <div className="small muted" data-testid="partner-packing">{tripMeta.partnerPacked ? `${tripMeta.partnerPacked.packed} of ${tripMeta.partnerPacked.total} packed` : 'Nothing packed yet'}</div> : packing[k].map((p, i) => <div key={p.item + i} className="row-line small"><Check_ on={p.packed} onChange={() => setPacking(x => ({ ...x, [k]: x[k].map((y, j) => (j === i ? { ...y, packed: !y.packed } : y)) }))} label={p.item} /><span className="grow" style={{ textDecoration: p.packed ? 'line-through' : undefined }}>{p.item}</span><button className="btn ghost icon sm" aria-label={'Remove ' + p.item} onClick={() => setPacking(x => ({ ...x, [k]: x[k].filter((_, j) => j !== i) }))}><Trash2 size={11} /></button></div>)}
            {!(usesApi && k === 'partner') && <form className="flex g6 mt4" onSubmit={e => { e.preventDefault(); const v = (np['pk' + k] ?? '').trim(); if (!v) return; setPacking(x => ({ ...x, [k]: [...x[k], { id: uid('pk'), item: v, packed: false }] })); setNp(s => ({ ...s, ['pk' + k]: '' })); }}><input className="input" style={{ height: 28, fontSize: 12 }} aria-label={'Add packing item for ' + l} placeholder="Add item" value={np['pk' + k] ?? ''} onChange={e => setNp(s => ({ ...s, ['pk' + k]: e.target.value }))} /><button className="btn sm">Add</button></form>}</div>)}</div>
          <div className="card"><div className="card-h"><span className="h3">Travel documents</span></div>{tripDocs.map((d, i) => <div key={d.name + i} className="row-line small"><Check_ on={d.done} onChange={() => setTripDocs(x => x.map((y, j) => (j === i ? { ...y, done: !y.done } : y)))} label={d.name} /><span className="grow">{d.name}</span><button className="btn ghost icon sm" aria-label={'Remove ' + d.name} onClick={() => setTripDocs(x => x.filter((_, j) => j !== i))}><Trash2 size={11} /></button></div>)}
            <form className="flex g6 mt8" onSubmit={e => { e.preventDefault(); if (!nd.trim()) return; setTripDocs(x => [...x, { id: uid('tdoc'), name: nd.trim(), done: false }]); setNd(''); }}><input className="input" style={{ height: 28, fontSize: 12 }} aria-label="Add travel document" placeholder="Add a document" value={nd} onChange={e => setNd(e.target.value)} /><button className="btn sm">Add</button></form></div>
        </div>
      </div>
      <Modal open={pick} onClose={() => setPick(false)} title="Decide destination">
        <div className="small muted mb12">Pick from your shortlisted destinations. You can change it later.</div>
        {dests.map(r => <div key={r.id} className="row-line small"><div className="grow"><div className="med">{r.title}</div><div className="tiny muted">{r.price ? inr(r.price) : 'No price yet'} · {Object.values(r.votes).filter(v => v === 'up').length} up</div></div><button className="btn sm" onClick={() => decide(r)}>Choose</button></div>)}
        {!dests.length && <Empty sub="Add a destination to the research board first." />}
      </Modal>
      {edit && <EntityModal kind="research" item={edit.item} onClose={() => setEdit(null)} />}
    </div>
  );
}
void fmtShort; void TODAY;
