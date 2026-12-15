import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { motion, AnimatePresence, LayoutGroup, useMotionValue, animate } from 'motion/react';
import { Star, Phone, Instagram, User, Plus, MoreHorizontal, ChevronRight, ChevronLeft } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, SharedOverlay, Split, useIsMobile, Popover, toast, Field, EditSheet, EditableRow, useDraft, ChoiceChips, WithContext } from '../ui';
import { useStore, newId, live, useDuePayments } from '../store';
import { Chip, pctOf, fnName } from '../components';
import { VENDOR_CATEGORIES } from '../data/extra';

const STATUS: { k: M.Vendor['status']; label: string; tone?: 'sage' | 'gold' | 'rose' | 'red' }[] = [
  { k: 'researching', label: 'Researching' }, { k: 'contacted', label: 'Contacted' }, { k: 'quote', label: 'Quote received', tone: 'gold' }, { k: 'booked', label: 'Booked', tone: 'sage' }, { k: 'rejected', label: 'Rejected', tone: 'red' },
];
const sIdx = (s: M.Vendor['status']) => STATUS.findIndex(x => x.k === s);
const stars = (n: number) => <span style={{ color: 'var(--gold)', display: 'inline-flex' }}>{Array.from({ length: 5 }, (_, i) => <Star key={i} size={13} fill={i < n ? 'currentColor' : 'none'} />)}</span>;
const blankVendor = (): M.Vendor => ({ id: newId('v'), category: 'Other', name: '', status: 'researching', rating: 3, functions: [], nextStep: '' });

