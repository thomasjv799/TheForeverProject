import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion, useScroll, useSpring, useReducedMotion } from 'motion/react';
import { DndContext, PointerSensor, KeyboardSensor, useSensor, useSensors, useDraggable, useDroppable, DragOverlay, closestCorners } from '@dnd-kit/core';
import type { DragEndEvent } from '@dnd-kit/core';
import { Heart, HelpCircle, ThumbsDown, Lock, Plus, Plane, Check, EyeOff, GripVertical, ChevronLeft, ChevronRight, Paperclip, ExternalLink, ThumbsUp, Pencil, Trash2, X, RotateCcw, ShoppingBag, ImagePlus } from 'lucide-react';
import { shoppingStages, onThisDay, todayISO, workspace, inr, fmtDate, fmtShort, member, daysUntil } from '@mock';
import type { ShoppingItem, ShoppingStage, Decision, Memory, ResearchItem, MemberId, InspoImage, Board } from '@mock';
import { journeyPhotoTints } from '../data/extra';
import { usesApi } from '../data/source';
import { useStore, uid } from '../store';
import { useCouple, Partner } from '../people';
import { Page, PageHead, Chip, Bar, Seg, Avatar, Avatars, CheckBox, Modal, Drawer, Field, ScrollHeading, InView, Parallax, Empty, Tabs, Arch, Lily, useSaving } from '../components/ui';
import { Confirm, ImageField, FileField, Toggle2, RowActions } from '../components/forms';
import { useFunctions } from '../components/shared';
import { dayMonth, rupees, NOT_RUPEES, webLink, NOT_A_LINK } from '../lib';
import { memoryDate, NOT_MEMORY_DATE } from '@data/journeyApi';

const ME: MemberId = 'thomas';
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/* ================= Shopping ================= */
const LISTS = ['Outfits', 'Jewellery', 'Gifts', 'Church & ceremony', 'Return gifts'] as const;
const stageIdx = (s: ShoppingStage) => shoppingStages.findIndex(x => x.id === s);
const stageLabel = (s: ShoppingStage) => shoppingStages.find(x => x.id === s)!.label;
const blankItem = (forMember: MemberId): ShoppingItem => ({ id: uid('s'), title: '', list: 'Outfits', forMember, price: 0, stage: 'idea', tint: '#F4EFE6' });

function ShopCard({ it, onEdit, onDelete, onMove, drag }: { it: ShoppingItem; onEdit: () => void; onDelete: () => void; onMove: (s: ShoppingStage) => void; drag?: React.ReactNode }) {
  const f = useFunctions().find(x => x.id === it.functionId);
  const members = useStore(s => s.members);
  const short = (x: string) => members.find(m => m.id === x)?.short;
  const i = stageIdx(it.stage);
  const retIn = it.rental ? daysUntil(it.rental.return) : null;
  return (
    <article className="stack s" style={{ padding: '14px 0', borderBottom: '1px solid var(--line)' }} data-testid="shop-card" data-item={it.id} data-stage={it.stage}>
      <div className="hstack" style={{ flexWrap: 'nowrap', alignItems: 'flex-start', gap: 12 }}>
        {drag}
        <div className="photo" style={{ width: 84, height: 84, flex: 'none', background: it.tint, borderRadius: 12 }}>{it.photo && <img src={it.photo} alt={`${it.title} photo`} data-testid="shop-photo" />}</div>
        <div className="grow"><b style={{ fontSize: 17 }}>{it.title}</b>
          <div className="small mute">For {short(it.forMember) ?? (it.forMember === 'both' ? 'Both of us' : it.forMember)}{f ? ` · ${f.name}` : ''} · {it.list}</div>
          <div className="hstack small" style={{ gap: 8, marginTop: 2 }}><span className="num">{inr(it.price)}</span>{it.store && <span className="mute trunc">· {it.store}</span>}</div></div>
        <RowActions name={it.title} onEdit={onEdit} onDelete={onDelete} />
      </div>
      <div className="hstack" style={{ gap: 6 }}>
        {it.hiddenFrom && <Chip tone="plum"><EyeOff size={12} /> Hidden from {short(it.hiddenFrom) ?? 'your partner'}</Chip>}
        {it.trialDate && <Chip>Trial {dayMonth(it.trialDate)}</Chip>}
        {it.pickupDate && <Chip>Pickup {dayMonth(it.pickupDate)}</Chip>}
        {it.receipt && (it.receipt.url ? <a className="chip sage" href={it.receipt.url} target="_blank" rel="noreferrer" data-testid="receipt-chip"><Paperclip size={12} /> {it.receipt.name}</a> : <Chip tone="sage"><Paperclip size={12} /> {it.receipt.name}</Chip>)}
        {it.rental && <Chip tone={retIn !== null && retIn <= 14 && retIn >= 0 ? 'amber' : 'solid'}><span data-testid="rental-chip">Rental · pickup {dayMonth(it.rental.pickup)} · return {dayMonth(it.rental.return)}{it.rental.deposit ? ` · deposit ${inr(it.rental.deposit)}` : ''}</span></Chip>}
      </div>
      <div className="hstack" style={{ gap: 6 }}>
        {i > 0 && <button type="button" className="btn sm ghost" aria-label={`Move ${it.title} back to ${shoppingStages[i - 1].label}`} onClick={() => onMove(shoppingStages[i - 1].id)}><ChevronLeft size={16} /> {shoppingStages[i - 1].label}</button>}
        {i < 3 && <button type="button" className="btn sm" aria-label={`Move ${it.title} to ${shoppingStages[i + 1].label}`} onClick={() => onMove(shoppingStages[i + 1].id)}>{shoppingStages[i + 1].label} <ChevronRight size={16} /></button>}
        {i === 3 && <button type="button" className="btn sm primary" aria-label={`Mark ${it.title} bought`} onClick={() => onMove('ready')}><Check size={15} /> Mark bought</button>}
        {i === 4 && <button type="button" className="btn sm ghost" aria-label={`Move ${it.title} back to Alteration`} onClick={() => onMove('alteration')}><RotateCcw size={14} /> Back to alteration</button>}
      </div>
    </article>
  );
}
function DragCard(props: { it: ShoppingItem; onEdit: () => void; onDelete: () => void; onMove: (s: ShoppingStage) => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({ id: props.it.id });
  return <div ref={setNodeRef} style={{ opacity: isDragging ? 0.4 : 1 }}><ShopCard {...props} drag={<button type="button" ref={setActivatorNodeRef} className="drag-handle" aria-label={`Drag ${props.it.title}`} data-testid={`drag-${props.it.id}`} {...attributes} {...listeners}><GripVertical size={18} /></button>} /></div>;
}
function PipeColumn({ stage, children, count }: { stage: (typeof shoppingStages)[number]; children: React.ReactNode; count: number }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id });
  return <div ref={setNodeRef} className={`pipe-col ${isOver ? 'over' : ''}`} data-testid={`stage-${stage.id}`}><div className="hstack" style={{ justifyContent: 'space-between' }}><b style={{ fontSize: 17 }}>{stage.label}</b><span className="tiny mute">{count}</span></div><div className="tiny mute" style={{ marginBottom: 6 }}>{stage.help}</div>{children}{count === 0 && <div className="small mute" style={{ padding: '18px 0' }}>Nothing here</div>}</div>;
}

