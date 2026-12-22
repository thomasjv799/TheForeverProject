import { useRef, useState } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Star, Phone, AtSign, FileText, Plus, GripVertical, MoreHorizontal, Pencil, Trash2 } from 'lucide-react';
import { DndContext, DragOverlay, PointerSensor, KeyboardSensor, useSensor, useSensors, pointerWithin, rectIntersection, useDroppable } from '@dnd-kit/core';
import type { CollisionDetection, DragEndEvent, DragOverEvent, DragStartEvent } from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy, sortableKeyboardCoordinates, arrayMove } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { documents, inr, todayISO } from '@mock';
import type { Vendor } from '@mock';
import { usesApi } from '../data/source';
import { vendorSchedule } from '../data/extra';
import { useStore, uid } from '../store';
import { Page, PageHead, Chip, ScrollHeading, Empty, Field, RupeesField, Drawer, Popover, useSaving } from '../components/ui';
import { rupees, NOT_RUPEES } from '../lib';
import { Confirm } from '../components/forms';
import { AlertBell } from '../components/AlertMe';

const cols: { id: Vendor['status']; label: string }[] = [{ id: 'researching', label: 'Researching' }, { id: 'contacted', label: 'Contacted' }, { id: 'quote', label: 'Quote received' }, { id: 'booked', label: 'Booked' }, { id: 'rejected', label: 'Rejected' }];
const CATS = ['Church', 'Venue', 'Catering', 'Church decor', 'Photography', 'Music', 'Cake', 'Transport', 'Stationery', 'Other'];
const Stars = ({ n }: { n: number }) => <span className="gold" aria-label={`${n} of 5`}>{Array.from({ length: 5 }, (_, i) => <Star key={i} size={13} fill={i < n ? 'currentColor' : 'none'} style={{ verticalAlign: -1 }} />)}</span>;
const blankVendor = (): Vendor => ({ id: uid('v'), category: 'Catering', name: '', status: 'researching', rating: 3, functions: [], nextStep: '' });

/** Add / edit form in a drawer. Used by the board and the vendor detail page. */
export function VendorDrawer({ vendor, isNew, onClose }: { vendor: Vendor | null; isNew: boolean; onClose: () => void }) {
  const { saveVendor, say } = useStore(); const functions = useStore(s => s.functions);
  const [d, setD] = useState<Vendor | null>(vendor);
  if (vendor && (!d || d.id !== vendor.id)) setD(vendor);
  else if (!vendor && d) setD(null);
  const [tried, setTried] = useState(false);
  const [busy, run] = useSaving();
  const p = <K extends keyof Vendor>(k: K, v: Vendor[K]) => d && setD({ ...d, [k]: v });
  const save = () => run(async () => {
    if (!d) return;
    setTried(true);
    if (!d.category.trim() || Number.isNaN(d.quote) || Number.isNaN(d.paid)) return;
    await saveVendor({ ...d, name: d.name.trim() || 'Unnamed vendor', category: d.category.trim(), quote: d.quote || undefined }, isNew)
      .then(() => { say(isNew ? 'Vendor added' : 'Vendor saved'); onClose(); }, e => say((e as Error).message));
  });
  return (
    <Drawer open={!!vendor} onClose={onClose} wide title={isNew ? 'Add a vendor' : `Edit ${vendor?.name ?? ''}`} label="Vendor form"
      foot={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn primary" data-testid="save-vendor" disabled={busy} onClick={() => void save()}>{isNew ? 'Add vendor' : 'Save changes'}</button></>}>
      {d && (
        <form className="stack l" onSubmit={e => { e.preventDefault(); void save(); }}>
          <div className="grid2" style={{ gap: 16 }}>
            <Field label="Name"><input className="input" aria-label="Vendor name" value={d.name} onChange={e => p('name', e.target.value)} /></Field>
            <Field label="Category" error={tried && !d.category.trim() && 'Give the vendor a category.'}><input className="input" list="vendor-cats" aria-label="Category" value={d.category} onChange={e => p('category', e.target.value)} /></Field>
            <Field label="Status"><select className="select" style={{ width: '100%' }} aria-label="Status" value={d.status} onChange={e => p('status', e.target.value as Vendor['status'])}>{cols.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>
            <RupeesField key={`q${d.id}`} label="Quote (₹)" name="Quote" value={d.quote} onValue={n => p('quote', n)} />
            {!usesApi && <RupeesField key={`p${d.id}`} label="Paid so far (₹)" name="Paid so far" value={d.paid} onValue={n => p('paid', n)} />}
            <Field label="Rating"><select className="select" style={{ width: '100%' }} aria-label="Rating" value={d.rating} onChange={e => p('rating', Number(e.target.value))}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n} of 5</option>)}</select></Field>
            <Field label="Contact person"><input className="input" aria-label="Contact" value={d.contact ?? ''} onChange={e => p('contact', e.target.value)} /></Field>
            <Field label="Phone"><input className="input" inputMode="tel" aria-label="Phone" value={d.phone ?? ''} onChange={e => p('phone', e.target.value)} /></Field>
            <Field label="Instagram"><input className="input" aria-label="Instagram" placeholder="@handle" value={d.instagram ?? ''} onChange={e => p('instagram', e.target.value)} /></Field>
            <Field label="Next step"><input className="input" aria-label="Next step" value={d.nextStep} onChange={e => p('nextStep', e.target.value)} /></Field>
          </div>
          <datalist id="vendor-cats">{CATS.map(c => <option key={c} value={c} />)}</datalist>
          <div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Linked events</span><div className="hstack">{functions.map(f => <Chip key={f.id} on={d.functions.includes(f.id)} onClick={() => p('functions', d.functions.includes(f.id) ? d.functions.filter(x => x !== f.id) : [...d.functions, f.id])}>{f.name}</Chip>)}</div></div>
          <Field label="Notes"><textarea className="textarea" aria-label="Notes" value={d.note ?? ''} onChange={e => p('note', e.target.value)} /></Field>
        </form>
      )}
    </Drawer>
  );
}