export default function VendorsPage() {
  const { id } = useParams(); const nav = useNavigate(); const mobile = useIsMobile(); const { vendors, upsert, remove } = useStore(); const [view, setView] = useState<'board' | 'list'>(mobile ? 'list' : 'board');
  const [target, setTarget] = useState<M.Vendor | 'new' | null>(null); const [menu, setMenu] = useState<string | null>(null);
  const colRefs = useRef<Partial<Record<M.Vendor['status'], HTMLDivElement | null>>>({});
  // Column highlight is set on the DOM directly so a drag never re-renders the board (no layout re-measure mid-gesture).
  const overRef = useRef<M.Vendor['status'] | null>(null);
  const setOver = (k: M.Vendor['status'] | null) => { if (overRef.current === k) return; if (overRef.current) colRefs.current[overRef.current]?.classList.remove('over'); if (k) colRefs.current[k]?.classList.add('over'); overRef.current = k; };
  const sel = vendors.find(v => v.id === id);
  // The open detail shares its layoutId with the card it grew from. A status change moves the card to another
  // column (a new element); that one must not take the layoutId over while the detail is open, or the detail vanishes.
  const openedAs = useRef<{ id: string; status: M.Vendor['status'] } | null>(null);
  if (!sel) openedAs.current = null; else if (openedAs.current?.id !== sel.id) openedAs.current = { id: sel.id, status: sel.status };
  const shares = (v: M.Vendor) => !(openedAs.current?.id === v.id && openedAs.current.status !== v.status);
  const cats = [...new Set(vendors.map(v => v.category))];
  const setStatus = (v: M.Vendor, status: M.Vendor['status']) => { if (status !== v.status) { upsert('vendors', { ...v, status }); toast(`${v.name}: ${STATUS.find(s => s.k === status)!.label}`); } };
  const del = (v: M.Vendor) => { remove('vendors', v.id); setTarget(null); if (id === v.id) nav('/vendors'); toast('Vendor deleted'); };
  const colAt = (x: number, y: number) => { for (const s of STATUS) { const r = colRefs.current[s.k]?.getBoundingClientRect(); if (r && x >= r.left && x <= r.right && y >= r.top - 40 && y <= r.bottom + 120) return s.k; } return null; };
  const pt = (e: MouseEvent | TouchEvent | PointerEvent) => ('clientX' in e ? { x: e.clientX, y: e.clientY } : { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY });
  const summary = (
    <>
      <GroupTitle>Summary by category</GroupTitle>
      <Group testId="vendor-summary">{cats.map(c => { const vs = vendors.filter(v => v.category === c && v.status !== 'rejected'); const q = vs.filter(v => v.status === 'booked').reduce((a, v) => a + (v.quote ?? 0), 0); const p = vs.reduce((a, v) => a + (v.paid ?? 0), 0); return (
        <Row key={c}><div className="grow"><div className="t">{c}</div><div className="s">{vs.length} vendor{vs.length === 1 ? '' : 's'} · {vs.filter(v => v.status === 'booked').length} booked</div></div><div style={{ textAlign: 'right' }}><div className="t num" style={{ fontSize: 15 }}>{q ? M.lakh(q) : 'None booked'}</div><div className="s">{q ? `paid ${M.lakh(p)} · balance ${M.lakh(q - p)}` : 'Decide next'}</div></div></Row>); })}</Group>
    </>
  );
  const boardPage = (
    <Page title="Vendors" eyebrow="Our space" testId="vendors-page" right={<><button className="btn sm press" data-testid="vendor-add" onClick={() => setTarget('new')}><Plus size={14} />Vendor</button><Segmented value={view} onChange={setView} testId="vendor-view" options={[{ value: 'board', label: 'Board' }, { value: 'list', label: 'List' }]} /></>}>
      {view === 'board' ? (
        <LayoutGroup>
          <div className="tiny" style={{ marginBottom: 8 }}>{mobile ? 'Use the status menu on a card to move it between columns.' : 'Drag a card to another column, or use its status menu.'}</div>
          <div className="scrollx" style={{ alignItems: 'flex-start', paddingLeft: 0, paddingRight: 0, margin: 0 }} data-testid="vendor-board">
            {STATUS.map(s => (
              <div key={s.k} ref={el => { colRefs.current[s.k] = el; }} data-testid={'col-' + s.k} className="kcol" style={{ flex: mobile ? 'none' : '1 1 0', width: mobile ? 252 : 'auto', minWidth: mobile ? 252 : 190, minHeight: 140 }}>
                <div className="hstack" style={{ padding: '2px 6px 8px', fontWeight: 600 }}><span className="grow">{s.label}</span><span className="chip" data-testid={'count-' + s.k}>{vendors.filter(v => v.status === s.k).length}</span></div>
                <div className="stack" style={{ gap: 8 }}>{vendors.filter(v => v.status === s.k).map(v => (
                  <KCard key={v.id} v={v} shared={shares(v)} drag={!mobile} onOpen={() => nav('/vendors/' + v.id)} onHover={setOver} colAt={colAt} pt={pt} onDrop={k => { if (k && k !== v.status) { setStatus(v, k); return true; } return false; }} menuOpen={menu === v.id} setMenu={o => setMenu(o ? v.id : null)} onStatus={k => setStatus(v, k)} />))}</div>
              </div>))}
          </div>
          {summary}
          <AnimatePresence>{sel && <SharedOverlay key={sel.id} layoutId={'vd-' + sel.id} label={sel.name} onClose={() => nav('/vendors')}><VendorDetail v={sel} onEdit={() => setTarget(sel)} onDelete={() => del(sel)} /></SharedOverlay>}</AnimatePresence>
        </LayoutGroup>
      ) : <>{summary}<GroupTitle>All vendors</GroupTitle><Group testId="vendor-list">{vendors.map(v => {
        const st = STATUS[sIdx(v.status)];
        return (
          <EditableRow key={v.id} testId={'vendor-row-' + v.id} onEdit={() => setTarget(v)} onDelete={() => del(v)}
            leading={sIdx(v.status) < 3 ? [{ label: STATUS[sIdx(v.status) + 1].label.split(' ')[0], icon: <ChevronRight size={20} />, color: 'var(--sage)', run: () => setStatus(v, STATUS[sIdx(v.status) + 1].k) }] : []}>
            <WithContext menu={[{ label: 'Open', run: () => nav('/vendors/' + v.id) }, ...STATUS.filter(x => x.k !== v.status).map(x => ({ label: `Move to ${x.label}`, run: () => setStatus(v, x.k) })), { label: 'Delete', run: () => del(v), danger: true }]}>
              <div className="row" style={{ background: id === v.id ? 'var(--rose-t)' : 'var(--surface)' }}><div className="grow" onClick={e => { e.stopPropagation(); nav('/vendors/' + v.id); }}><div className="t">{v.name}</div><div className="s">{v.category} · {v.nextStep}</div></div><Chip tone={st.tone}>{st.label}</Chip></div>
            </WithContext>
          </EditableRow>); })}</Group></>}
      <VendorSheet target={target} onClose={() => setTarget(null)} onSave={v => { upsert('vendors', v); toast(target === 'new' ? 'Vendor added' : 'Vendor updated'); setTarget(null); }} onDelete={v => del(v)} />
    </Page>
  );
  if (view === 'board') return boardPage;
  const detail = sel ? <Page title={sel.name} eyebrow={sel.category} back={mobile ? 'Vendors' : undefined} onBack={mobile ? () => nav('/vendors') : undefined} testId="vendor-detail"><VendorDetail v={sel} onEdit={() => setTarget(sel)} onDelete={() => del(sel)} /></Page> : null;
  return <Split list={boardPage} detail={detail} hasDetail={!!sel} onBack={() => nav('/vendors')} />;
}

