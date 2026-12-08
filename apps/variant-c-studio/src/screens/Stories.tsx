import { Camera, Plus, Plane, Lock } from 'lucide-react';
import { onThisDay, trip, inr, fmtDate } from '@mock';
import { useStore } from '../store';
import { Bar, Check_, PageHeader, Pill } from '../components/ui';

export function Journey() {
  const memories = useStore(s => s.memories); const setUI = useStore(s => s.setUI);
  return (
    <div className="page" style={{ maxWidth: 820 }}>
      <PageHeader title="Our Journey" sub="Every chapter before forever." actions={<button className="btn primary" onClick={() => setUI({ quick: 'memory' })}><Plus size={14} />Add memory <span className="kbd">n m</span></button>} />
      <div className="card mb24" style={{ background: 'var(--gold-t)', border: 0 }} data-testid="on-this-day"><div className="eyebrow">On this day · {onThisDay.year}</div><div className="disp mt4" style={{ fontSize: 24 }}>{onThisDay.text}</div></div>
      <div style={{ position: 'relative', paddingLeft: 28 }}><div style={{ position: 'absolute', left: 7, top: 6, bottom: 6, width: 2, background: 'var(--line2)' }} />
        {memories.map(m => <div key={m.id} style={{ position: 'relative', marginBottom: 20 }} data-testid="memory"><span style={{ position: 'absolute', left: -27, top: 6, width: 14, height: 14, borderRadius: '50%', background: 'var(--rose)', border: '3px solid var(--canvas)' }} />
          <div className="card flat flex" style={{ flexWrap: 'wrap' }}>{m.hasPhoto && <div style={{ width: 150, minHeight: 120, background: `linear-gradient(135deg, ${m.tint}, color-mix(in srgb, ${m.tint} 55%, #fff))`, display: 'grid', placeItems: 'center' }}><Camera size={20} color="var(--ink3)" /></div>}<div style={{ padding: 18, flex: 1, minWidth: 220 }}><div className="eyebrow">{m.date} · {m.place}</div><div className="h2 mt4">{m.title}</div><p className="small ink2 mt8">{m.story}</p></div></div></div>)}</div>
    </div>
  );
}

export function Honeymoon() {
  const { packing, togglePack, tripDocs, toggleTripDoc } = useStore();
  const groups: ['mine' | 'partner' | 'shared', string][] = [['mine', 'Mine'], ['partner', "Meera's"], ['shared', 'Shared']];
  return (
    <div className="page">
      <PageHeader title="Honeymoon" sub="After the Reception, the long exhale." />
      <div className="card mb16" style={{ background: 'linear-gradient(135deg, var(--sage-t), var(--gold-t))', border: 0 }}><div className="flex ai-c g12 wrap"><Plane size={28} color="var(--sage)" /><div className="grow"><div className="disp" style={{ fontSize: 34 }}>{trip.destination}</div><div className="small ink2">{fmtDate(trip.from)} to {fmtDate(trip.to)} · 8 nights</div></div><div style={{ minWidth: 220 }}><div className="flex jc-b small"><span>Booked {inr(trip.booked)}</span><span className="muted">of {inr(trip.budget)}</span></div><Bar pct={(trip.booked / trip.budget) * 100} color="var(--sage)" /></div></div></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(300px,1fr))', alignItems: 'start' }}>
        <div className="card"><div className="card-h"><span className="h3">Itinerary</span></div>{trip.days.map(d => <div key={d.day} className="row-line small" style={{ alignItems: 'flex-start' }}><div style={{ width: 70 }} className="muted">{d.day}</div><div className="grow"><div className="med">{d.title}</div>{d.items.map(i => <div key={i} className="muted">{i}</div>)}</div></div>)}</div>
        <div className="flex col g16">
          <div className="card"><div className="card-h"><span className="h3">Packing</span></div>{groups.map(([k, l]) => <div key={k} className="mb12"><div className="eyebrow mb8">{l}</div>{packing[k].map((p, i) => <div key={p.item} className="row-line small"><Check_ on={p.packed} onChange={() => togglePack(k, i)} label={p.item} /><span style={{ textDecoration: p.packed ? 'line-through' : undefined }}>{p.item}</span></div>)}</div>)}</div>
          <div className="card"><div className="card-h"><span className="h3">Travel documents</span></div>{trip.documents.map((d, i) => <div key={d.name} className="row-line small"><Check_ on={tripDocs[i]} onChange={() => toggleTripDoc(i)} label={d.name} /><span>{d.name}</span></div>)}</div>
        </div>
      </div>
    </div>
  );
}
void Pill; void Lock;