export function Shopping() {
  const { shopping, viewer, say, saveShopping, deleteShopping } = useStore();
  const couple = useCouple();
  const [list, setList] = useState<'All' | (typeof LISTS)[number]>('All');
  const [edit, setEdit] = useState<{ it: ShoppingItem; isNew: boolean } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<ShoppingItem | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(KeyboardSensor));
  const inList = shopping.filter(i => list === 'All' || i.list === list);
  const locked = inList.filter(i => i.hiddenFrom === viewer);
  const visible = inList.filter(i => i.hiddenFrom !== viewer);
  const progress = visible.filter(i => i.stage !== 'ready');
  const bought = visible.filter(i => i.stage === 'ready');
  const total = visible.reduce((a, i) => a + i.price, 0);
  const rentals = shopping.filter(i => i.rental && i.hiddenFrom !== viewer && i.stage !== 'ready' || (i.rental && i.stage === 'ready' && daysUntil(i.rental.return) >= 0)).sort((a, b) => a.rental!.return.localeCompare(b.rental!.return));
  const save = (it: ShoppingItem, isNew: boolean, done: string) => saveShopping(it, isNew).then(() => say(done), e => say((e as Error).message));
  const open = (it: ShoppingItem, isNew: boolean) => { setError(''); setEdit({ it, isNew }); };
  // The drawer closes only once the item is saved; a failure keeps what was typed (#45).
  const submit = async () => {
    if (!edit) return;
    if (edit.it.rental && rentalError(edit.it.rental)) { setError('Check the rental dates.'); return; }
    setBusy(true); setError('');
    try {
      await saveShopping({ ...edit.it, title: edit.it.title.trim() || 'New item' }, edit.isNew);
      say(edit.isNew ? 'Item added' : 'Item saved'); setEdit(null);
    } catch (e) { setError(`Couldn't save: ${(e as Error).message}`); } finally { setBusy(false); }
  };
  const move = (it: ShoppingItem, s: ShoppingStage) => { void save({ ...it, stage: s }, false, s === 'ready' ? `${it.title} marked bought` : `${it.title} moved to ${stageLabel(s)}`); };
  const onEnd = (e: DragEndEvent) => { setActive(null); const it = shopping.find(x => x.id === e.active.id); const to = e.over?.id as ShoppingStage | undefined; if (it && to && shoppingStages.some(s => s.id === to) && to !== it.stage && to !== 'ready') move(it, to); };
  const cardProps = (it: ShoppingItem) => ({ it, onEdit: () => open(it, false), onDelete: () => setDel(it), onMove: (s: ShoppingStage) => move(it, s) });
  const activeIt = shopping.find(x => x.id === active);
  return (
    <Page>
      <PageHead title="Shopping" sub="Outfits, jewellery, gifts and church essentials, from first idea through trial and alteration to bought. Drag a card, or use its buttons."><div className="stat" style={{ alignItems: 'flex-end' }}><b style={{ fontSize: 30 }}>{inr(total)}</b><span>in this view</span></div>
        <button className="btn primary" data-testid="add-shop-item" onClick={() => open(blankItem(viewer), true)}><Plus size={15} /> Add item</button></PageHead>
      <div className="hstack">{(['All', ...LISTS] as const).map(l => <Chip key={l} on={list === l} onClick={() => setList(l)}>{l}</Chip>)}</div>

      {rentals.length > 0 && (
        <section data-testid="rentals"><div className="eyebrow">Rentals · upcoming pickups and returns</div>
          <div className="rows">{rentals.map(i => { const d = daysUntil(i.rental!.return); return (
            <div key={i.id} className="row" style={{ minHeight: 52 }}><ShoppingBag size={18} className="mute" /><span className="grow"><b>{i.title}</b> <span className="small mute">· pickup {fmtShort(i.rental!.pickup)}</span></span><Chip tone={d <= 14 && d >= 0 ? 'amber' : 'solid'}>Return {fmtShort(i.rental!.return)} · {d >= 0 ? `in ${d} days` : `${-d} days ago`}</Chip>{i.rental!.deposit ? <span className="small mute">Deposit {inr(i.rental!.deposit)}</span> : null}</div>); })}</div></section>
      )}

      <section data-testid="pipeline">
        <ScrollHeading title="In progress" aside={<span className="small mute">{progress.length} items</span>} />
        <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={e => setActive(String(e.active.id))} onDragEnd={onEnd} onDragCancel={() => setActive(null)}>
          <div className="pipe">
            {shoppingStages.filter(s => s.id !== 'ready').map(s => { const col = progress.filter(i => i.stage === s.id); return (
              <PipeColumn key={s.id} stage={s} count={col.length}>{col.map(i => <DragCard key={i.id} {...cardProps(i)} />)}</PipeColumn>); })}
          </div>
          <DragOverlay>{activeIt ? <div className="kcard-overlay"><b>{activeIt.title}</b><div className="small mute">{inr(activeIt.price)}</div></div> : null}</DragOverlay>
        </DndContext>
        {locked.map(i => <div key={i.id} className="locked" style={{ marginTop: 20 }} data-testid="locked-item"><Lock size={22} /><b>{i.title}</b><span>{Partner(couple)} is keeping this one a surprise. Hidden from you until the wedding.</span></div>)}
      </section>

      <section data-testid="bought-area">
        <ScrollHeading title="Bought / ready" aside={<span className="small mute" data-testid="bought-count">{bought.length} items · {inr(bought.reduce((a, i) => a + i.price, 0))}</span>} />
        <div className="grid2" style={{ gap: '0 56px', marginTop: 8 }}>{bought.map(i => <ShopCard key={i.id} {...cardProps(i)} />)}</div>
        {bought.length === 0 && <Empty title="Nothing bought yet" text="Items you mark as bought land here, away from the work in progress." />}
      </section>

      <Drawer open={!!edit} onClose={() => setEdit(null)} wide title={edit?.isNew ? 'Add an item' : `Edit ${edit?.it.title ?? ''}`} label="Shopping item form"
        foot={edit && <>{error && <p role="alert" className="small rose grow" style={{ margin: 0 }}>{error}</p>}<button type="button" className="btn" onClick={() => setEdit(null)}>Cancel</button><button type="button" className="btn primary" data-testid="save-shop" disabled={busy} onClick={() => void submit()}>{edit.isNew ? 'Add item' : 'Save changes'}</button></>}>
        {edit && <ShopForm it={edit.it} set={it => setEdit({ ...edit, it })} canHide={edit.isNew || !edit.it.createdBy || edit.it.createdBy === viewer} />}
      </Drawer>
      <Confirm open={!!del} title={`Delete ${del?.title}?`} onYes={() => { if (del) { deleteShopping(del.id); say('Item deleted'); } }} onClose={() => setDel(null)} />
    </Page>
  );
}
const rentalError = (r: NonNullable<ShoppingItem['rental']>) =>
  !r.pickup || !r.return ? 'A rental needs a pickup and a return date.' : r.return < r.pickup ? 'The return can’t be before the pickup.' : '';