/** Kanban card: spring drag between status columns (desktop), tap to open, status menu as the fallback. */
function KCard({ v, shared, drag, onOpen, onHover, colAt, pt, onDrop, menuOpen, setMenu, onStatus }: { v: M.Vendor; shared: boolean; drag: boolean; onOpen: () => void; onHover: (k: M.Vendor['status'] | null) => void; colAt: (x: number, y: number) => M.Vendor['status'] | null; pt: (e: MouseEvent | TouchEvent | PointerEvent) => { x: number; y: number }; onDrop: (k: M.Vendor['status'] | null) => boolean; menuOpen: boolean; setMenu: (o: boolean) => void; onStatus: (k: M.Vendor['status']) => void }) {
  const moved = useRef(false);
  const x = useMotionValue(0), y = useMotionValue(0);
  const home = () => { const sp = { type: 'spring' as const, stiffness: 520, damping: 42 }; animate(x, 0, sp); animate(y, 0, sp); };
  return (
    <motion.div layoutId={shared ? 'vd-' + v.id : undefined} role="button" tabIndex={0} data-testid={'vendor-card-' + v.id} drag={drag} dragMomentum={false} dragElastic={0}
      whileTap={{ scale: 0.98 }} whileDrag={{ scale: 1.03, zIndex: 40, boxShadow: '0 14px 34px rgba(0,0,0,.22)', cursor: 'grabbing' }}
      onDragStart={() => { moved.current = true; }} onDrag={e => { const p = pt(e as PointerEvent); onHover(colAt(p.x, p.y)); }}
      onDragEnd={e => { const p = pt(e as PointerEvent); onHover(null);
        // Moved to a new column: the shared layout animation carries the card from where it was dropped. Otherwise spring home.
        if (!onDrop(colAt(p.x, p.y))) home(); else { x.set(0); y.set(0); }
        setTimeout(() => { moved.current = false; }, 60); }}
      onClick={() => { if (!moved.current) onOpen(); }} onKeyDown={e => e.key === 'Enter' && onOpen()}
      transition={{ type: 'spring', duration: 0.45, bounce: 0.08 }} style={{ x, y, background: 'var(--surface)', borderRadius: 14, padding: 12, textAlign: 'left', display: 'block', position: 'relative', cursor: drag ? 'grab' : 'pointer', touchAction: drag ? 'none' : 'auto' }}>
      <div className="hstack"><div className="tiny grow" style={{ fontWeight: 600 }}>{v.category}</div>
        <div style={{ position: 'relative' }} onPointerDown={e => e.stopPropagation()}>
          <button className="iconbtn plain press" data-testid={'status-menu-' + v.id} aria-label={`Change status of ${v.name}`} style={{ width: 26, height: 26 }} onClick={e => { e.stopPropagation(); setMenu(!menuOpen); }}><MoreHorizontal size={16} /></button>
          <Popover open={menuOpen} onClose={() => setMenu(false)} testId={'status-pop-' + v.id} style={{ width: 200, zIndex: 80 }}>
            <div className="menu">{STATUS.map(s => <button key={s.k} onClick={e => { e.stopPropagation(); onStatus(s.k); setMenu(false); }}>{s.label}{s.k === v.status && <span>✓</span>}</button>)}</div>
          </Popover>
        </div></div>
      <div style={{ fontWeight: 600, fontSize: 15.5 }}>{v.name}</div>
      <div className="hstack" style={{ marginTop: 6 }}><span className="grow num" style={{ fontSize: 14 }}>{v.quote ? M.lakh(v.quote) : 'No quote'}</span>{stars(v.rating)}</div>
    </motion.div>
  );
}

