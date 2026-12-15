import { useState } from 'react';
import { motion } from 'motion/react';
import { Heart, HelpCircle, X, Lock, EyeOff, Plus, ChevronRight, Check as CheckIcon, Undo2, Receipt, CalendarClock } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, Field, toast, Empty, VisChip, EditSheet, EditableRow, ImagePicker, useDraft, ChoiceChips, WithContext, Switch } from '../ui';
import { useStore, newId, live } from '../store';
import { Chip, fnName } from '../components';
import { fileToDataUrl, SHOP_LISTS } from '../data/extra';
import { TODAY, daysUntil } from '../data/source';

const STAGES = M.shoppingStages; const stageIdx = (s: M.ShoppingStage) => STAGES.findIndex(x => x.id === s);
const LISTS = ['All', ...SHOP_LISTS] as const;
const blankItem = (): M.ShoppingItem => ({ id: newId('s'), title: '', list: 'Outfits', forMember: 'thomas', price: 0, stage: 'idea', tint: '#E3D9CB' });
const who = (f: string) => M.member(f)?.short ?? (f === 'both' ? 'Both of us' : f);

export function ShoppingPage() {
  const { shopping, upsert, remove } = useStore(); const [list, setList] = useState<(typeof LISTS)[number]>('All'); const [area, setArea] = useState<'progress' | 'bought'>('progress'); const [target, setTarget] = useState<M.ShoppingItem | 'new' | null>(null);
  const items = shopping.filter(s => list === 'All' || s.list === list);
  const progress = items.filter(s => s.stage !== 'ready'); const bought = items.filter(s => s.stage === 'ready');
  const move = (s: M.ShoppingItem, stage: M.ShoppingStage) => { upsert('shopping', { ...s, stage }); toast(`${s.title}: ${STAGES.find(x => x.id === stage)!.label}`); };
  const next = (s: M.ShoppingItem) => move(s, STAGES[Math.min(STAGES.length - 1, stageIdx(s.stage) + 1)].id);
  const prev = (s: M.ShoppingItem) => move(s, STAGES[Math.max(0, stageIdx(s.stage) - 1)].id);
  const del = (id: string) => { remove('shopping', id); setTarget(null); toast('Item deleted'); };
  const rentals = shopping.filter(s => s.rental && daysUntil(s.rental.return) >= 0).sort((a, b) => a.rental!.return.localeCompare(b.rental!.return));
  const Thumb = ({ s, size = 46 }: { s: M.ShoppingItem; size?: number }) => <div className="photo-thumb" style={{ width: size, height: size, borderRadius: 12, flex: 'none', background: s.photo ? undefined : s.tint, backgroundImage: s.photo ? `url(${s.photo})` : undefined }} data-testid={'shop-thumb-' + s.id} />;
  const itemRow = (s: M.ShoppingItem) => {
    if (s.hiddenFrom === M.me) return (
      <Row key={s.id} testId={'shop-' + s.id}><div style={{ width: 46, height: 46, borderRadius: 12, background: 'var(--fill)', display: 'grid', placeItems: 'center', flex: 'none' }}><Lock size={18} color="var(--ink3)" /></div><div className="grow"><div className="t">A surprise from {M.member(s.forMember)?.short ?? 'Helena'}</div><div className="s">Hidden from you until the wedding. Status only: {STAGES.find(x => x.id === s.stage)?.label}.</div></div><span className="chip"><Lock size={11} />Locked</span></Row>);
    const nextLabel = s.stage === 'alteration' ? 'Mark bought' : 'Next';
    return (
      <EditableRow key={s.id} testId={'shop-' + s.id} onEdit={() => setTarget(s)} onDelete={() => del(s.id)}
        leading={s.stage !== 'ready' ? [{ label: nextLabel, icon: <CheckIcon size={20} />, color: 'var(--sage)', run: () => next(s) }] : [{ label: 'Back', icon: <Undo2 size={20} />, color: '#C98A2E', run: () => prev(s) }]}>
        <WithContext menu={[{ label: 'Edit', run: () => setTarget(s) }, ...STAGES.filter(x => x.id !== s.stage).map(x => ({ label: `Move to ${x.label}`, run: () => move(s, x.id) })), { label: 'Delete', run: () => del(s.id), danger: true }]}>
          <div className="row"><Thumb s={s} />
            <div className="grow">
              <div className="t">{s.title}</div>
              <div className="s">For {who(s.forMember)}{s.functionId ? ` · ${fnName(s.functionId)}` : ''}{s.store ? ` · ${s.store}` : ''}</div>
              <div className="hstack wrap" style={{ gap: 5, marginTop: 4 }}>
                {s.hiddenFrom && <span className="chip"><EyeOff size={11} />Hidden from {M.member(s.hiddenFrom)?.short}</span>}
                {s.rental && <Chip tone={daysUntil(s.rental.return) <= 14 && daysUntil(s.rental.return) >= 0 ? 'rose' : 'gold'}><CalendarClock size={11} />Rental · {M.fmtShort(s.rental.pickup).replace(/^\w+ /, '')} to {M.fmtShort(s.rental.return).replace(/^\w+ /, '')}{s.rental.deposit ? ` · deposit ${M.inr(s.rental.deposit)}` : ''}</Chip>}
                {s.trialDate && s.stage !== 'ready' && <Chip>Trial {M.fmtShort(s.trialDate).replace(/^\w+ /, '')}</Chip>}
                {s.pickupDate && s.stage !== 'ready' && <Chip>Pickup {M.fmtShort(s.pickupDate).replace(/^\w+ /, '')}</Chip>}
                {s.receipt && <Chip tone="sage"><Receipt size={11} />{s.receipt.name}</Chip>}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}><div className="num" style={{ fontSize: 15 }}>{M.inr(s.price)}</div>
              {s.stage !== 'ready' ? <button className="btn sm tint press" style={{ marginTop: 6 }} data-testid={(s.stage === 'alteration' ? 'bought-' : 'next-') + s.id} onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); next(s); }}>{nextLabel}<ChevronRight size={13} /></button>
                : <button className="btn sm gray press" style={{ marginTop: 6 }} onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); prev(s); }}>Move back</button>}</div>
          </div>
        </WithContext>
      </EditableRow>);
  };
  return (
    <Page title="Shopping" eyebrow="Our space" testId="shopping-page" right={<button className="btn sm press" data-testid="shop-add" onClick={() => setTarget('new')}><Plus size={14} />Add</button>}>
      {rentals.length > 0 && <div className="card" data-testid="rental-flag" style={{ marginBottom: 14, background: daysUntil(rentals[0].rental!.return) <= 14 ? 'var(--rose-t)' : 'var(--gold-t)' }}><div className="hstack"><CalendarClock size={18} /><div className="grow"><b>Rentals to return</b>{rentals.map(r => <div key={r.id} className="sub">{r.title}: pickup {M.fmtShort(r.rental!.pickup)}, return {M.fmtShort(r.rental!.return)} (in {daysUntil(r.rental!.return)} days){r.rental!.deposit ? `, deposit ${M.inr(r.rental!.deposit)}` : ''}</div>)}</div></div></div>}
      <div className="hstack wrap" style={{ marginBottom: 16, justifyContent: 'space-between' }}>
        <Segmented value={area} onChange={setArea} testId="shop-area" options={[{ value: 'progress', label: `In progress · ${progress.length}` }, { value: 'bought', label: `Bought · ${bought.length}` }]} />
        <Segmented value={list} onChange={setList} testId="shop-lists" options={[...LISTS]} />
      </div>
      {area === 'progress' ? (
        <div data-testid="pipeline">
          {STAGES.filter(st => st.id !== 'ready').map(st => { const xs = progress.filter(s => s.stage === st.id); return (
            <div key={st.id} data-testid={'stage-' + st.id}><GroupTitle right={<span className="tiny">{xs.length} · {M.inr(xs.reduce((a, x) => a + x.price, 0))}</span>}>{st.label} <span className="tiny" style={{ fontWeight: 400 }}>· {st.help}</span></GroupTitle>
              <Group>{xs.length ? xs.map(itemRow) : <Row><span className="sub">Nothing at this stage.</span></Row>}</Group></div>); })}
          <div className="tiny" style={{ textAlign: 'center', marginTop: 12 }}>Swipe right to move on a stage · swipe left to edit or delete · long-press to move anywhere</div>
        </div>
      ) : (
        <div data-testid="bought-area">
          <GroupTitle right={<span className="tiny">{M.inr(bought.reduce((a, x) => a + x.price, 0))} spent</span>}>Bought and ready</GroupTitle>
          <Group>{bought.length ? bought.map(itemRow) : <Row><span className="sub">Nothing bought yet. Items land here when you mark them bought.</span></Row>}</Group>
        </div>)}
      <ItemSheet target={target} onClose={() => setTarget(null)} onSave={s => { upsert('shopping', s, target === 'new'); toast(target === 'new' ? 'Item added' : 'Item updated'); setTarget(null); }} onDelete={del} />
    </Page>
  );
}