/** canHide: only who added an item makes it a surprise (docs/access.md). */
function ShopForm({ it, set, canHide }: { it: ShoppingItem; set: (i: ShoppingItem) => void; canHide: boolean }) {
  const p = <K extends keyof ShoppingItem>(k: K, v: ShoppingItem[K]) => set({ ...it, [k]: v });
  const c = useCouple();
  const functions = useFunctions();
  const partners = [c.me, c.partner].flatMap(m => m ? [m] : []);
  return (
    <form className="stack l" onSubmit={e => e.preventDefault()}>
      <ImageField label="Photo" testid="shop-photo-input" value={it.photo} tint={it.tint} onChange={u => p('photo', u)} />
      <div className="grid2" style={{ gap: 16 }}>
        <Field label="Title"><input className="input" aria-label="Item title" value={it.title} onChange={e => p('title', e.target.value)} /></Field>
        <Field label="List"><select className="select" style={{ width: '100%' }} aria-label="List" value={it.list} onChange={e => p('list', e.target.value as ShoppingItem['list'])}>{LISTS.map(l => <option key={l}>{l}</option>)}</select></Field>
        <Field label="For whom"><select className="select" style={{ width: '100%' }} aria-label="For whom" value={it.forMember} onChange={e => p('forMember', e.target.value)}>{partners.map(m => <option key={m.id} value={m.id}>{m.short}</option>)}<option value="both">Both of us</option><option value="Guests">Guests</option></select></Field>
        <Field label="Event"><select className="select" style={{ width: '100%' }} aria-label="Event" value={it.functionId ?? ''} onChange={e => p('functionId', e.target.value || undefined)}><option value="">No event</option>{functions.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>
        <Field label="Store"><input className="input" aria-label="Store" value={it.store ?? ''} onChange={e => p('store', e.target.value)} /></Field>
        <Field label="Price (₹)"><input className="input" inputMode="numeric" aria-label="Price" value={it.price || ''} onChange={e => p('price', Number(e.target.value.replace(/\D/g, '')) || 0)} /></Field>
        <Field label="Stage"><select className="select" style={{ width: '100%' }} aria-label="Stage" value={it.stage} onChange={e => p('stage', e.target.value as ShoppingStage)}>{shoppingStages.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></Field>
        <Field label="Trial date"><input className="input" type="date" aria-label="Trial date" value={it.trialDate ?? ''} onChange={e => p('trialDate', e.target.value || undefined)} /></Field>
        <Field label="Pickup date"><input className="input" type="date" aria-label="Pickup date" value={it.pickupDate ?? ''} onChange={e => p('pickupDate', e.target.value || undefined)} /></Field>
      </div>
      <FileField label="Receipt" testid="shop-receipt-input" value={it.receipt ? { name: it.receipt.name, url: it.receipt.url } : undefined} onChange={v => p('receipt', v ? { ...it.receipt, name: v.name, url: v.url } : undefined)} />
      <div className="stack">
        <span className="tiny mute" style={{ fontWeight: 500 }}>Buying or renting?</span>
        <Toggle2 label="Rental" value={it.rental ? 'rent' : 'buy'} onChange={v => p('rental', v === 'rent' ? { pickup: todayISO(), return: todayISO() } : undefined)} options={[{ id: 'buy', label: 'Buying' }, { id: 'rent', label: 'Rental' }]} />
        {it.rental && (
          <div className="grid3" style={{ gap: 12 }}>
            <Field label="Rental pickup"><input className="input" type="date" aria-label="Rental pickup date" value={it.rental.pickup} onChange={e => p('rental', { ...it.rental!, pickup: e.target.value })} /></Field>
            <Field label="Return date" error={rentalError(it.rental)}><input className="input" type="date" aria-label="Rental return date" value={it.rental.return} onChange={e => p('rental', { ...it.rental!, return: e.target.value })} /></Field>
            <Field label="Deposit (₹)"><input className="input" inputMode="numeric" aria-label="Rental deposit" value={it.rental.deposit ?? ''} onChange={e => p('rental', { ...it.rental!, deposit: Number(e.target.value.replace(/\D/g, '')) || undefined })} /></Field>
          </div>
        )}
      </div>
      {canHide && c.partner && <label className="hstack" style={{ cursor: 'pointer', minHeight: 44 }}><input type="checkbox" style={{ width: 22, height: 22 }} checked={!!c.partner && it.hiddenFrom === c.partner.id} onChange={e => p('hiddenFrom', e.target.checked ? c.partner?.id : undefined)} aria-label={`Surprise: hide from ${c.partnerName}`} /> Surprise: hide this item from {c.partnerName}</label>}
    </form>
  );
}

/* ================= Inspiration ================= */
type Img = InspoImage & { photo?: string };
const rIcon = { heart: Heart, maybe: HelpCircle, no: ThumbsDown } as const;
export function Inspiration() {
  const { reactions, viewer, boards, say } = useStore();
  const functions = useFunctions();
  const [addImg, setAddImg] = useState<{ board: string; caption: string; photo?: string } | null>(null);
  const [newBoard, setNewBoard] = useState<{ title: string; functionId: string; secret: boolean } | null>(null);
  const [del, setDel] = useState<{ kind: 'board' | 'img'; board: string; id: string; name: string } | null>(null);
  const react = (id: string, v: 'heart' | 'maybe' | 'no') => useStore.setState(s => ({ reactions: { ...s.reactions, [id]: { ...s.reactions[id], [viewer]: s.reactions[id]?.[viewer] === v ? undefined : v } } }));
  const other: MemberId = viewer === 'thomas' ? 'helena' : 'thomas';
  const setBoards = (f: (b: Board[]) => Board[]) => useStore.setState(s => ({ boards: f(s.boards) }));
  return (
    <Page>
      <PageHead title="Inspiration" sub="Boards for each function. React with a heart, a maybe or a no; images you both love get pinned to the event."><Seg value={viewer} onChange={v => useStore.setState({ viewer: v })} label="Viewing as" options={[{ id: 'thomas', label: 'Viewing as Thomas' }, { id: 'helena', label: 'Viewing as Helena' }]} />
        <button className="btn primary" onClick={() => setNewBoard({ title: '', functionId: '', secret: false })}><Plus size={15} /> New board</button></PageHead>
      {boards.map(b => {
        const locked = b.hiddenFrom === viewer;
        return (
          <section key={b.id} data-testid={`board-${b.id}`}>
            <ScrollHeading title={<span>{b.title}</span>} aside={<span className="hstack">{b.hiddenFrom ? <Chip tone="plum"><Lock size={12} /> Hidden from {member(b.hiddenFrom)?.short}</Chip> : <Chip>{b.functionId ? functions.find(f => f.id === b.functionId)?.name : 'General'}</Chip>}
              {!locked && <button className="btn sm" onClick={() => setAddImg({ board: b.id, caption: '' })}><Plus size={15} /> Add image</button>}<RowActions name={`board ${b.title}`} onDelete={() => setDel({ kind: 'board', board: b.id, id: b.id, name: b.title })} /></span>} />
            {locked ? (
              <div className="locked" data-testid="locked-board"><Lock size={22} /><b>Outfit reveal</b><span>Helena is keeping this board a surprise until {fmtDate(b.hiddenUntil ?? workspace.weddingDate)}.</span></div>
            ) : b.images.length === 0 ? <Empty title="A private board, still empty" text="Pin outfit ideas here. They stay hidden from your partner until the reveal." action={<button className="btn sm" onClick={() => setAddImg({ board: b.id, caption: '' })}>Add an image</button>} /> : (
              <div className="masonry" style={{ marginTop: 12 }}>
                {b.images.map(im => { const r = reactions[im.id] ?? {}; const photo = (im as Img).photo; return (
                  <figure key={im.id} style={{ margin: 0 }} className="stack s">
                    <div className="photo hatch" style={{ background: im.tint, aspectRatio: String(im.ratio) }}>{photo && <img src={photo} alt={im.caption} />}</div>
                    <figcaption className="hstack" style={{ justifyContent: 'space-between' }}><span className="small">{im.caption}</span>
                      <span className="hstack" style={{ gap: 2 }}>{(['heart', 'maybe', 'no'] as const).map(k => { const I = rIcon[k]; const on = r[viewer] === k; return <button key={k} className="icon-btn sm" style={{ borderRadius: 10, background: on ? 'var(--rose-soft)' : 'var(--surface)', color: on ? 'var(--rose)' : 'var(--mute)' }} aria-label={`${k} ${im.caption}`} aria-pressed={on} onClick={() => react(im.id, k)}><I size={16} fill={on && k === 'heart' ? 'currentColor' : 'none'} /></button>; })}
                        <button className="icon-btn sm bare" aria-label={`Remove image ${im.caption}`} onClick={() => setDel({ kind: 'img', board: b.id, id: im.id, name: im.caption })}><X size={16} /></button></span></figcaption>
                    <div className="tiny mute">{member(other)?.short}: {r[other] ?? 'no reaction yet'}</div>
                  </figure>); })}
              </div>
            )}
          </section>
        );
      })}
      <Modal open={!!addImg} onClose={() => setAddImg(null)} title="Add an image" foot={<><button className="btn" onClick={() => setAddImg(null)}>Cancel</button><button className="btn primary" onClick={() => { if (!addImg) return; const im: Img = { id: uid('m'), caption: addImg.caption.trim() || 'Untitled', tint: journeyPhotoTints[Math.floor(Math.random() * 5)], ratio: 1.2, reactions: {}, photo: addImg.photo }; setBoards(bs => bs.map(b => b.id === addImg.board ? { ...b, images: [...b.images, im] } : b)); say('Image added'); setAddImg(null); }}>Add</button></>}>
        {addImg && <><ImageField label="Image" value={addImg.photo} onChange={u => setAddImg({ ...addImg, photo: u })} /><Field label="Caption"><input className="input" aria-label="Caption" value={addImg.caption} onChange={e => setAddImg({ ...addImg, caption: e.target.value })} /></Field></>}
      </Modal>
      <Modal open={!!newBoard} onClose={() => setNewBoard(null)} title="New board" foot={<><button className="btn" onClick={() => setNewBoard(null)}>Cancel</button><button className="btn primary" onClick={() => { if (!newBoard) return; setBoards(bs => [...bs, { id: uid('b'), title: newBoard.title.trim() || 'New board', functionId: newBoard.functionId || undefined, owner: 'both', hiddenFrom: newBoard.secret ? 'helena' : undefined, images: [] }]); say('Board added'); setNewBoard(null); }}>Create</button></>}>
        {newBoard && <><Field label="Title"><input className="input" aria-label="Board title" value={newBoard.title} onChange={e => setNewBoard({ ...newBoard, title: e.target.value })} /></Field><Field label="Event"><select className="select" style={{ width: '100%' }} aria-label="Board event" value={newBoard.functionId} onChange={e => setNewBoard({ ...newBoard, functionId: e.target.value })}><option value="">General</option>{functions.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>
          <label className="hstack" style={{ cursor: 'pointer', minHeight: 44 }}><input type="checkbox" style={{ width: 22, height: 22 }} checked={newBoard.secret} onChange={e => setNewBoard({ ...newBoard, secret: e.target.checked })} /> Keep it a surprise from Helena</label></>}
      </Modal>
      <Confirm open={!!del} title={`Delete “${del?.name}”?`} onYes={() => { if (!del) return; if (del.kind === 'board') setBoards(bs => bs.filter(b => b.id !== del.id)); else setBoards(bs => bs.map(b => b.id === del.board ? { ...b, images: b.images.filter(i => i.id !== del.id) } : b)); say('Deleted'); }} onClose={() => setDel(null)} />
    </Page>
  );
}

/* ================= Our Journey ================= */
const blankMemory = (): Memory => ({ id: uid('mm'), date: '', place: '', title: '', story: '', tint: journeyPhotoTints[Math.floor(Math.random() * 5)] });
export function Journey() {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start 70%', 'end 60%'] });
  const prog = useSpring(scrollYProgress, { stiffness: 120, damping: 24 });
  const { memories, saveMemory, deleteMemory, say } = useStore();
  const [edit, setEdit] = useState<{ m: Memory; isNew: boolean; tried?: boolean } | null>(null);
  const [busy, run] = useSaving();
  // Mock mode fills these in instead.
  const noTitle = usesApi && !edit?.m.title.trim(), badDate = usesApi && !memoryDate(edit?.m.date ?? '');
  const [del, setDel] = useState<Memory | null>(null);
  const days = Math.round((new Date(2026, 11, 8).getTime() - new Date(2022, 2, 12).getTime()) / 864e5);
  return (
    <div>
      <div className="page" style={{ gap: 56 }}>
        <div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '24px 0 8px' }}>
          <Lily size={44} />
          <div className="eyebrow">Our Journey</div>
          {/* The API doesn't know when a couple met, so api mode counts what they've saved instead (#46). */}
          <h1 className="display" style={{ fontSize: 'clamp(44px, 8vw, 88px)' }}>{!usesApi ? <>{days.toLocaleString('en-IN')} days <span className="gold">together</span></> : memories.length ? <>{memories.length} {memories.length === 1 ? 'memory' : 'memories'} <span className="gold">so far</span></> : <>Your story <span className="gold">so far</span></>}</h1>
          <p className="mute" style={{ maxWidth: 560, fontSize: 18 }}>{!usesApi ? 'From a spilled coffee in Fort Kochi to a Wedding Mass in Poonthoppu. Scroll slowly.' : memories.length ? `The first is from ${memories[0].date}. Scroll slowly.` : 'The moments that brought you here, oldest first.'}</p>
          <button className="btn primary" data-testid="add-memory" onClick={() => setEdit({ m: blankMemory(), isNew: true })}><Plus size={15} /> Add memory</button>
        </div>
        <div ref={ref} className="journey" data-testid="journey">
          <motion.div aria-hidden style={{ position: 'absolute', left: '50%', top: 0, bottom: 0, width: 2, background: 'var(--kasavu)', scaleY: reduce ? 1 : prog, transformOrigin: 'top', zIndex: 1 }} />
          {memories.map((m, i) => (
            <div key={m.id} className={`j-item ${i % 2 ? 'flip' : ''}`} data-testid="memory">
              <InView className="j-text"><div className="stack" style={{ justifyContent: 'center', height: '100%', textAlign: i % 2 ? 'left' : 'right', alignItems: i % 2 ? 'flex-start' : 'flex-end' }}><div className="eyebrow">{[m.date, m.place].filter(Boolean).join(' · ')}</div><h2 className="display" style={{ fontSize: 42 }}>{m.title}</h2><p className="mute" style={{ maxWidth: 420, lineHeight: 1.65, fontSize: 17 }}>{m.story}</p><RowActions name={m.title} onEdit={() => setEdit({ m, isNew: false })} onDelete={() => setDel(m)} /></div></InView>
              <InView className="j-photo" delay={0.1}><Parallax speed={30} className="photo" style={{ aspectRatio: '4/3', borderRadius: 16 }}><div style={{ width: '100%', height: '100%', background: m.tint, display: 'grid', placeItems: 'center', position: 'relative' }}>{m.photo ? <img src={m.photo} alt={m.title} data-testid="memory-photo" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} /> : <span className="small mute">No photo yet</span>}</div></Parallax></InView>
            </div>
          ))}
          {memories.length === 0 && <Empty title="No memories yet" text="Add the first one: where you met, your first trip." />}
        </div>
        {!usesApi && <InView><div className="panel" style={{ maxWidth: 600, margin: '0 auto', textAlign: 'center' }}><div className="eyebrow">On this day · {onThisDay.year}</div><p className="display" style={{ fontSize: 26, marginTop: 8 }}>{onThisDay.text}</p></div></InView>}
        <InView><div className="stack" style={{ alignItems: 'center', textAlign: 'center', padding: '24px 0' }}><Arch size={44} /><div className="eyebrow">Next chapter</div><NextChapter /></div></InView>
      </div>
      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.isNew ? 'Add a memory' : 'Edit memory'} label="Memory form"
        foot={edit && <><button className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn primary" data-testid="save-memory" disabled={busy} onClick={() => void run(async () => { if (noTitle || badDate) { setEdit({ ...edit, tried: true }); return; } try { await saveMemory(usesApi ? { ...edit.m, title: edit.m.title.trim() } : { ...edit.m, title: edit.m.title.trim() || 'A new memory', place: edit.m.place || 'Alappuzha', date: edit.m.date || 'Dec 2026' }, edit.isNew); say(edit.isNew ? 'Memory added' : 'Memory saved'); setEdit(null); } catch (e) { say((e as Error).message); } })}>Save memory</button></>}>
        {edit && <>
          <ImageField label="Photo" testid="memory-photo-input" value={edit.m.photo} tint={edit.m.tint} onChange={u => setEdit({ ...edit, m: { ...edit.m, photo: u } })} />
          <Field label="Title" error={edit.tried && noTitle && 'Give the memory a title.'}><input className="input" aria-label="Memory title" value={edit.m.title} onChange={e => setEdit({ ...edit, m: { ...edit.m, title: e.target.value } })} /></Field>
          <div className="grid2" style={{ gap: 12 }}><Field label="When" error={edit.tried && badDate && NOT_MEMORY_DATE}><input className="input" aria-label="When" placeholder="e.g. Mar 2022" value={edit.m.date} onChange={e => setEdit({ ...edit, m: { ...edit.m, date: e.target.value } })} /></Field><Field label="Place"><input className="input" aria-label="Place" value={edit.m.place} onChange={e => setEdit({ ...edit, m: { ...edit.m, place: e.target.value } })} /></Field></div>
          <Field label="The story"><textarea className="textarea" aria-label="The story" value={edit.m.story} onChange={e => setEdit({ ...edit, m: { ...edit.m, story: e.target.value } })} /></Field>
        </>}
      </Drawer>
      <Confirm open={!!del} title={`Delete “${del?.title}”?`} onYes={() => { if (del) { deleteMemory(del.id); say('Memory deleted'); } }} onClose={() => setDel(null)} />
    </div>
  );
}

