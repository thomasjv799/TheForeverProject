import { useState } from 'react';
import { members, type Vendor, type Decision, type Memory, type ResearchItem, type ShoppingItem } from '@mock';
import { functions, workspace } from '../data/live';
import { useStore, uid, TODAY } from '../store';
import { Modal, FormModal, Field, ImagePicker, FilePicker, Switch, type FieldSpec } from './ui';
import { done } from '../hooks';

export type EntityKind = 'decision' | 'vendor' | 'memory' | 'research' | 'shopping';
const opts = (a: string[]) => a.map(v => ({ v, label: v }));

const vendorFields: FieldSpec[] = [
  { key: 'name', label: 'Name' }, { key: 'category', label: 'Category', placeholder: 'Photography, Catering, Cake…' },
  { key: 'status', label: 'Status', type: 'select', options: opts(['researching', 'contacted', 'quote', 'booked', 'rejected']) }, { key: 'rating', label: 'Rating (1-5)', type: 'number' },
  { key: 'quote', label: 'Quote (₹)', type: 'number' }, { key: 'paid', label: 'Paid (₹)', type: 'number' }, { key: 'contact', label: 'Contact person' }, { key: 'phone', label: 'Phone' },
  { key: 'instagram', label: 'Instagram' }, { key: 'nextStep', label: 'Next step' }, { key: 'note', label: 'Notes', type: 'textarea' },
];
const researchFields: FieldSpec[] = [
  { key: 'title', label: 'Title', span: 2 }, { key: 'kind', label: 'Kind', type: 'select', options: opts(['destination', 'stay', 'activity', 'flight', 'other']) },
  { key: 'status', label: 'Status', type: 'select', options: opts(['idea', 'shortlisted', 'booked', 'dropped']) }, { key: 'price', label: 'Price (₹)', type: 'number' }, { key: 'link', label: 'Link' }, { key: 'notes', label: 'Notes', type: 'textarea' },
];

function strip<T extends Record<string, unknown>>(o: T): T { const r: Record<string, unknown> = {}; Object.entries(o).forEach(([k, v]) => { if (v !== '' && v !== undefined) r[k] = v; }); return r as T; }

export function EntityModal({ kind, item, onClose }: { kind: EntityKind; item?: unknown; onClose: () => void }) {
  const st = useStore();
  if (kind === 'vendor') {
    const v = item as Vendor | undefined;
    return <FormModal open onClose={onClose} title={v ? 'Edit vendor' : 'New vendor'} fields={vendorFields} initial={{ category: 'Photography', status: 'researching', rating: 3, nextStep: '', name: '', ...(v ?? {}) } as Record<string, unknown>} saveLabel={v ? 'Save' : 'Add vendor'}
      onDelete={v ? () => st.remove('vendors', v.id, v.name) : undefined}
      onSave={x => { if (!String(x.name ?? '').trim()) return; const n = strip({ ...x, functions: v?.functions ?? [], quote: x.quote === '' ? undefined : x.quote, paid: x.paid === '' ? undefined : x.paid }) as unknown as Vendor; n.id = v?.id ?? uid('v'); n.nextStep = n.nextStep ?? ''; st.upsert('vendors', n); done(v ? `${n.name} updated` : `${n.name} added to vendors`, v ? undefined : () => st.remove('vendors', n.id, undefined, true)); }} />;
  }
  if (kind === 'research') {
    const r = item as ResearchItem | undefined;
    return <FormModal open onClose={onClose} title={r ? 'Edit research item' : 'Add research item'} fields={researchFields} initial={{ title: '', kind: 'destination', status: 'idea', notes: '', ...(r ?? {}) } as Record<string, unknown>} saveLabel={r ? 'Save' : 'Add'}
      onDelete={r ? () => st.remove('research', r.id, r.title) : undefined}
      onSave={x => { if (!String(x.title ?? '').trim()) return; const n = strip({ ...x, notes: x.notes ?? '' }) as unknown as ResearchItem; n.id = r?.id ?? uid('rs'); n.votes = r?.votes ?? {}; n.notes = n.notes ?? ''; st.upsert('research', n); done(r ? 'Research item updated' : 'Research item added'); }} />;
  }
  if (kind === 'decision') return <DecisionModal item={item as Decision | undefined} onClose={onClose} />;
  if (kind === 'memory') return <MemoryModal item={item as Memory | undefined} onClose={onClose} />;
  return <ShoppingModal item={item as ShoppingItem | undefined} onClose={onClose} />;
}

