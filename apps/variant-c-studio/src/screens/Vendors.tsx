import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Star, ChevronLeft, Phone, FileText, Camera, Landmark, Utensils, Music, Flower2, Cake, Church, Plus, Pencil, Trash2 } from 'lucide-react';
import { inr, fmtDate, type Vendor } from '@mock';
import { functions } from '../data/live';
import { EntityModal } from '../components/Forms';
import { vendorSchedule } from '../data/extra';
import { useStore } from '../store';
import { Empty, PageHeader, Pill } from '../components/ui';
import { Kanban } from '../components/Kanban';
import { done } from '../hooks';
import { sum } from '../lib';

const cols = [{ id: 'researching', title: 'Researching' }, { id: 'contacted', title: 'Contacted' }, { id: 'quote', title: 'Quote received' }, { id: 'booked', title: 'Booked' }, { id: 'rejected', title: 'Rejected' }];
const catIcon: Record<string, typeof Camera> = { Venue: Landmark, Catering: Utensils, 'Church decor': Flower2, Church, Photography: Camera, Music, Cake };
const Stars = ({ n }: { n: number }) => <span className="flex" aria-label={n + ' stars'}>{Array.from({ length: 5 }, (_, i) => <Star key={i} size={11} fill={i < n ? 'var(--gold)' : 'none'} color={i < n ? 'var(--gold)' : 'var(--line2)'} />)}</span>;

export function Vendors() {
  const nav = useNavigate(); const { vendors: vs, patch, remove } = useStore();
  const [edit, setEdit] = useState<{ v?: Vendor } | null>(null);
  const cats = [...new Set(vs.map(v => v.category))];
  return (
    <div className="page">
      <PageHeader title="Vendors" sub="Drag a card between columns (or focus it, press Space, then ← →). Click a card for contract and payment schedule." actions={<button className="btn primary" onClick={() => setEdit({})}><Plus size={14} />New vendor <span className="kbd">n v</span></button>} />
      <Kanban columns={cols} items={vs} colOf={v => v.status} onMove={(v, c) => { const prev = v.status; patch('vendors', v.id, { status: c as Vendor['status'] }); done(`${v.name} → ${cols.find(x => x.id === c)?.title}`, () => patch('vendors', v.id, { status: prev })); }}
        render={v => { const I = catIcon[v.category] ?? Landmark; return <div onClick={() => nav('/vendors/' + v.id)}><div className="flex ai-c g6 tiny muted"><I size={12} />{v.category}<span className="grow" /><button className="btn ghost icon sm" style={{ width: 22, height: 22 }} aria-label={'Edit ' + v.name} onClick={e => { e.stopPropagation(); setEdit({ v }); }}><Pencil size={11} /></button><button className="btn ghost icon sm" style={{ width: 22, height: 22 }} aria-label={'Delete ' + v.name} onClick={e => { e.stopPropagation(); remove('vendors', v.id, v.name); }}><Trash2 size={11} /></button></div><div className="med small mt4">{v.name}</div><div className="flex jc-b ai-c mt8"><span className="small num">{v.quote ? inr(v.quote) : 'No quote'}</span><Stars n={v.rating} /></div></div>; }} />
      <div className="h2 mt24 mb12">Summary by category</div>
      <div className="card flat" style={{ overflowX: 'auto' }}><table className="tbl"><thead><tr><th>Category</th><th>Vendor</th><th>Status</th><th className="tr">Quote</th><th className="tr">Paid</th><th className="tr">Balance</th><th>Next step</th></tr></thead>
        <tbody>{cats.map(c => vs.filter(v => v.category === c).map((v, i) => <tr key={v.id}><td className="med">{i === 0 ? c : ''}</td><td><Link to={'/vendors/' + v.id}>{v.name}</Link></td><td><Pill kind={v.status === 'booked' ? 'sage' : v.status === 'rejected' ? 'rose' : 'gold'}>{v.status}</Pill></td><td className="tr num">{v.quote ? inr(v.quote) : '–'}</td><td className="tr num">{v.paid ? inr(v.paid) : '–'}</td><td className="tr num">{v.quote && v.status === 'booked' ? inr(v.quote - (v.paid ?? 0)) : '–'}</td><td className="small muted">{v.nextStep}</td></tr>))}</tbody></table></div>
      {edit && <EntityModal kind="vendor" item={edit.v} onClose={() => setEdit(null)} />}
    </div>
  );
}