function VendorSheet({ target, onClose, onSave, onDelete }: { target: M.Vendor | 'new' | null; onClose: () => void; onSave: (v: M.Vendor) => void; onDelete: (v: M.Vendor) => void }) {
  const [f, p, isNew] = useDraft(target, blankVendor);
  const num = (s: string) => Number(s.replace(/\D/g, '')) || undefined;
  const toggleFn = (id: string) => p({ functions: f.functions.includes(id) ? f.functions.filter(x => x !== id) : [...f.functions, id] });
  return (
    <EditSheet open={!!target} onClose={onClose} title={isNew ? 'New vendor' : 'Edit vendor'} testId="vendor-sheet" size="wide" canSave={!!f.name.trim()} onSave={() => onSave({ ...f, name: f.name.trim() })} onDelete={isNew ? undefined : () => onDelete(f)}>
      <Field label="Name"><input className="field" data-testid="vendor-name" value={f.name} onChange={e => p({ name: e.target.value })} /></Field>
      <div className="hstack"><div className="grow"><Field label="Category"><select className="field" data-testid="vendor-category" value={f.category} onChange={e => p({ category: e.target.value })}>{[...new Set([...VENDOR_CATEGORIES, f.category])].map(c => <option key={c}>{c}</option>)}</select></Field></div><div className="grow"><Field label="Status"><select className="field" data-testid="vendor-status-select" value={f.status} onChange={e => p({ status: e.target.value as M.Vendor['status'] })}>{STATUS.map(s => <option key={s.k} value={s.k}>{s.label}</option>)}</select></Field></div></div>
      <div className="hstack"><div className="grow"><Field label="Quote (₹)"><input className="field" inputMode="numeric" data-testid="vendor-quote" value={f.quote ?? ''} onChange={e => p({ quote: num(e.target.value) })} /></Field></div><div className="grow"><Field label="Paid (₹)"><input className="field" inputMode="numeric" value={f.paid ?? ''} onChange={e => p({ paid: num(e.target.value) })} /></Field></div></div>
      <Field label="Rating"><ChoiceChips value={String(f.rating)} onChange={v => p({ rating: Number(v) })} options={[1, 2, 3, 4, 5].map(n => ({ value: String(n), label: '★'.repeat(n) }))} /></Field>
      <div className="hstack"><div className="grow"><Field label="Contact"><input className="field" value={f.contact ?? ''} onChange={e => p({ contact: e.target.value || undefined })} /></Field></div><div className="grow"><Field label="Phone"><input className="field" value={f.phone ?? ''} onChange={e => p({ phone: e.target.value || undefined })} /></Field></div></div>
      <Field label="Instagram"><input className="field" value={f.instagram ?? ''} onChange={e => p({ instagram: e.target.value || undefined })} /></Field>
      <Field label="Events"><div className="hstack wrap" style={{ gap: 6 }}>{live.functions.map(fn => <button key={fn.id} type="button" className="chip press" aria-pressed={f.functions.includes(fn.id)} onClick={() => toggleFn(fn.id)} style={f.functions.includes(fn.id) ? { background: 'var(--rose)', color: '#fff' } : undefined}>{fn.name}</button>)}</div></Field>
      <Field label="Next step"><input className="field" value={f.nextStep} onChange={e => p({ nextStep: e.target.value })} /></Field>
      <Field label="Notes"><textarea className="field" value={f.note ?? ''} onChange={e => p({ note: e.target.value || undefined })} /></Field>
    </EditSheet>
  );
}