function DecisionModal({ item, onClose }: { item?: Decision; onClose: () => void }) {
  const st = useStore();
  const [q, setQ] = useState(item?.question ?? ''); const [o, setO] = useState(item?.options.join(', ') ?? ''); const [c, setC] = useState(String((item?.chosen ?? 0) + 1));
  const [reason, setReason] = useState(item?.reason ?? ''); const [date, setDate] = useState(item?.date ?? TODAY); const [linked, setLinked] = useState(item?.linked ?? '');
  const [by, setBy] = useState<string[]>(item?.decidedBy ?? ['thomas', 'helena']);
  const save = () => {
    const options = o.split(',').map(s => s.trim()).filter(Boolean); const opt = options.length ? options : ['Yes', 'No'];
    const d: Decision = { id: item?.id ?? uid('dc'), question: q.trim(), options: opt, chosen: Math.max(0, Math.min(opt.length - 1, (Number(c) || 1) - 1)), decidedBy: by as Decision['decidedBy'], date, reason, linked: linked || undefined };
    st.upsert('decisions', d, !item); done(item ? 'Decision updated' : 'Decision logged', item ? undefined : () => st.remove('decisions', d.id, undefined, true)); onClose();
  };
  return (
    <Modal open onClose={onClose} title={item ? 'Edit decision' : 'New decision'} foot={<>{item && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={() => { st.remove('decisions', item.id, 'Decision'); onClose(); }}>Delete</button>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!q.trim()} onClick={save}>Save</button></>}>
      <div className="flex col g12">
        <Field label="Question"><input className="input" autoFocus aria-label="Question" value={q} onChange={e => setQ(e.target.value)} /></Field>
        <Field label="Options (comma separated)"><input className="input" aria-label="Options" value={o} onChange={e => setO(e.target.value)} /></Field>
        <div className="grid g2"><Field label="Chosen option number"><input className="input" type="number" min={1} aria-label="Chosen option number" value={c} onChange={e => setC(e.target.value)} /></Field><Field label="Date"><input className="input" type="date" value={date} onChange={e => setDate(e.target.value)} /></Field></div>
        <Field label="Why"><textarea className="textarea" rows={2} aria-label="Reason" value={reason} onChange={e => setReason(e.target.value)} /></Field>
        <Field label="Linked to"><input className="input" value={linked} onChange={e => setLinked(e.target.value)} placeholder="Vendor · Grace Caterers" /></Field>
        <div className="flex g8 wrap small ai-c"><span className="muted">Decided by</span>{members.slice(0, 2).map(m => <button key={m.id} type="button" className={'chip' + (by.includes(m.id) ? ' on' : '')} onClick={() => setBy(b => b.includes(m.id) ? b.filter(x => x !== m.id) : [...b, m.id])}>{m.short}</button>)}</div>
      </div>
    </Modal>
  );
}

function MemoryModal({ item, onClose }: { item?: Memory; onClose: () => void }) {
  const st = useStore();
  const [title, setTitle] = useState(item?.title ?? ''); const [date, setDate] = useState(item?.date ?? 'Dec 2026'); const [place, setPlace] = useState(item?.place ?? ''); const [story, setStory] = useState(item?.story ?? ''); const [photo, setPhoto] = useState(item?.photo);
  const save = () => { const m: Memory = { id: item?.id ?? uid('mm'), title: title.trim(), date, place, story, tint: item?.tint ?? '#F3E7CC', photo }; st.upsert('memories', m); done(item ? 'Memory updated' : 'Memory added to Our Journey', item ? undefined : () => st.remove('memories', m.id, undefined, true)); onClose(); };
  return (
    <Modal open onClose={onClose} title={item ? 'Edit memory' : 'Add memory'} foot={<>{item && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={() => { st.remove('memories', item.id, item.title); onClose(); }}>Delete</button>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!title.trim()} onClick={save}>Save</button></>}>
      <div className="flex col g12">
        <Field label="Title"><input className="input" autoFocus aria-label="Memory title" value={title} onChange={e => setTitle(e.target.value)} /></Field>
        <div className="grid g2"><Field label="When"><input className="input" aria-label="When" value={date} onChange={e => setDate(e.target.value)} /></Field><Field label="Where"><input className="input" aria-label="Where" value={place} onChange={e => setPlace(e.target.value)} /></Field></div>
        <Field label="Story"><textarea className="textarea" rows={3} aria-label="Story" value={story} onChange={e => setStory(e.target.value)} /></Field>
        <ImagePicker value={photo} onChange={setPhoto} label="Photo" />
      </div>
    </Modal>
  );
}