function CardBody({ v, onEdit, onDelete, handle }: { v: Vendor; onEdit: () => void; onDelete: () => void; handle: React.ReactNode }) {
  const nav = useNavigate(); const say = useStore(s => s.say);
  const [menu, setMenu] = useState(false);
  return (
    <div className="hstack" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', gap: 4 }}>
      {handle}
      <div className="grow" style={{ cursor: 'pointer' }} role="link" tabIndex={0} onClick={() => nav(`/vendors/${v.id}`)} onKeyDown={e => e.key === 'Enter' && nav(`/vendors/${v.id}`)}>
        <div className="tiny mute">{v.category}</div><div className="kt">{v.name}</div>
        <div className="hstack" style={{ justifyContent: 'space-between', marginTop: 4 }}><Stars n={v.rating} /><span className="small num">{v.quote ? inr(v.quote) : 'No quote'}</span></div>
        <div className="tiny mute" style={{ marginTop: 4 }}>{v.nextStep}</div>
      </div>
      <div style={{ position: 'relative' }}>
        <button type="button" className="icon-btn sm bare" data-pop-trigger aria-label={`Actions for ${v.name}`} aria-haspopup="menu" onClick={() => setMenu(m => !m)}><MoreHorizontal size={18} /></button>
        <Popover open={menu} onClose={() => setMenu(false)} style={{ width: 240 }}>
          <button className="menu-item" onClick={() => { setMenu(false); onEdit(); }}><Pencil size={16} /> Edit vendor</button>
          <div style={{ padding: '6px 12px' }}><label className="f">Move to<select className="select" style={{ width: '100%' }} aria-label={`Status of ${v.name}`} value={v.status} onChange={e => { const c = cols.find(x => x.id === e.target.value)!; setMenu(false); void useStore.getState().setVendorStatus(v.id, c.id).then(ok => { if (ok) say(`Moved to ${c.label}`); }); }}>{cols.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label></div>
          <button className="menu-item danger" style={{ color: 'var(--danger)' }} onClick={() => { setMenu(false); onDelete(); }}><Trash2 size={16} /> Delete vendor</button>
        </Popover>
      </div>
    </div>
  );
}
function VendorCard({ v, onEdit, onDelete }: { v: Vendor; onEdit: () => void; onDelete: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: v.id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`kcard ${isDragging ? 'dragging' : ''}`} data-testid={`vendor-card-${v.id}`} data-status={v.status}>
      <CardBody v={v} onEdit={onEdit} onDelete={onDelete} handle={<button type="button" ref={setActivatorNodeRef} className="drag-handle" aria-label={`Drag ${v.name}`} data-testid={`drag-${v.id}`} {...attributes} {...listeners}><GripVertical size={18} /></button>} />
    </div>
  );
}