function ItemSheet({ target, onClose, onSave, onDelete }: { target: M.ShoppingItem | 'new' | null; onClose: () => void; onSave: (s: M.ShoppingItem) => void; onDelete: (id: string) => void }) {
  const [f, p, isNew] = useDraft(target, blankItem);
  const rental = !!f.rental;
  const pickReceipt = async (file: File) => { const url = file.type.startsWith('image/') ? await fileToDataUrl(file) : undefined; p({ receipt: { name: file.name, url, amount: f.receipt?.amount } }); };
  return (
    <EditSheet open={!!target} onClose={onClose} title={isNew ? 'New item' : 'Edit item'} testId="shop-sheet" size="wide" canSave={!!f.title.trim()} onSave={() => onSave({ ...f, title: f.title.trim() })} onDelete={isNew ? undefined : () => onDelete(f.id)}>
      <Field label="Photo"><ImagePicker testId="shop-photo-input" value={f.photo} height={150} onPick={async file => p({ photo: await fileToDataUrl(file) })} onClear={() => p({ photo: undefined })} /></Field>
      <Field label="Item"><input className="field" data-testid="shop-title" value={f.title} onChange={e => p({ title: e.target.value })} placeholder="e.g. Reception shoes" /></Field>
      <div className="hstack"><div className="grow"><Field label="List"><select className="field" value={f.list} onChange={e => p({ list: e.target.value as M.ShoppingItem['list'] })}>{SHOP_LISTS.map(l => <option key={l}>{l}</option>)}</select></Field></div><div className="grow"><Field label="For"><select className="field" value={f.forMember} onChange={e => p({ forMember: e.target.value })}><option value="thomas">Thomas</option><option value="helena">Helena</option><option value="both">Both of us</option><option value="Guests">Guests</option></select></Field></div></div>
      <div className="hstack"><div className="grow"><Field label="Event"><select className="field" value={f.functionId ?? ''} onChange={e => p({ functionId: e.target.value || undefined })}><option value="">None</option>{live.functions.filter(x => x.guestEvent).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field></div><div className="grow"><Field label="Price (₹)"><input className="field" inputMode="numeric" data-testid="shop-price" value={f.price || ''} onChange={e => p({ price: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></Field></div></div>
      <Field label="Store"><input className="field" data-testid="shop-store" value={f.store ?? ''} onChange={e => p({ store: e.target.value || undefined })} /></Field>
      <Field label="Stage"><ChoiceChips value={f.stage} onChange={v => p({ stage: v })} options={STAGES.map(x => ({ value: x.id, label: x.label }))} /></Field>
      <div className="hstack"><div className="grow"><Field label="Trial date"><input className="field" type="date" value={f.trialDate ?? ''} onChange={e => p({ trialDate: e.target.value || undefined })} /></Field></div><div className="grow"><Field label="Pickup date"><input className="field" type="date" value={f.pickupDate ?? ''} onChange={e => p({ pickupDate: e.target.value || undefined })} /></Field></div></div>
      <Field label="Receipt"><div className="hstack"><label className="btn gray press" style={{ flex: 1, height: 40 }}>{f.receipt ? `Replace (${f.receipt.name})` : 'Attach receipt'}<input type="file" data-testid="shop-receipt-input" accept="image/*,application/pdf" style={{ display: 'none' }} onChange={e => { const file = e.target.files?.[0]; if (file) pickReceipt(file); e.target.value = ''; }} /></label>{f.receipt && <button type="button" className="btn red sm press" onClick={() => p({ receipt: undefined })}>Remove</button>}</div></Field>
      <Group><Row><div className="grow"><div className="t">Rental</div><div className="s">Pickup and return dates, with a deposit</div></div><Switch label="Rental" on={rental} onChange={v => p({ rental: v ? { pickup: TODAY, return: TODAY, deposit: 0 } : undefined })} /></Row>
        {f.rental && <Row style={{ flexWrap: 'wrap' }}><div className="grow"><label className="lbl">Pickup</label><input className="field" type="date" data-testid="rental-pickup" value={f.rental.pickup} onChange={e => p({ rental: { ...f.rental!, pickup: e.target.value } })} /></div><div className="grow"><label className="lbl">Return</label><input className="field" type="date" data-testid="rental-return" value={f.rental.return} onChange={e => p({ rental: { ...f.rental!, return: e.target.value } })} /></div><div className="grow"><label className="lbl">Deposit (₹)</label><input className="field" inputMode="numeric" data-testid="rental-deposit" value={f.rental.deposit || ''} onChange={e => p({ rental: { ...f.rental!, deposit: Number(e.target.value.replace(/\D/g, '')) || 0 } })} /></div></Row>}</Group>
      <div style={{ height: 8 }} />
      <Group><Row><div className="grow"><div className="t">Hide from Helena</div><div className="s">For surprises. She sees nothing about this item.</div></div><Switch label="Hide from Helena" on={f.hiddenFrom === 'helena'} onChange={v => p({ hiddenFrom: v ? 'helena' : undefined })} /></Row></Group>
    </EditSheet>
  );
}

const RX = { heart: <Heart size={15} />, maybe: <HelpCircle size={15} />, no: <X size={15} /> } as const;
export function InspirationPage() {
  const { boards, reactions, set } = useStore(); const [bid, setBid] = useState('b1');
  const board = boards.find(b => b.id === bid)!; const locked = board.hiddenFrom === 'thomas';
  const rx = (iid: string, orig?: 'heart' | 'maybe' | 'no') => (iid in reactions ? reactions[iid] : orig);
  const cycle = (iid: string, orig?: 'heart' | 'maybe' | 'no') => { const cur = rx(iid, orig); const order = [undefined, 'heart', 'maybe', 'no'] as const; set({ reactions: { ...reactions, [iid]: order[(order.indexOf(cur as never) + 1) % 4] } }); };
  return (
    <Page title="Inspiration" eyebrow="Our space" testId="inspiration-page" sub="Tap a reaction to cycle: heart, maybe, no.">
      <div style={{ marginBottom: 16 }}><Segmented value={bid} onChange={setBid} testId="board-tabs" options={boards.map(b => ({ value: b.id, label: <span className="hstack" style={{ gap: 4 }}>{b.hiddenFrom === 'thomas' && <Lock size={11} />}{b.title}</span> }))} /></div>
      {locked ? (
        <div className="card" style={{ minHeight: 280, display: 'grid', placeItems: 'center', textAlign: 'center' }} data-testid="locked-board"><div><Lock size={36} color="var(--ink3)" /><div style={{ fontSize: 20, fontWeight: 700, marginTop: 10 }}>{board.title}</div><div className="sub">Hidden from you until {M.fmtDate(board.hiddenUntil!)}.</div><div className="tiny" style={{ marginTop: 6 }}>Helena is planning a surprise.</div></div></div>
      ) : (
        <div className="masonry" data-testid="masonry">{board.images.map(i => { const cur = rx(i.id, i.reactions.thomas); return (
          <motion.div layout key={i.id} style={{ background: i.tint, borderRadius: 18, height: 140 * i.ratio + 60, position: 'relative', overflow: 'hidden', color: '#fff', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', padding: 12 }}>
            <div style={{ fontWeight: 600, textShadow: '0 1px 6px rgba(0,0,0,.35)' }}>{i.caption}</div>
            <div className="hstack" style={{ marginTop: 8 }}>
              <button className="chip press" aria-label={`React to ${i.caption}`} onClick={() => cycle(i.id, i.reactions.thomas)} style={{ background: 'rgba(255,255,255,.88)', color: cur === 'heart' ? '#C0392B' : '#444' }}>{cur ? RX[cur] : <Heart size={15} opacity={0.4} />}You</button>
              {i.reactions.helena && <span className="chip" style={{ background: 'rgba(255,255,255,.88)', color: '#7B4B7A' }}>{RX[i.reactions.helena]}Helena</span>}</div>
          </motion.div>); })}{board.images.length === 0 && <Empty>No images yet.</Empty>}</div>
      )}
      <div style={{ marginTop: 16 }}><VisChip v={board.owner === 'both' ? 'shared' : 'summary'} /></div>
    </Page>
  );
}