/* ================= Honeymoon ================= */
const KINDS: ResearchItem['kind'][] = ['destination', 'stay', 'activity', 'flight', 'other'];
const RSTATUS: ResearchItem['status'][] = ['idea', 'shortlisted', 'booked', 'dropped'];
const blankResearch = (): ResearchItem => ({ id: uid('rs'), title: '', kind: 'destination', notes: '', status: 'idea', votes: {} });
const score = (r: ResearchItem) => Object.values(r.votes).reduce((a, v) => a + (v === 'up' ? 1 : v === 'down' ? -1 : 0), 0);
const endsFirst = (p: { from: string; to: string }) => !!p.from && !!p.to && p.to < p.from;
const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

export function Honeymoon() {
  const { trip, patchTrip, upsertResearch, removeResearch, vote, saveDay, deleteDay, addPacking, togglePacking, removePacking, addTripDoc, toggleTripDoc, attachTripDoc, removeTripDoc, say } = useStore();
  const [kind, setKind] = useState<'all' | ResearchItem['kind']>('all');
  const [edit, setEdit] = useState<{ r: ResearchItem; isNew: boolean; tried?: boolean } | null>(null);
  const [busy, run] = useSaving();
  const [delR, setDelR] = useState<ResearchItem | null>(null);
  const [decide, setDecide] = useState<{ pick: string; custom: string } | null>(null);
  const [day, setDay] = useState<{ d: Trip['days'][number]; text: string; isNew: boolean; tried?: boolean } | null>(null);
  const [delDay, setDelDay] = useState<Trip['days'][number] | null>(null);
  const [tab, setTab] = useState<'mine' | 'partner' | 'shared'>('mine');
  const [newPack, setNewPack] = useState(''); const [newDoc, setNewDoc] = useState('');
  const [plan, setPlan] = useState<{ from: string; to: string; budget: string; tried?: boolean } | null>(null);
  // Who votes: the signed-in partner and the other one (api mode), else the wireframe's couple.
  const viewer = useStore(s => s.viewer);
  const me = trip.voters?.me ?? (usesApi ? viewer : ME);
  const partner = trip.voters || usesApi ? trip.voters?.partner : { id: 'helena' as MemberId, short: 'Helena' };
  const research = trip.research.filter(r => kind === 'all' || r.kind === kind).sort((a, b) => score(b) - score(a));
  const dests = trip.research.filter(r => r.kind === 'destination' && r.status !== 'dropped');
  const days = [...trip.days].sort((a, b) => a.date.localeCompare(b.date));
  const link = webLink(edit?.r.link ?? '');
  const confirmDecide = async () => {
    if (!decide) return;
    const chosen = trip.research.find(r => r.id === decide.pick);
    const name = decide.custom.trim() || chosen?.title; if (!name) { say('Pick a destination or type one'); return; }
    if (!await patchTrip({ destination: name, decided: true })) return;
    if (chosen) void upsertResearch({ ...chosen, status: chosen.status === 'idea' ? 'shortlisted' : chosen.status });
    say(`Destination decided: ${name}`); setDecide(null);
  };
  return (
    <Page>
      <PageHead eyebrow={trip.from && trip.to ? `${fmtDate(trip.from)} to ${fmtDate(trip.to)} · ${daysUntil(trip.from)} days from today` : 'Dates not set yet'} title={trip.decided ? <>{trip.destination} <span className="mute">for two</span></> : <>Where to? <span className="mute">Not decided yet</span></>} sub={trip.decided ? 'Destination decided. Keep researching stays, flights and things to do below.' : 'Collect options, vote on them together, then decide. The day-by-day plan below can start before the destination is final.'}>
        <Chip tone={trip.decided ? 'sage' : 'gold'} ><Plane size={13} /> {trip.decided ? 'Decided' : 'Researching'}</Chip>
        <button className="btn" data-testid="edit-trip-plan" onClick={() => setPlan({ from: trip.from, to: trip.to, budget: trip.budget ? String(trip.budget) : '' })}>Dates and budget</button>
        {trip.decided ? <button className="btn" onClick={() => patchTrip({ decided: false, destination: '' })}>Reopen decision</button> : <button className="btn primary" data-testid="decide-destination" onClick={() => setDecide({ pick: dests[0]?.id ?? '', custom: '' })}><Check size={15} /> Decide destination</button>}
      </PageHead>
      <div className="hstack" style={{ gap: 24 }}><div className="stat"><b>{inr(trip.booked)}</b><span>booked of {inr(trip.budget)} budget</span></div><div className="grow" style={{ minWidth: 220 }}><Bar pct={trip.budget ? (trip.booked / trip.budget) * 100 : 0} tone="sage" /></div></div>

      <section data-testid="research-board">
        <ScrollHeading title="Research board" aside={<button className="btn sm" data-testid="add-research" onClick={() => setEdit({ r: blankResearch(), isNew: true })}><Plus size={15} /> Add idea</button>} />
        <div className="hstack" style={{ margin: '14px 0' }}>{(['all', ...KINDS] as const).map(k => <Chip key={k} on={kind === k} onClick={() => setKind(k)}>{k === 'all' ? 'All' : cap(k) + (k === 'destination' ? 's' : k === 'stay' ? 's' : k === 'activity' ? ' (activities)' : k === 'flight' ? 's' : '')}</Chip>)}</div>
        <div className="grid2" style={{ gap: '0 56px' }}>
          {research.map(r => (
            <article key={r.id} className="stack s" style={{ padding: '16px 0', borderBottom: '1px solid var(--line)', opacity: r.status === 'dropped' ? 0.55 : 1 }} data-testid="research-item" data-item={r.id}>
              <div className="hstack" style={{ justifyContent: 'space-between', flexWrap: 'nowrap', alignItems: 'flex-start' }}>
                <div className="grow"><div className="hstack" style={{ gap: 8 }}><Chip tone="plum">{cap(r.kind)}</Chip><Chip tone={r.status === 'booked' ? 'sage' : r.status === 'shortlisted' ? 'gold' : r.status === 'dropped' ? 'rose' : ''}>{cap(r.status)}</Chip></div>
                  <b style={{ fontSize: 19, display: 'block', marginTop: 6 }}>{r.title}</b></div>
                <RowActions name={r.title} onEdit={() => setEdit({ r, isNew: false })} onDelete={() => setDelR(r)} />
              </div>
              {r.notes && <p className="small mute">{r.notes}</p>}
              <div className="hstack small" style={{ gap: 12 }}>{r.price ? <b className="num">{inr(r.price)}</b> : null}{r.link && <a href={r.link} target="_blank" rel="noreferrer" className="accent" data-testid="research-link" style={{ textDecoration: 'underline' }}><ExternalLink size={14} style={{ verticalAlign: -2 }} /> {hostOf(r.link)}</a>}</div>
              <div className="hstack" style={{ justifyContent: 'space-between' }}>
                <div className="hstack" style={{ gap: 14 }} aria-label={`Votes for ${r.title}`}>
                  {[me, ...(partner ? [partner.id] : [])].map(m => { const v = r.votes[m]; const mine = m === me; return (
                    <span key={m} className="hstack" style={{ gap: 4 }}><Avatar id={m} size="sm" />
                      {mine ? <>
                        <button type="button" className="icon-btn sm" style={v === 'up' ? { background: 'var(--sage-soft)', color: 'var(--sage)' } : undefined} aria-pressed={v === 'up'} aria-label={`Vote up ${r.title}`} data-testid={`up-${r.id}`} onClick={() => vote(r.id, m, 'up')}><ThumbsUp size={16} /></button>
                        <button type="button" className="icon-btn sm" style={v === 'down' ? { background: 'var(--rose-soft)', color: 'var(--rose)' } : undefined} aria-pressed={v === 'down'} aria-label={`Vote down ${r.title}`} data-testid={`down-${r.id}`} onClick={() => vote(r.id, m, 'down')}><ThumbsDown size={16} /></button></>
                        : <span className="small" style={{ minWidth: 70 }} aria-label={`${partner?.short ?? 'Partner'} voted ${v ?? 'nothing yet'}`}>{v === 'up' ? <><ThumbsUp size={15} className="sage" style={{ verticalAlign: -2 }} /> up</> : v === 'down' ? <><ThumbsDown size={15} className="rose" style={{ verticalAlign: -2 }} /> down</> : <span className="mute">no vote</span>}</span>}
                    </span>); })}
                  <b className="num" data-testid={`score-${r.id}`} title="Net votes">{score(r) > 0 ? `+${score(r)}` : score(r)}</b>
                </div>
                {r.kind === 'destination' && !trip.decided && r.status !== 'dropped' && <button type="button" className="btn sm" onClick={() => setDecide({ pick: r.id, custom: '' })}>Choose this</button>}
              </div>
            </article>
          ))}
        </div>
        {research.length === 0 && <Empty title="Nothing here yet" text="Add a destination, a stay, a flight or an idea, then vote on them together." action={<button className="btn sm" onClick={() => setEdit({ r: blankResearch(), isNew: true })}>Add an idea</button>} />}
      </section>

      <section data-testid="day-plan">
        <ScrollHeading title="Day by day" aside={<button className="btn sm" data-testid="add-day" onClick={() => setDay({ d: { id: uid('td'), date: trip.from, title: '', items: [] }, text: '', isNew: true })}><Plus size={15} /> Add day</button>} />
        <div className="rows">{days.map((d, i) => (
          <div key={d.id} className="row" style={{ alignItems: 'flex-start' }} data-testid="trip-day">
            <div style={{ width: 120 }}><div className="eyebrow">Day {i + 1}</div><div className="small mute">{fmtShort(d.date)}</div></div>
            <div className="grow"><b style={{ fontSize: 17 }}>{d.title || 'Untitled day'}</b>{d.items.map((it, k) => <div key={k} className="hstack small mute" style={{ gap: 6, flexWrap: 'nowrap' }}><span className="grow">· {it}</span><button type="button" className="icon-btn sm bare" aria-label={`Remove ${it}`} onClick={() => saveDay({ ...d, items: d.items.filter((_, j) => j !== k) })}><X size={14} /></button></div>)}
              <form className="hstack" style={{ marginTop: 6, flexWrap: 'nowrap' }} onSubmit={e => { e.preventDefault(); const inp = e.currentTarget.elements.namedItem('item') as HTMLInputElement; const text = inp.value.trim(); if (text) void run(async () => { if (await saveDay({ ...d, items: [...d.items, text] }) && inp.value.trim() === text) inp.value = ''; }); }}><input name="item" className="input" style={{ minHeight: 40 }} aria-label={`Add a plan item to ${d.title || 'day'}`} placeholder="Add something to do" /><button className="btn sm" type="submit">Add</button></form></div>
            <RowActions name={`day ${i + 1}`} onEdit={() => setDay({ d, text: d.items.join('\n'), isNew: false })} onDelete={() => setDelDay(d)} />
          </div>))}
          {days.length === 0 && <Empty title="No days planned" text="Start with the travel day." />}</div>
      </section>

      <section className="grid2" style={{ gap: 56 }}>
        <div><ScrollHeading title="Packing" />
          <Tabs value={tab} onChange={setTab} options={[{ id: 'mine', label: 'Mine' }, { id: 'partner', label: `${partner?.short ?? 'Partner'}'s` }, { id: 'shared', label: 'Shared' }]} />
          {tab === 'partner' && trip.partnerPacked
            ? <p className="mute" data-testid="partner-packing" style={{ padding: '16px 0' }}>{trip.partnerPacked.total ? `${trip.partnerPacked.packed}/${trip.partnerPacked.total} packed` : 'Nothing on their list yet'}. Their list is theirs to see.</p>
            : <><div className="rows" data-testid="packing-list">{trip.packing[tab].map((p, i) => <div key={(p.id ?? p.item) + i} className="row" style={{ minHeight: 52 }}><CheckBox on={p.packed} onChange={() => togglePacking(tab, i)} label={p.item} /><span className="grow" style={{ textDecoration: p.packed ? 'line-through' : 'none' }}>{p.item}</span><button className="icon-btn sm bare" aria-label={`Remove ${p.item}`} onClick={() => removePacking(tab, i)}><X size={16} /></button></div>)}</div>
          {!(usesApi && tab === 'partner') && <form className="hstack" style={{ marginTop: 10, flexWrap: 'nowrap' }} onSubmit={e => { e.preventDefault(); const item = newPack.trim(); if (item) void run(async () => { if (await addPacking(tab, item)) setNewPack(v => v.trim() === item ? '' : v); }); }}><input className="input" aria-label="Add a packing item" placeholder="Add an item" value={newPack} onChange={e => setNewPack(e.target.value)} /><button className="btn sm" type="submit"><Plus size={15} /> Add</button></form>}</>}</div>
        <div><ScrollHeading title="Travel documents" />
          <div className="rows" data-testid="trip-documents">{trip.documents.map((d, i) => <div key={(d.id ?? d.name) + i} className="row" style={{ minHeight: 52 }} data-testid="trip-document"><CheckBox on={d.done} onChange={() => toggleTripDoc(i)} label={d.name} /><span className="grow">{d.name}{d.file && <> · <a href={d.file.url} target="_blank" rel="noreferrer" className="accent small" data-testid="trip-document-file" style={{ textDecoration: 'underline' }}>{d.file.name}</a></>}</span>
            <label className="icon-btn sm bare" title="Attach a file" aria-label={`Attach a file to ${d.name}`}><Paperclip size={16} /><input type="file" hidden data-testid="trip-document-attach" onChange={e => { const f = e.target.files?.[0]; if (f) void attachTripDoc(i, f); e.target.value = ''; }} /></label>
            <button className="icon-btn sm bare" aria-label={`Remove ${d.name}`} onClick={() => removeTripDoc(i)}><X size={16} /></button></div>)}</div>
          <form className="hstack" style={{ marginTop: 10, flexWrap: 'nowrap' }} onSubmit={e => { e.preventDefault(); const name = newDoc.trim(); if (name) void run(async () => { if (await addTripDoc(name)) setNewDoc(v => v.trim() === name ? '' : v); }); }}><input className="input" aria-label="Add a travel document" placeholder="Add a document" value={newDoc} onChange={e => setNewDoc(e.target.value)} /><button className="btn sm" type="submit"><Plus size={15} /> Add</button></form></div>
      </section>

      <Drawer open={!!edit} onClose={() => setEdit(null)} title={edit?.isNew ? 'Add to the research board' : 'Edit idea'} label="Research form"
        foot={edit && <><button className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn primary" data-testid="save-research" disabled={busy} onClick={() => void run(async () => { if (link === null) { setEdit({ ...edit, tried: true }); return; } if (await upsertResearch({ ...edit.r, title: edit.r.title.trim() || 'Untitled idea', link: link || undefined })) { say(edit.isNew ? 'Idea added' : 'Idea saved'); setEdit(null); } })}>{edit.isNew ? 'Add idea' : 'Save changes'}</button></>}>
        {edit && <>
          <Field label="Title"><input className="input" aria-label="Idea title" value={edit.r.title} onChange={e => setEdit({ ...edit, r: { ...edit.r, title: e.target.value } })} autoFocus /></Field>
          <div className="grid2" style={{ gap: 12 }}><Field label="Kind"><select className="select" style={{ width: '100%' }} aria-label="Kind" value={edit.r.kind} onChange={e => setEdit({ ...edit, r: { ...edit.r, kind: e.target.value as ResearchItem['kind'] } })}>{KINDS.map(k => <option key={k} value={k}>{cap(k)}</option>)}</select></Field><Field label="Status"><select className="select" style={{ width: '100%' }} aria-label="Idea status" value={edit.r.status} onChange={e => setEdit({ ...edit, r: { ...edit.r, status: e.target.value as ResearchItem['status'] } })}>{RSTATUS.map(k => <option key={k} value={k}>{cap(k)}</option>)}</select></Field></div>
          <Field label="Link" error={edit.tried && link === null && NOT_A_LINK}><input className="input" type="url" aria-label="Link" placeholder="example.com" value={edit.r.link ?? ''} onChange={e => setEdit({ ...edit, r: { ...edit.r, link: e.target.value } })} /></Field>
          <Field label="Price (₹)"><input className="input" inputMode="numeric" aria-label="Idea price" value={edit.r.price ?? ''} onChange={e => setEdit({ ...edit, r: { ...edit.r, price: Number(e.target.value.replace(/\D/g, '')) || undefined } })} /></Field>
          <Field label="Notes"><textarea className="textarea" aria-label="Idea notes" value={edit.r.notes} onChange={e => setEdit({ ...edit, r: { ...edit.r, notes: e.target.value } })} /></Field>
        </>}
      </Drawer>
      <Modal open={!!decide} onClose={() => setDecide(null)} title="Decide the destination" foot={<><button className="btn" onClick={() => setDecide(null)}>Cancel</button><button className="btn primary" data-testid="confirm-decide" disabled={busy} onClick={() => void run(confirmDecide)}>Decide</button></>}>
        {decide && <><Field label="Choose from the research board"><select className="select" style={{ width: '100%' }} aria-label="Destination" value={decide.pick} onChange={e => setDecide({ ...decide, pick: e.target.value })}><option value="">None of these</option>{dests.map(r => <option key={r.id} value={r.id}>{r.title} · {score(r) >= 0 ? '+' : ''}{score(r)} votes</option>)}</select></Field>
          <Field label="Or type another destination"><input className="input" aria-label="Another destination" value={decide.custom} onChange={e => setDecide({ ...decide, custom: e.target.value })} /></Field></>}
      </Modal>
      <Modal open={!!day} onClose={() => setDay(null)} title={day?.isNew ? 'Add a day' : 'Edit day'} foot={<><button className="btn" onClick={() => setDay(null)}>Cancel</button><button className="btn primary" data-testid="save-day" disabled={busy} onClick={() => void run(async () => { if (!day) return; if (!day.d.date) { setDay({ ...day, tried: true }); return; } const d = { ...day.d, title: day.d.title.trim() || 'Untitled day', items: day.text.split('\n').map(s => s.trim()).filter(Boolean) }; if (await saveDay(d)) { say('Day saved'); setDay(null); } })}>Save</button></>}>
        {day && <><div className="grid2" style={{ gap: 12 }}><Field label="Date" error={day.tried && !day.d.date && 'Pick a date.'}><input className="input" type="date" aria-label="Day date" value={day.d.date} onChange={e => setDay({ ...day, d: { ...day.d, date: e.target.value } })} /></Field><Field label="Title"><input className="input" aria-label="Day title" value={day.d.title} onChange={e => setDay({ ...day, d: { ...day.d, title: e.target.value } })} autoFocus /></Field></div>
          <Field label="Plan (one item per line)"><textarea className="textarea" aria-label="Day items" value={day.text} onChange={e => setDay({ ...day, text: e.target.value })} /></Field></>}
      </Modal>
      <Modal open={!!plan} onClose={() => setPlan(null)} title="Dates and budget" foot={<><button className="btn" onClick={() => setPlan(null)}>Cancel</button><button className="btn primary" data-testid="save-trip-plan" disabled={busy} onClick={() => void run(async () => {
        if (!plan) return;
        const budget = rupees(plan.budget);
        if (endsFirst(plan) || Number.isNaN(budget)) { setPlan({ ...plan, tried: true }); return; }
        if (await patchTrip({ from: plan.from, to: plan.to, budget: budget ?? 0 })) { say('Trip saved'); setPlan(null); }
      })}>Save</button></>}>
        {plan && <><div className="grid2" style={{ gap: 12 }}><Field label="From"><input className="input" type="date" aria-label="Trip from" value={plan.from} onChange={e => setPlan({ ...plan, from: e.target.value })} /></Field><Field label="To" error={plan.tried && endsFirst(plan) && 'The trip can’t end before it starts.'}><input className="input" type="date" aria-label="Trip to" value={plan.to} onChange={e => setPlan({ ...plan, to: e.target.value })} /></Field></div>
          <Field label="Budget (₹)" error={plan.tried && Number.isNaN(rupees(plan.budget)) && NOT_RUPEES}><input className="input" inputMode="numeric" aria-label="Trip budget" value={plan.budget} onChange={e => setPlan({ ...plan, budget: e.target.value })} /></Field></>}
      </Modal>
      <Confirm open={!!delR} title={`Delete “${delR?.title}”?`} onYes={() => { if (delR) { removeResearch(delR.id); say('Idea deleted'); } }} onClose={() => setDelR(null)} />
      <Confirm open={!!delDay} title="Delete this day?" text={delDay?.title} onYes={() => { if (delDay) { deleteDay(delDay.id); say('Day deleted'); } }} onClose={() => setDelDay(null)} />
    </Page>
  );
}
type Trip = import('@mock').Trip;

/* ================= Decisions ================= */
/** Journey's last line: The wedding's date and venue (#33), or a prompt to set the date. */
function NextChapter() {
  const workspace = useStore(s => s.workspace);
  const wedding = useStore(s => s.functions.find(f => f.id === s.workspace.weddingFunctionId));
  return <>
    <h2 className="display" style={{ fontSize: 48 }} data-testid="next-chapter">{workspace.weddingDate ? fmtDate(workspace.weddingDate) : <Link to="/events">Set your wedding date</Link>}</h2>
    {wedding && <div className="mute" style={{ fontSize: 17 }}>{[wedding.name, wedding.venue].filter(Boolean).join(' · ')}</div>}
  </>;
}

const blankDecision = (): Decision => ({ id: uid('dc'), question: '', options: ['', ''], chosen: 0, decidedBy: ['thomas', 'helena'], date: todayISO(), reason: '', linked: '' });
export function Decisions() {
  const { decisions, say, upsert, remove } = useStore();
  const [edit, setEdit] = useState<{ d: Decision; isNew: boolean } | null>(null);
  const [del, setDel] = useState<Decision | null>(null);
  const sorted = [...decisions].sort((a, b) => b.date.localeCompare(a.date));
  const save = () => {
    if (!edit) return;
    const options = edit.d.options.map(o => o.trim()).filter(Boolean);
    const d = { ...edit.d, question: edit.d.question.trim() || 'New decision', options: options.length ? options : ['Option A', 'Option B'] };
    d.chosen = Math.min(d.chosen, d.options.length - 1);
    upsert('decisions', d); say(edit.isNew ? 'Decision logged' : 'Decision saved'); setEdit(null);
  };
  return (
    <Page>
      <PageHead title="Decisions" sub="What we chose, what we passed on, and why. So nobody has to relitigate the caterer in January."><button className="btn primary" data-testid="add-decision" onClick={() => setEdit({ d: blankDecision(), isNew: true })}><Plus size={15} /> Log a decision</button></PageHead>
      <div className="grid2" style={{ gap: 48 }} data-testid="decisions">
        {sorted.map(d => (
          <article key={d.id} className="stack" style={{ borderTop: '1px solid var(--kasavu)', paddingTop: 18 }} data-testid="decision-card">
            <div className="hstack" style={{ justifyContent: 'space-between' }}><div className="eyebrow">{fmtDate(d.date)}</div><RowActions name={d.question} onEdit={() => setEdit({ d, isNew: false })} onDelete={() => setDel(d)} /></div>
            <h2 className="display" style={{ fontSize: 30 }}>{d.question}</h2>
            <div className="hstack">{d.options.map((o, i) => <Chip key={o + i} tone={i === d.chosen ? 'sage' : ''}>{i === d.chosen && <Check size={13} />}{o}</Chip>)}</div>
            <p className="mute">{d.reason}</p>
            <div className="hstack small mute"><Avatars ids={d.decidedBy} /> Decided by {d.decidedBy.map(m => member(m)?.short).join(' & ')}{d.linked && <Chip tone="solid">{d.linked}</Chip>}</div>
          </article>
        ))}
      </div>
      {decisions.length === 0 && <Empty title="No decisions logged" text="Log the first one: the church, the caterer, the guest cut-off." action={<button className="btn sm" onClick={() => setEdit({ d: blankDecision(), isNew: true })}>Log a decision</button>} />}
      <Drawer open={!!edit} onClose={() => setEdit(null)} wide title={edit?.isNew ? 'Log a decision' : 'Edit decision'} label="Decision form"
        foot={edit && <><button className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn primary" data-testid="save-decision" onClick={save}>{edit.isNew ? 'Save decision' : 'Save changes'}</button></>}>
        {edit && <form className="stack l" onSubmit={e => e.preventDefault()}>
          <Field label="Question"><input className="input" aria-label="Question" value={edit.d.question} onChange={e => setEdit({ ...edit, d: { ...edit.d, question: e.target.value } })} autoFocus /></Field>
          <div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Options · pick the one you chose</span>
            {edit.d.options.map((o, i) => (
              <div key={i} className="hstack" style={{ flexWrap: 'nowrap' }}>
                <input type="radio" name="chosen" style={{ width: 22, height: 22 }} aria-label={`Chosen option ${i + 1}`} checked={edit.d.chosen === i} onChange={() => setEdit({ ...edit, d: { ...edit.d, chosen: i } })} />
                <input className="input" aria-label={`Option ${i + 1}`} value={o} onChange={e => setEdit({ ...edit, d: { ...edit.d, options: edit.d.options.map((x, j) => j === i ? e.target.value : x) } })} />
                <button type="button" className="icon-btn sm bare" aria-label={`Remove option ${i + 1}`} disabled={edit.d.options.length <= 2} onClick={() => setEdit({ ...edit, d: { ...edit.d, options: edit.d.options.filter((_, j) => j !== i), chosen: Math.max(0, Math.min(edit.d.chosen, edit.d.options.length - 2)) } })}><X size={16} /></button>
              </div>))}
            <div><button type="button" className="btn sm" onClick={() => setEdit({ ...edit, d: { ...edit.d, options: [...edit.d.options, ''] } })}><Plus size={15} /> Add option</button></div></div>
          <div className="grid2" style={{ gap: 12 }}>
            <div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Decided by</span><div className="hstack">{(['thomas', 'helena'] as MemberId[]).map(m => <Chip key={m} on={edit.d.decidedBy.includes(m)} onClick={() => setEdit({ ...edit, d: { ...edit.d, decidedBy: edit.d.decidedBy.includes(m) ? edit.d.decidedBy.filter(x => x !== m) : [...edit.d.decidedBy, m] } })}>{member(m)?.short}</Chip>)}</div></div>
            <Field label="Date"><input className="input" type="date" aria-label="Decision date" value={edit.d.date} onChange={e => setEdit({ ...edit, d: { ...edit.d, date: e.target.value } })} /></Field>
          </div>
          <Field label="Reason"><textarea className="textarea" aria-label="Reason" value={edit.d.reason} onChange={e => setEdit({ ...edit, d: { ...edit.d, reason: e.target.value } })} /></Field>
          <Field label="Linked item"><input className="input" aria-label="Linked item" placeholder="e.g. Vendor · Grace Caterers" value={edit.d.linked ?? ''} onChange={e => setEdit({ ...edit, d: { ...edit.d, linked: e.target.value } })} /></Field>
        </form>}
      </Drawer>
      <Confirm open={!!del} title={`Delete “${del?.question}”?`} onYes={() => { if (del) { remove('decisions', del.id); say('Decision deleted'); } }} onClose={() => setDel(null)} />
    </Page>
  );
}