function Column({ id, label, list, onEdit, onDelete }: { id: Vendor['status']; label: string; list: Vendor[]; onEdit: (v: Vendor) => void; onDelete: (v: Vendor) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={`kcol ${isOver ? 'over' : ''}`} data-testid={`col-${id}`} aria-label={`${label} column`}>
      <div className="hstack" style={{ justifyContent: 'space-between', paddingBottom: 6 }}><b style={{ fontSize: 17 }}>{label}</b><span className="tiny mute" data-testid={`count-${id}`}>{list.length}</span></div>
      <SortableContext items={list.map(v => v.id)} strategy={verticalListSortingStrategy}>
        {list.map(v => <VendorCard key={v.id} v={v} onEdit={() => onEdit(v)} onDelete={() => onDelete(v)} />)}
      </SortableContext>
      {list.length === 0 && <div className="small mute" style={{ padding: '18px 0' }}>Drop a vendor here</div>}
    </div>
  );
}

export default function VendorsPage() {
  const vendors = useStore(s => s.vendors); const nav = useNavigate(); const say = useStore(s => s.say);
  const [active, setActive] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ v: Vendor; isNew: boolean } | null>(null);
  const [del, setDel] = useState<Vendor | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const cats = Array.from(new Set(vendors.map(v => v.category)));
  const activeV = vendors.find(v => v.id === active);
  // Pointer position decides the column; fall back to overlap so keyboard drags still resolve.
  const collide: CollisionDetection = args => { const hit = pointerWithin(args); return hit.length ? hit : rectIntersection(args); };
  const startStatus = useRef<Vendor['status'] | null>(null);
  const targetOf = (overId: string | number) => { const ov = useStore.getState().vendors.find(v => v.id === overId); const st = (ov ? ov.status : overId) as Vendor['status']; return { ov, st: cols.some(c => c.id === st) ? st : null }; };
  // Move the card between columns while it is dragged, so the gap opens where it will land and the drop settles there.
  const settling = useRef(false);
  const onOver = (e: DragOverEvent) => {
    const { active: a, over } = e; if (!over || over.id === a.id || settling.current) return;
    const { ov, st } = targetOf(over.id); if (!st) return;
    useStore.setState(s => {
      const av = s.vendors.find(v => v.id === a.id); if (!av || av.status === st) return s;
      let list = s.vendors.map(v => v.id === av.id ? { ...v, status: st } : v);
      if (ov && ov.id !== av.id) { const from = list.findIndex(v => v.id === av.id), to = list.findIndex(v => v.id === ov.id); list = arrayMove(list, from, to); }
      settling.current = true; requestAnimationFrame(() => requestAnimationFrame(() => { settling.current = false; }));
      return { vendors: list };
    });
  };
  const onEnd = (e: DragEndEvent) => {
    setActive(null);
    const { active: a, over } = e; const was = startStatus.current; startStatus.current = null;
    if (over) {
      const { ov } = targetOf(over.id);
      if (ov && ov.id !== a.id) useStore.setState(s => { const from = s.vendors.findIndex(v => v.id === a.id), to = s.vendors.findIndex(v => v.id === ov.id); return from < 0 || to < 0 || s.vendors[from].status !== s.vendors[to].status ? s : { vendors: arrayMove(s.vendors, from, to) }; });
    }
    const now = useStore.getState().vendors.find(v => v.id === a.id);
    if (now && was && now.status !== was) void useStore.getState().setVendorStatus(now.id, now.status).then(ok => { if (ok) say(`${now.name} moved to ${cols.find(c => c.id === now.status)?.label}`); });
  };
  const onCancel = () => { const was = startStatus.current; startStatus.current = null; setActive(null); if (was && active) useStore.setState(s => ({ vendors: s.vendors.map(v => v.id === active ? { ...v, status: was } : v) })); };
  return (
    <Page>
      <PageHead title="Vendors" sub="Who we are talking to, what they quoted, and what is left to pay. Drag a card to move it, or use its menu.">
        <button className="btn primary" data-testid="add-vendor" onClick={() => setEdit({ v: blankVendor(), isNew: true })}><Plus size={15} /> Add vendor</button>
      </PageHead>
      <DndContext sensors={sensors} collisionDetection={collide} onDragStart={(e: DragStartEvent) => { setActive(String(e.active.id)); startStatus.current = vendors.find(v => v.id === e.active.id)?.status ?? null; }} onDragOver={onOver} onDragEnd={onEnd} onDragCancel={onCancel}>
        <div className="kanban" data-testid="vendor-kanban">
          {cols.map(c => <Column key={c.id} id={c.id} label={c.label} list={vendors.filter(v => v.status === c.id)} onEdit={v => setEdit({ v, isNew: false })} onDelete={setDel} />)}
        </div>
        <DragOverlay dropAnimation={{ duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' }}>{activeV ? <div className="kcard-overlay"><CardBody v={activeV} onEdit={() => undefined} onDelete={() => undefined} handle={<span className="drag-handle"><GripVertical size={18} /></span>} /></div> : null}</DragOverlay>
      </DndContext>
      <section>
        <ScrollHeading title="Summary by category" />
        <CategorySummary />
        <div className="scroll-x hide-m"><table className="table"><thead><tr><th>Category</th><th>Vendor</th><th>Status</th><th style={{ textAlign: 'right' }}>Quote</th><th style={{ textAlign: 'right' }}>Paid</th><th style={{ textAlign: 'right' }}>Balance</th><th>Next step</th></tr></thead><tbody>
          {cats.flatMap(cat => vendors.filter(v => v.category === cat).map((v, i) => (
            <tr key={v.id} className="click" onClick={() => nav(`/vendors/${v.id}`)}><td className="mute">{i === 0 ? cat : ''}</td><td><b>{v.name}</b></td><td><Chip tone={v.status === 'booked' ? 'sage' : v.status === 'rejected' ? 'rose' : v.status === 'quote' ? 'gold' : ''}>{cols.find(c => c.id === v.status)?.label}</Chip></td><td className="num" style={{ textAlign: 'right' }}>{v.quote ? inr(v.quote) : '·'}</td><td className="num" style={{ textAlign: 'right' }}>{v.paid ? inr(v.paid) : '·'}</td><td className="num" style={{ textAlign: 'right' }}>{v.quote && v.status === 'booked' ? inr(v.balance ?? v.quote - (v.paid ?? 0)) : '·'}</td><td className="mute">{v.nextStep}</td></tr>
          )))}
        </tbody></table></div>
        <div className="show-m stack" style={{ flexDirection: 'column' }}>{vendors.map(v => <Link key={v.id} to={`/vendors/${v.id}`} className="row click"><div className="grow"><b>{v.name}</b><div className="tiny mute">{v.category} · {v.nextStep}</div></div><span className="small num">{v.quote ? inr(v.quote) : '·'}</span></Link>)}</div>
      </section>
      <VendorDrawer vendor={edit?.v ?? null} isNew={edit?.isNew ?? false} onClose={() => setEdit(null)} />
      <Confirm open={!!del} title={`Delete ${del?.name}?`} text="The vendor card and its notes will be removed." onYes={() => { if (del) { useStore.getState().deleteVendor(del.id); say('Vendor deleted'); } }} onClose={() => setDel(null)} yes="Delete vendor" />
    </Page>
  );
}

/** Booked vendors by category: the server's sums in api mode, the cards' otherwise. */
function CategorySummary() {
  const vendors = useStore(s => s.vendors); const loaded = useStore(s => s.vendorSummary);
  const booked = vendors.filter(v => v.status === 'booked');
  const local = usesApi ? [] : Array.from(new Set(booked.map(v => v.category))).sort().map(category => {
    const list = booked.filter(v => v.category === category);
    const b = list.reduce((a, v) => a + (v.quote ?? 0), 0), p = list.reduce((a, v) => a + (v.paid ?? 0), 0);
    return { category, booked: b, paid: p, balance: b - p };
  });
  const rows = usesApi ? loaded?.categories ?? [] : local;
  const totals = usesApi ? loaded?.totals ?? { booked: 0, paid: 0, balance: 0 } : rows.reduce((a, r) => ({ booked: a.booked + r.booked, paid: a.paid + r.paid, balance: a.balance + r.balance }), { booked: 0, paid: 0, balance: 0 });
  return (
    <div className="rows" data-testid="vendor-summary" style={{ marginBottom: 20 }}>
      {rows.map(r => <div key={r.category} className="row"><span className="grow">{r.category}</span><span className="small mute num">booked {inr(r.booked)}</span><span className="small mute num">paid {inr(r.paid)}</span><b className="num">{inr(r.balance)} left</b></div>)}
      <div className="row"><b className="grow">All booked vendors</b><span className="small num" data-testid="vendor-booked">booked {inr(totals.booked)}</span><span className="small num">paid {inr(totals.paid)}</span><b className="num" data-testid="vendor-balance">{inr(totals.balance)} left</b></div>
    </div>
  );
}

/** The vendor's real instalments: add one, mark it paid, or remove it. */
function Instalments({ v }: { v: Vendor }) {
  const { addVendorPayment, setVendorPaymentPaid, deleteVendorPayment, say } = useStore();
  const [instalment, setInstalment] = useState(''); const [amount, setAmount] = useState(''); const [due, setDue] = useState('');
  const [error, setError] = useState(''); const [busy, run] = useSaving();
  const today = todayISO();
  const add = () => run(async () => {
    const n = rupees(amount);
    setError(Number.isNaN(n) ? NOT_RUPEES : !n ? 'Enter the amount.' : !due ? 'Pick the date it’s due.' : '');
    if (!n || !due) return;
    await addVendorPayment(v.id, { ...(instalment.trim() ? { instalment: instalment.trim() } : {}), amount: n, due })
      .then(() => { setInstalment(''); setAmount(''); setDue(''); say('Instalment added'); }, e => setError((e as Error).message));
  });
  return (
    <div className="stack">
      <div className="rows" data-testid="instalments">{(v.payments ?? []).map(p => (
        <div key={p.id} className="row wrap-m"><span className="grow">{p.instalment ?? 'Instalment'} <span className="tiny mute">· due {p.due}</span></span><span className="num">{inr(p.amount)}</span>
          <button type="button" role="switch" aria-checked={!!p.paidOn} aria-label={`Paid ${p.instalment ?? 'instalment'}`} className={`btn sm ${p.paidOn ? 'primary' : ''}`} onClick={() => setVendorPaymentPaid(v.id, p.id, p.paidOn ? null : today)}>{p.paidOn ? `Paid ${p.paidOn}` : 'Mark paid'}</button>
          {!p.paidOn && <AlertBell kind="vendor_payment" id={p.id} title={p.instalment ?? 'instalment'} due={p.due} />}
          <button type="button" className="icon-btn sm bare" aria-label={`Remove ${p.instalment ?? 'instalment'}`} onClick={() => deleteVendorPayment(v.id, p.id)}><Trash2 size={15} /></button></div>
      ))}</div>
      <div className="grid2" style={{ gap: 12 }}><div className="stat"><b>{inr(v.paid ?? 0)}</b><span>paid</span></div><div className="stat"><b>{inr(v.balance ?? 0)}</b><span>balance</span></div></div>
      <form className="hstack" style={{ flexWrap: 'wrap', gap: 8 }} aria-label="Add an instalment" onSubmit={e => { e.preventDefault(); void add(); }}>
        <input className="input" aria-label="Instalment" placeholder="e.g. Advance" value={instalment} onChange={e => setInstalment(e.target.value)} />
        <input className="input" inputMode="numeric" aria-label="Amount" placeholder="Amount (₹)" value={amount} onChange={e => setAmount(e.target.value)} />
        <input className="input" type="date" aria-label="Due" value={due} onChange={e => setDue(e.target.value)} />
        <button className="btn sm" type="submit" disabled={busy}><Plus size={15} /> Add instalment</button>
        {error && <p role="alert" className="small rose" style={{ margin: 0, flexBasis: '100%' }}>{error}</p>}
      </form>
    </div>
  );
}

export function VendorDetail() {
  const { id } = useParams(); const nav = useNavigate(); const vendors = useStore(s => s.vendors); const say = useStore(s => s.say); const functions = useStore(s => s.functions);
  const [edit, setEdit] = useState(false); const [del, setDel] = useState(false);
  const v = vendors.find(x => x.id === id);
  if (!v) return <Page><Empty title="Vendor not found" text="That vendor is not in your list." action={<Link className="btn" to="/vendors">Back to vendors</Link>} /></Page>;
  const sched = v.quote ? vendorSchedule(v.quote, v.paid ?? 0) : [];
  // Documents come to the API with #14: api mode shows none rather than the mock's.
  const contract = usesApi ? undefined : documents.find(d => d.folder === 'Contracts' && d.name.toLowerCase().includes(v.name.split(' ')[0].toLowerCase()));
  return (
    <Page>
      <div className="stack"><Link to="/vendors" className="small mute"><ArrowLeft size={14} style={{ verticalAlign: -2 }} /> All vendors</Link>
        <PageHead eyebrow={v.category} title={v.name} sub={v.note ?? v.nextStep}><Stars n={v.rating} /><button className="btn" onClick={() => setEdit(true)}><Pencil size={15} /> Edit</button><button className="btn danger" onClick={() => setDel(true)}><Trash2 size={15} /> Delete</button></PageHead></div>
      <div className="split">
        <div className="stack l">
          <section><ScrollHeading title="Quote and inclusions" />
            <div className="grid2"><div className="stat"><b>{v.quote ? inr(v.quote) : '·'}</b><span>quote</span></div><div className="stat"><b>{inr(v.paid ?? 0)}</b><span>paid</span></div></div>
            <div className="rows" style={{ marginTop: 12 }}><div className="row"><span className="mute" style={{ width: 130 }}>Inclusions</span><span>{v.inclusions ?? 'Not recorded'}</span></div><div className="row"><span className="mute" style={{ width: 130 }}>Deliverables</span><span>{v.deliverables ?? 'Not recorded'}</span></div><div className="row"><span className="mute" style={{ width: 130 }}>Next step</span><span>{v.nextStep || 'None set'}</span></div></div>
          </section>
          <section><ScrollHeading title="Payment schedule" />
            {usesApi ? <Instalments v={v} /> : sched.length ? <div className="rows">{sched.map(s => <div key={s.label} className="row wrap-m"><span className="grow">{s.label}</span><span className="num">{inr(s.amount)}</span><Chip tone={s.done ? 'sage' : ''}>{s.done ? 'Paid' : 'Due'}</Chip>{!s.done && <AlertBell kind="vendor_payment" id={`${v.id}:${s.label}`} title={s.label} />}</div>)}<div className="small mute" style={{ paddingTop: 10 }}>Linked to the Budget sheet.</div></div> : <Empty title="No quote yet" text="Add a quote to see a payment schedule." action={<button className="btn sm" onClick={() => setEdit(true)}>Add a quote</button>} />}
          </section>
        </div>
        <div className="stack l">
          <section><ScrollHeading title="Contact" />
            <div className="rows"><div className="row"><span className="grow">{v.contact ?? 'No contact yet'}</span></div>{v.phone && <div className="row"><Phone size={16} /> {v.phone}</div>}{v.instagram && <div className="row"><AtSign size={16} /> {v.instagram}</div>}<div className="row"><FileText size={16} /> {contract ? contract.name : 'No contract uploaded'}</div></div></section>
          <section><ScrollHeading title="Linked events" />
            <div className="hstack">{v.functions.length ? v.functions.map(f => <Link key={f} to={`/events/${f}`} className="chip plum">{functions.find(x => x.id === f)?.name}</Link>) : <span className="small mute">Not linked yet</span>}</div></section>
          <Field label="Move to"><select className="select" style={{ width: '100%' }} aria-label="Vendor status" value={v.status} onChange={e => void useStore.getState().setVendorStatus(v.id, e.target.value as Vendor['status']).then(ok => { if (ok) say('Status updated'); })}>{cols.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></Field>
        </div>
      </div>
      <VendorDrawer vendor={edit ? v : null} isNew={false} onClose={() => setEdit(false)} />
      <Confirm open={del} title={`Delete ${v.name}?`} onYes={() => { useStore.getState().deleteVendor(v.id); say('Vendor deleted'); nav('/vendors'); }} onClose={() => setDel(false)} yes="Delete vendor" />
    </Page>
  );
}
