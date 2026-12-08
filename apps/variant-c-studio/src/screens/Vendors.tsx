import { Link, useNavigate, useParams } from 'react-router-dom';
import { Star, ChevronLeft, Phone, FileText, Camera, Landmark, Utensils, Music, Flower2, Hand } from 'lucide-react';
import { vendors, functions, documents, inr, fmtDate, type Vendor } from '@mock';
import { vendorSchedule } from '../data/extra';
import { useStore } from '../store';
import { Empty, PageHeader, Pill } from '../components/ui';
import { Kanban } from '../components/Kanban';
import { done } from '../hooks';
import { sum } from '../lib';

const cols = [{ id: 'researching', title: 'Researching' }, { id: 'contacted', title: 'Contacted' }, { id: 'quote', title: 'Quote received' }, { id: 'booked', title: 'Booked' }, { id: 'rejected', title: 'Rejected' }];
const catIcon: Record<string, typeof Camera> = { Venue: Landmark, Catering: Utensils, Decor: Flower2, Photography: Camera, Music, Mehendi: Hand };
const Stars = ({ n }: { n: number }) => <span className="flex" aria-label={n + ' stars'}>{Array.from({ length: 5 }, (_, i) => <Star key={i} size={11} fill={i < n ? 'var(--gold)' : 'none'} color={i < n ? 'var(--gold)' : 'var(--line2)'} />)}</span>;

export function Vendors() {
  const nav = useNavigate(); const { vendors: vs, setVendorStatus } = useStore();
  const cats = [...new Set(vs.map(v => v.category))];
  return (
    <div className="page">
      <PageHeader title="Vendors" sub="Drag a card to change its status. Click a card for contract and payment schedule." />
      <Kanban columns={cols} items={vs} colOf={v => v.status} onMove={(v, c) => { const prev = v.status; setVendorStatus(v.id, c as Vendor['status']); done(`${v.name} → ${cols.find(x => x.id === c)?.title}`, () => setVendorStatus(v.id, prev)); }}
        render={v => { const I = catIcon[v.category] ?? Landmark; return <div onClick={() => nav('/vendors/' + v.id)}><div className="flex ai-c g6 tiny muted"><I size={12} />{v.category}</div><div className="med small mt4">{v.name}</div><div className="flex jc-b ai-c mt8"><span className="small num">{v.quote ? inr(v.quote) : 'No quote'}</span><Stars n={v.rating} /></div></div>; }} />
      <div className="h2 mt24 mb12">Summary by category</div>
      <div className="card flat" style={{ overflowX: 'auto' }}><table className="tbl"><thead><tr><th>Category</th><th>Vendor</th><th>Status</th><th className="tr">Quote</th><th className="tr">Paid</th><th className="tr">Balance</th><th>Next step</th></tr></thead>
        <tbody>{cats.map(c => vs.filter(v => v.category === c).map((v, i) => <tr key={v.id}><td className="med">{i === 0 ? c : ''}</td><td><Link to={'/vendors/' + v.id}>{v.name}</Link></td><td><Pill kind={v.status === 'booked' ? 'sage' : v.status === 'rejected' ? 'rose' : 'gold'}>{v.status}</Pill></td><td className="tr num">{v.quote ? inr(v.quote) : '–'}</td><td className="tr num">{v.paid ? inr(v.paid) : '–'}</td><td className="tr num">{v.quote && v.status === 'booked' ? inr(v.quote - (v.paid ?? 0)) : '–'}</td><td className="small muted">{v.nextStep}</td></tr>))}</tbody></table></div>
    </div>
  );
}

export function VendorDetail() {
  const { id } = useParams(); const vs = useStore(s => s.vendors); const set = useStore(s => s.setVendorStatus);
  const v = vs.find(x => x.id === id);
  if (!v) return <div className="page"><Empty title="Vendor not found" action={<Link className="btn" to="/vendors">Back</Link>} /></div>;
  const sched = vendorSchedule(v.quote ?? 0, v.paid ?? 0);
  const contract = documents.find(d => d.folder === 'Contracts' && d.name.toLowerCase().includes(v.name.split(' ')[0].toLowerCase()));
  const rivals = vs.filter(x => x.category === v.category && x.id !== v.id && x.status !== 'rejected');
  return (
    <div className="page">
      <Link to="/vendors" className="small muted flex ai-c g4 mb8"><ChevronLeft size={14} />All vendors</Link>
      <PageHeader title={v.name} sub={<span className="flex ai-c g8">{v.category} <Stars n={v.rating} /></span>} actions={<select className="select" style={{ width: 170 }} aria-label="Status" value={v.status} onChange={e => { set(v.id, e.target.value as Vendor['status']); done('Status updated · ' + e.target.value); }}>{cols.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}</select>} />
      <div className="grid g3">
        <div className="card"><div className="h3 mb8">Contacts</div><div className="small flex col g8"><span>{v.contact ?? 'No contact yet'}</span>{v.phone && <span className="flex ai-c g6"><Phone size={13} />{v.phone}</span>}{v.instagram && <span className="flex ai-c g6"><Camera size={13} />{v.instagram}</span>}</div><div className="h3 mb8 mt16">Linked events</div><div className="flex g6 wrap">{v.functions.length ? v.functions.map(f => <Pill key={f} kind="outline">{functions.find(x => x.id === f)?.name}</Pill>) : <span className="small muted">None yet</span>}</div></div>
        <div className="card"><div className="h3 mb8">Quote</div><div className="disp num" style={{ fontSize: 34 }}>{v.quote ? inr(v.quote) : '–'}</div>{v.inclusions && <div className="small mt8"><b>Includes:</b> {v.inclusions}</div>}{v.deliverables && <div className="small mt4"><b>Deliverables:</b> {v.deliverables}</div>}{v.note && <div className="small muted mt8">{v.note}</div>}<div className="small mt12"><b>Next step:</b> {v.nextStep}</div></div>
        <div className="card"><div className="h3 mb8">Contract</div>{contract ? <div className="flex ai-c g8 small"><FileText size={16} />{contract.name}<span className="muted">{contract.size}</span></div> : <div className="small muted">No contract uploaded yet.</div>}{rivals.length > 0 && <><div className="h3 mb8 mt16">Compare in {v.category}</div>{rivals.map(r => <div key={r.id} className="row-line small"><Link to={'/vendors/' + r.id} className="grow">{r.name}</Link><span className="num">{r.quote ? inr(r.quote) : '–'}</span></div>)}</>}</div>
      </div>
      {v.quote ? <div className="card mt16"><div className="card-h"><span className="h3">Payment schedule</span><span className="tiny muted">Linked to Budget · {inr(sum(sched.filter(s => s.paid).map(s => s.amount)))} of {inr(v.quote)} paid</span></div>{sched.map(s => <div key={s.name} className="row-line small"><span className="grow">{s.name}</span><span className="muted">{fmtDate(s.due)}</span><b className="num" style={{ width: 100, textAlign: 'right' }}>{inr(s.amount)}</b><Pill kind={s.paid ? 'sage' : 'gold'}>{s.paid ? 'Paid' : 'Due'}</Pill></div>)}</div> : null}
    </div>
  );
}