function VendorDetail({ v, onEdit, onDelete }: { v: M.Vendor; onEdit: () => void; onDelete: () => void }) {
  const { vendors, upsert } = useStore(); const nav = useNavigate(); const due = useDuePayments();
  const sched = due.list.filter(u => (u.vendorId ? u.vendorId === v.id : u.vendor === v.name)); const same = vendors.filter(x => x.category === v.category && x.id !== v.id);
  const bal = (v.quote ?? 0) - (v.paid ?? 0);
  return (
    <div className="stack" data-testid="vendor-info">
      <div><div className="eyebrow">{v.category}</div><h2 className="large-title">{v.name}</h2><div className="hstack" style={{ marginTop: 6 }}>{stars(v.rating)}<span className="grow" /><button className="btn sm tint press" data-testid="vendor-edit" onClick={onEdit}>Edit</button><button className="btn sm red press" data-testid="vendor-delete" onClick={onDelete}>Delete</button></div></div>
      <Segmented value={v.status} onChange={s => upsert('vendors', { ...v, status: s })} testId="vendor-status" options={STATUS.map(s => ({ value: s.k, label: s.label }))} />
      <div className="grid" style={{ gridTemplateColumns: 'repeat(3,1fr)', gap: 8 }}>{[['Quote', v.quote ? M.inr(v.quote) : '–'], ['Paid', v.paid ? M.inr(v.paid) : '₹0'], ['Balance', v.quote ? M.inr(bal) : '–']].map(([l, n]) => <div key={l} className="card" style={{ padding: 12 }}><div className="tiny">{l}</div><div className="num" style={{ fontSize: 17 }}>{n}</div></div>)}</div>
      <Group>
        {v.contact && <Row><User size={16} color="var(--ink2)" /><span className="grow">{v.contact}</span></Row>}{v.phone && <Row><Phone size={16} color="var(--ink2)" /><span className="grow">{v.phone}</span></Row>}{v.instagram && <Row><Instagram size={16} color="var(--ink2)" /><span className="grow link">{v.instagram}</span></Row>}
        <Row><span className="grow">Next step</span><span className="sub">{v.nextStep}</span></Row>
      </Group>
      {(v.inclusions || v.deliverables) && <Group>{v.inclusions && <Row><span className="grow">Inclusions</span><span className="sub" style={{ textAlign: 'right', maxWidth: '60%' }}>{v.inclusions}</span></Row>}{v.deliverables && <Row><span className="grow">Deliverables</span><span className="sub" style={{ textAlign: 'right', maxWidth: '60%' }}>{v.deliverables}</span></Row>}</Group>}
      {v.note && <div className="card" style={{ padding: 14 }}>{v.note}</div>}
      <div><GroupTitle>Payment schedule (linked to Budget)</GroupTitle><Group>{sched.length ? sched.map(u => <Row key={u.id}><div className="grow"><div className="t">{u.instalment}</div><div className="s">Due {M.fmtDate(u.due)}</div></div><b>{M.inr(u.amount)}</b></Row>) : <Row><span className="sub">No instalments scheduled.</span></Row>}{v.quote ? <Row><span className="grow">Paid so far</span><div style={{ width: 120 }} className="bar"><i style={{ width: pctOf(v.paid ?? 0, v.quote) + '%', background: 'var(--sage)' }} /></div></Row> : null}</Group></div>
      <div><GroupTitle>Linked events</GroupTitle><div className="hstack wrap">{v.functions.length ? v.functions.map(f => <button key={f} className="chip press" onClick={() => nav('/events/' + f)}>{fnName(f)}</button>) : <span className="sub">Not linked yet.</span>}</div></div>
      {same.length > 0 && <div><GroupTitle>Other {v.category.toLowerCase()} options</GroupTitle><Group>{same.map(x => <Row key={x.id} onClick={() => nav('/vendors/' + x.id)}><div className="grow"><div className="t">{x.name}</div><div className="s">{x.nextStep}</div></div><b className="num" style={{ fontSize: 15 }}>{x.quote ? M.lakh(x.quote) : '–'}</b></Row>)}</Group></div>}
    </div>
  );
}
