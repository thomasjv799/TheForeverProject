import { Link, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Star, Phone, AtSign, FileText } from 'lucide-react';
import { functions, documents, inr, fmtShort } from '@mock';
import type { Vendor } from '@mock';
import { vendorSchedule } from '../data/extra';
import { useStore } from '../store';
import { Page, PageHead, Chip, ScrollHeading, Empty, Field } from '../components/ui';

const cols: { id: Vendor['status']; label: string }[] = [{ id: 'researching', label: 'Researching' }, { id: 'contacted', label: 'Contacted' }, { id: 'quote', label: 'Quote received' }, { id: 'booked', label: 'Booked' }, { id: 'rejected', label: 'Rejected' }];
const Stars = ({ n }: { n: number }) => <span className="gold" aria-label={`${n} of 5`}>{Array.from({ length: 5 }, (_, i) => <Star key={i} size={11} fill={i < n ? 'currentColor' : 'none'} style={{ verticalAlign: -1 }} />)}</span>;

export default function VendorsPage() {
  const vendors = useStore(s => s.vendors); const nav = useNavigate();
  const cats = Array.from(new Set(vendors.map(v => v.category)));
  return (
    <Page>
      <PageHead title="Vendors" sub="Who we are talking to, what they quoted, and what is left to pay." />
      <div className="kanban" data-testid="vendor-kanban">
        {cols.map(c => (
          <div key={c.id} className="kcol"><div className="hstack" style={{ justifyContent: 'space-between' }}><b>{c.label}</b><span className="tiny mute">{vendors.filter(v => v.status === c.id).length}</span></div>
            {vendors.filter(v => v.status === c.id).map(v => (
              <div key={v.id} className="kcard" role="link" tabIndex={0} onClick={() => nav(`/vendors/${v.id}`)} onKeyDown={e => e.key === 'Enter' && nav(`/vendors/${v.id}`)}>
                <div className="tiny mute">{v.category}</div><div className="kt" style={{ fontWeight: 600 }}>{v.name}</div>
                <div className="hstack" style={{ justifyContent: 'space-between', marginTop: 4 }}><Stars n={v.rating} /><span className="small num">{v.quote ? inr(v.quote) : 'No quote'}</span></div>
                <div className="tiny mute" style={{ marginTop: 4 }}>{v.nextStep}</div>
              </div>
            ))}
          </div>
        ))}
      </div>
      <section>
        <ScrollHeading title="Summary by category" />
        <div className="scroll-x hide-m"><table className="table"><thead><tr><th>Category</th><th>Vendor</th><th>Status</th><th style={{ textAlign: 'right' }}>Quote</th><th style={{ textAlign: 'right' }}>Paid</th><th style={{ textAlign: 'right' }}>Balance</th><th>Next step</th></tr></thead><tbody>
          {cats.flatMap(cat => vendors.filter(v => v.category === cat).map((v, i) => (
            <tr key={v.id} className="click" onClick={() => nav(`/vendors/${v.id}`)}><td className="mute">{i === 0 ? cat : ''}</td><td><b>{v.name}</b></td><td><Chip tone={v.status === 'booked' ? 'sage' : v.status === 'rejected' ? 'rose' : v.status === 'quote' ? 'gold' : ''}>{v.status}</Chip></td><td className="num" style={{ textAlign: 'right' }}>{v.quote ? inr(v.quote) : '·'}</td><td className="num" style={{ textAlign: 'right' }}>{v.paid ? inr(v.paid) : '·'}</td><td className="num" style={{ textAlign: 'right' }}>{v.quote && v.status === 'booked' ? inr(v.quote - (v.paid ?? 0)) : '·'}</td><td className="mute">{v.nextStep}</td></tr>
          )))}
        </tbody></table></div>
        <div className="show-m stack" style={{ flexDirection: 'column' }}>{vendors.map(v => <Link key={v.id} to={`/vendors/${v.id}`} className="row click"><div className="grow"><b>{v.name}</b><div className="tiny mute">{v.category} · {v.nextStep}</div></div><span className="small num">{v.quote ? inr(v.quote) : '·'}</span></Link>)}</div>
      </section>
    </Page>
  );
}

export function VendorDetail() {
  const { id } = useParams(); const vendors = useStore(s => s.vendors); const say = useStore(s => s.say);
  const v = vendors.find(x => x.id === id);
  if (!v) return <Page><Empty title="Vendor not found" text="That vendor is not in your list." action={<Link className="btn" to="/vendors">Back to vendors</Link>} /></Page>;
  const sched = v.quote ? vendorSchedule(v.quote, v.paid ?? 0) : [];
  const contract = documents.find(d => d.folder === 'Contracts' && d.name.toLowerCase().includes(v.name.split(' ')[0].toLowerCase()));
  return (
    <Page>
      <div className="stack"><Link to="/vendors" className="small mute"><ArrowLeft size={13} style={{ verticalAlign: -2 }} /> All vendors</Link>
        <PageHead eyebrow={v.category} title={v.name} sub={v.note ?? v.nextStep}><Stars n={v.rating} /></PageHead></div>
      <div className="split">
        <div className="stack l">
          <section><ScrollHeading title="Quote and inclusions" />
            <div className="grid2"><div className="stat"><b>{v.quote ? inr(v.quote) : '·'}</b><span>quote</span></div><div className="stat"><b>{inr(v.paid ?? 0)}</b><span>paid</span></div></div>
            <div className="rows" style={{ marginTop: 12 }}><div className="row"><span className="mute" style={{ width: 120 }}>Inclusions</span><span>{v.inclusions ?? 'Not recorded'}</span></div><div className="row"><span className="mute" style={{ width: 120 }}>Deliverables</span><span>{v.deliverables ?? 'Not recorded'}</span></div><div className="row"><span className="mute" style={{ width: 120 }}>Next step</span><span>{v.nextStep}</span></div></div>
          </section>
          <section><ScrollHeading title="Payment schedule" />
            {sched.length ? <div className="rows">{sched.map(s => <div key={s.label} className="row"><span className="grow">{s.label}</span><span className="num">{inr(s.amount)}</span><Chip tone={s.done ? 'sage' : ''}>{s.done ? 'Paid' : 'Due'}</Chip></div>)}<div className="small mute" style={{ paddingTop: 10 }}>Linked to the Budget sheet.</div></div> : <Empty title="No quote yet" text="Add a quote to see a payment schedule." />}
          </section>
        </div>
        <div className="stack l">
          <section><ScrollHeading title="Contact" />
            <div className="rows"><div className="row"><span className="grow">{v.contact ?? 'No contact yet'}</span></div>{v.phone && <div className="row"><Phone size={14} /> {v.phone}</div>}{v.instagram && <div className="row"><AtSign size={14} /> {v.instagram}</div>}<div className="row"><FileText size={14} /> {contract ? contract.name : 'No contract uploaded'}</div></div></section>
          <section><ScrollHeading title="Linked events" />
            <div className="hstack">{v.functions.length ? v.functions.map(f => <Link key={f} to={`/events/${f}`} className="chip plum">{functions.find(x => x.id === f)?.name}</Link>) : <span className="small mute">Not linked yet</span>}</div></section>
          <Field label="Move to"><select className="select" aria-label="Vendor status" value={v.status} onChange={e => { useStore.setState(s => ({ vendors: s.vendors.map(x => x.id === v.id ? { ...x, status: e.target.value as Vendor['status'] } : x) })); say('Status updated'); }}>{cols.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>
        </div>
      </div>
    </Page>
  );
}