const lists: ShoppingItem['list'][] = ['Outfits', 'Jewellery', 'Gifts', 'Church & ceremony', 'Return gifts'];
function ShoppingModal({ item, onClose }: { item?: ShoppingItem; onClose: () => void }) {
  const st = useStore(); const stages = [['idea', 'Idea'], ['ordered', 'Ordered'], ['trial', 'Trial'], ['alteration', 'Alteration'], ['ready', 'Bought / ready']];
  const [f, setF] = useState<ShoppingItem>(item ?? { id: uid('s'), title: '', list: 'Outfits', forMember: 'thomas', price: 0, stage: 'idea', tint: '#E8DCC8' });
  const [rental, setRental] = useState(!!item?.rental);
  const set = <K extends keyof ShoppingItem>(k: K, v: ShoppingItem[K]) => setF(o => ({ ...o, [k]: v }));
  const save = () => {
    const n: ShoppingItem = { ...f, title: f.title.trim(), price: Number(f.price) || 0, rental: rental ? { pickup: f.rental?.pickup ?? TODAY, return: f.rental?.return ?? TODAY, deposit: f.rental?.deposit } : undefined, pickupDate: f.pickupDate || undefined, trialDate: f.trialDate || undefined, store: f.store || undefined };
    st.upsert('shopping', n, !item); done(item ? `${n.title} updated` : `${n.title} added · Our space`, item ? undefined : () => st.remove('shopping', n.id, undefined, true)); onClose();
  };
  return (
    <Modal open onClose={onClose} wide title={item ? 'Edit shopping item' : 'Add shopping item'} foot={<>{item && <button className="btn danger" style={{ marginRight: 'auto' }} onClick={() => { st.remove('shopping', item.id, item.title); onClose(); }}>Delete</button>}<button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={!f.title.trim()} onClick={save}>Save</button></>}>
      <div className="flex col g12">
        <div className="grid g2">
          <Field label="Item"><input className="input" autoFocus aria-label="Item" value={f.title} onChange={e => set('title', e.target.value)} /></Field>
          <Field label="Price (₹)"><input className="input" type="number" aria-label="Price" value={f.price || ''} onChange={e => set('price', Number(e.target.value))} /></Field>
          <Field label="List"><select className="select" aria-label="List" value={f.list} onChange={e => set('list', e.target.value as ShoppingItem['list'])}>{lists.map(l => <option key={l}>{l}</option>)}</select></Field>
          <Field label="Stage"><select className="select" aria-label="Stage" value={f.stage} onChange={e => set('stage', e.target.value as ShoppingItem['stage'])}>{stages.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="For"><select className="select" aria-label="For" value={f.forMember} onChange={e => set('forMember', e.target.value)}>{members.slice(0, 2).map(m => <option key={m.id} value={m.id}>{m.short}</option>)}<option value="both">Both</option><option value="Guests">Guests</option></select></Field>
          <Field label="Event"><select className="select" aria-label="Event" value={f.functionId ?? ''} onChange={e => set('functionId', e.target.value || undefined)}><option value="">No event</option>{functions.filter(x => x.status === 'upcoming').map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>
          <Field label="Store"><input className="input" aria-label="Store" value={f.store ?? ''} onChange={e => set('store', e.target.value)} /></Field>
          <Field label="Hide from partner"><select className="select" aria-label="Hide from" value={f.hiddenFrom ?? ''} onChange={e => set('hiddenFrom', (e.target.value || undefined) as ShoppingItem['hiddenFrom'])}><option value="">Visible to both</option><option value="helena">Hide from Helena (surprise)</option></select></Field>
          <Field label="Pickup date"><input className="input" type="date" aria-label="Pickup date" value={f.pickupDate ?? ''} onChange={e => set('pickupDate', e.target.value)} /></Field>
          <Field label="Trial date"><input className="input" type="date" aria-label="Trial date" value={f.trialDate ?? ''} onChange={e => set('trialDate', e.target.value)} /></Field>
        </div>
        <ImagePicker value={f.photo} onChange={v => set('photo', v)} label="Photo" />
        <FilePicker value={f.receipt} onChange={v => set('receipt', v ? { ...v, amount: f.receipt?.amount } : undefined)} label="Receipt" />
        <label className="flex ai-c g8 small"><Switch on={rental} onChange={setRental} label="Rental" />Rental (pickup, return and deposit)</label>
        {rental && <div className="grid g3" style={{ gap: 10 }}>
          <Field label="Rental pickup"><input className="input" type="date" aria-label="Rental pickup" value={f.rental?.pickup ?? TODAY} onChange={e => set('rental', { pickup: e.target.value, return: f.rental?.return ?? TODAY, deposit: f.rental?.deposit })} /></Field>
          <Field label="Rental return"><input className="input" type="date" aria-label="Rental return" value={f.rental?.return ?? TODAY} onChange={e => set('rental', { pickup: f.rental?.pickup ?? TODAY, return: e.target.value, deposit: f.rental?.deposit })} /></Field>
          <Field label="Deposit (₹)"><input className="input" type="number" aria-label="Deposit" value={f.rental?.deposit ?? ''} onChange={e => set('rental', { pickup: f.rental?.pickup ?? TODAY, return: f.rental?.return ?? TODAY, deposit: Number(e.target.value) || undefined })} /></Field>
        </div>}
      </div>
    </Modal>
  );
}
void workspace;