export function VendorDetail() {
  const { id } = useParams(); const nav = useNavigate(); const vs = useStore(s => s.vendors); const patch = useStore(s => s.patch); const remove = useStore(s => s.remove); const docs = useStore(s => s.docs);
  const [edit, setEdit] = useState(false);
  const v = vs.find(x => x.id === id);
  if (!v) return <div className="page"><Empty title="Vendor not found" action={<Link className="btn" to="/vendors">Back</Link>} /></div>;
  const sched = vendorSchedule(v.quote ?? 0, v.paid ?? 0);
  const contract = docs.find(d => d.folder === 'Contracts' && d.name.toLowerCase().includes(v.name.split(' ')[0].toLowerCase()));
  const rivals = vs.filter(x => x.category === v.category && x.id !== v.id && x.status !== 'rejected');
  return (
    <div className="page">
      <Link to="/vendors" className="small muted flex ai-c g4 mb8"><ChevronLeft size={14} />All vendors</Link>
      <PageHeader title={v.name} sub={<span className="flex ai-c g8">{v.category} <Stars n={v.rating} /></span>} actions={<><button className="btn" onClick={() => setEdit(true)}><Pencil size={13} />Edit</button><button className="btn danger" onClick={() => { remove('vendors', v.id, v.name); nav('/vendors'); }}><Trash2 size={13} />Delete</button><select className="select" style={{ width: 170 }} aria-label="Status" value={v.status} onChange={e => { patch('vendors', v.id, { status: e.target.value as Vendor['status'] }); done('Status updated · ' + e.target.value); }}>{cols.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select></>} />
      <div className="grid g3">
        <div className="card"><div className="h3 mb8">Contacts</div><div className="small flex col g8"><span>{v.contact ?? 'No contact yet'}</span>{v.phone && <span className="flex ai-c g6"><Phone size={13} />{v.phone}</span>}{v.instagram && <span className="flex ai-c g6"><Camera size={13} />{v.instagram}</span>}</div><div className="h3 mb8 mt16">Linked events</div><div className="flex g6 wrap">{v.functions.length ? v.functions.map(f => <Pill key={f} kind="outline">{functions.find(x => x.id === f)?.name}</Pill>) : <span className="small muted">None yet</span>}</div></div>
        <div className="card"><div className="h3 mb8">Quote</div><div className="disp num" style={{ fontSize: 34 }}>{v.quote ? inr(v.quote) : '–'}</div>{v.inclusions && <div className="small mt8"><b>Includes:</b> {v.inclusions}</div>}{v.deliverables && <div className="small mt4"><b>Deliverables:</b> {v.deliverables}</div>}{v.note && <div className="small muted mt8">{v.note}</div>}<div className="small mt12"><b>Next step:</b> {v.nextStep}</div></div>
        <div className="card"><div className="h3 mb8">Contract</div>{contract ? <div className="flex ai-c g8 small"><FileText size={16} />{contract.name}<span className="muted">{contract.size}</span></div> : <div className="small muted">No contract uploaded yet.</div>}{rivals.length > 0 && <><div className="h3 mb8 mt16">Compare in {v.category}</div>{rivals.map(r => <div key={r.id} className="row-line small"><Link to={'/vendors/' + r.id} className="grow">{r.name}</Link><span className="num">{r.quote ? inr(r.quote) : '–'}</span></div>)}</>}</div>
      </div>
      {edit && <EntityModal kind="vendor" item={v} onClose={() => setEdit(false)} />}
      {v.quote ? <div className="card mt16"><div className="card-h"><span className="h3">Payment schedule</span><span className="tiny muted">Linked to Budget · {inr(sum(sched.filter(s => s.paid).map(s => s.amount)))} of {inr(v.quote)} paid</span></div>{sched.map(s => <div key={s.name} className="row-line small"><span className="grow">{s.name}</span><span className="muted">{fmtDate(s.due)}</span><b className="num" style={{ width: 100, textAlign: 'right' }}>{inr(s.amount)}</b><Pill kind={s.paid ? 'sage' : 'gold'}>{s.paid ? 'Paid' : 'Due'}</Pill></div>)}</div> : null}
    </div>
  );
}
