import { useMemo, useState } from 'react';
import { Heart, HelpCircle, ThumbsDown, Lock, Pin, Plus, Check, Pencil, Trash2, Paperclip, Repeat, ShoppingBag, CircleCheck, AlertTriangle } from 'lucide-react';
import { inr, member, fmtShort, shoppingStages, type ShoppingItem, type ShoppingStage } from '@mock';
import { functions, me } from '../data/live';
import { daysUntil } from '../data/source';
import { useStore } from '../store';
import { Avatar, Empty, PageHeader, Pill, Tabs } from '../components/ui';
import { Kanban } from '../components/Kanban';
import { EntityModal } from '../components/Forms';
import { done } from '../hooks';
import { bgImg } from '../lib';

const lists = ['all', 'Outfits', 'Jewellery', 'Gifts', 'Church & ceremony', 'Return gifts'];
const pipeline = shoppingStages.filter(s => s.id !== 'ready');

function ShopCard({ s, onEdit }: { s: ShoppingItem; onEdit: () => void }) {
  const { patch, remove } = useStore();
  const fn = functions.find(f => f.id === s.functionId);
  const retDays = s.rental ? daysUntil(s.rental.return) : null;
  const stop = (f: () => void) => (e: React.SyntheticEvent) => { e.stopPropagation(); f(); };
  return (
    <div data-testid="shop-item" data-title={s.title}>
      <div className="shop-photo" style={{ ...bgImg(s.photo), background: s.photo ? undefined : s.tint, backgroundSize: 'cover', backgroundPosition: 'center', borderRadius: 8, marginBottom: 8 }} data-testid={s.photo ? 'shop-photo' : undefined} />
      <div className="small med">{s.title}</div>
      <div className="tiny muted">For {member(s.forMember)?.short ?? (s.forMember === 'both' ? 'both of you' : s.forMember)}{fn ? ' · ' + fn.name : ''}{s.store ? ' · ' + s.store : ''}</div>
      <div className="flex g4 wrap mt8">
        {s.rental && <Pill kind={retDays !== null && retDays <= 14 ? 'rose' : 'gold'}><Repeat size={10} />Rental · back {fmtShort(s.rental.return)}</Pill>}
        {s.pickupDate && <Pill kind="outline">Pickup {fmtShort(s.pickupDate)}</Pill>}
        {s.trialDate && <Pill kind="outline">Trial {fmtShort(s.trialDate)}</Pill>}
        {s.receipt && <Pill kind="sage"><Paperclip size={10} />Receipt</Pill>}
        {s.hiddenFrom && <Pill kind="outline"><Lock size={10} />Hidden from {member(s.hiddenFrom)?.short}</Pill>}
      </div>
      <div className="flex jc-b ai-c mt8"><b className="small num">{inr(s.price)}</b>
        <span className="flex g4">{s.stage !== 'ready' && <button className="btn ghost icon sm" aria-label={'Mark ' + s.title + ' bought'} title="Mark bought" onPointerDown={e => e.stopPropagation()} onClick={stop(() => { const prev = s.stage; patch('shopping', s.id, { stage: 'ready' }); done(`${s.title} bought`, () => patch('shopping', s.id, { stage: prev })); })}><CircleCheck size={14} /></button>}
          <button className="btn ghost icon sm" aria-label={'Edit ' + s.title} onPointerDown={e => e.stopPropagation()} onClick={stop(onEdit)}><Pencil size={12} /></button>
          <button className="btn ghost icon sm" aria-label={'Delete ' + s.title} onPointerDown={e => e.stopPropagation()} onClick={stop(() => remove('shopping', s.id, s.title))}><Trash2 size={12} /></button></span></div>
    </div>
  );
}

export function Shopping() {
  const { shopping, patch } = useStore();
  const [list, setList] = useState('all'); const [edit, setEdit] = useState<{ item?: ShoppingItem } | null>(null);
  const all = shopping.filter(s => list === 'all' || s.list === list);
  const locked = all.filter(s => s.hiddenFrom === me);
  const visible = all.filter(s => s.hiddenFrom !== me);
  const open = visible.filter(s => s.stage !== 'ready'), bought = visible.filter(s => s.stage === 'ready');
  const rentals = useMemo(() => visible.filter(s => s.rental).sort((a, b) => a.rental!.return.localeCompare(b.rental!.return)), [visible]);
  const total = (l: ShoppingItem[]) => l.reduce((a, s) => a + s.price, 0);
  return (
    <div className="page">
      <PageHeader title="Shopping" sub={`${open.length} still to get · ${inr(total(open))} · ${bought.length} bought · ${inr(total(bought))}`} actions={<button className="btn primary" onClick={() => setEdit({})}><Plus size={14} />Add item <span className="kbd">n s</span></button>} />
      <div className="flex g8 wrap mb16">{lists.map(l => <button key={l} className={'chip' + (list === l ? ' on' : '')} onClick={() => setList(l)}>{l === 'all' ? 'All lists' : l}</button>)}</div>
      {rentals.length > 0 && <div className="card mb16" data-testid="rentals"><div className="card-h"><span className="h3 flex ai-c g6"><Repeat size={14} />Rentals</span><span className="tiny muted">Pickup and return dates, deposit to get back</span></div>
        {rentals.map(s => { const d = daysUntil(s.rental!.return); const dp = daysUntil(s.rental!.pickup); return <div key={s.id} className="row-line small"><span className="grow med">{s.title}</span><span className="muted">Pick up {fmtShort(s.rental!.pickup)}{dp >= 0 ? ` (in ${dp}d)` : ''}</span><span className="muted">Return {fmtShort(s.rental!.return)}</span>{s.rental!.deposit ? <span className="muted">Deposit {inr(s.rental!.deposit)}</span> : null}<Pill kind={d <= 14 ? 'rose' : 'gold'}>{d < 0 ? 'Overdue' : d <= 14 ? <><AlertTriangle size={10} />Return in {d}d</> : `Return in ${d}d`}</Pill></div>; })}</div>}
      <Kanban columns={pipeline.map(p => ({ id: p.id, title: <span title={p.help}>{p.label}</span> }))} items={open} colOf={s => s.stage} empty="Drop an item here"
        onMove={(s, c) => { const prev = s.stage; patch('shopping', s.id, { stage: c as ShoppingStage }); done(`${s.title} → ${pipeline.find(p => p.id === c)?.label}`, () => patch('shopping', s.id, { stage: prev })); }}
        render={s => <ShopCard s={s} onEdit={() => setEdit({ item: s })} />} />
      {locked.length > 0 && <div className="card mt16 flex ai-c g12" data-testid="locked-item"><Lock size={18} color="var(--helena)" /><div className="grow small"><div className="med">{locked.length} item{locked.length > 1 ? 's' : ''} hidden from you</div><div className="muted">Helena is planning a surprise. Only the status is shared, so you can't see or edit the details.</div></div></div>}
      <div className="flex jc-b ai-c mt24 mb12"><div className="h2 flex ai-c g8"><ShoppingBag size={20} />Bought</div><span className="small muted">{bought.length} items · {inr(total(bought))}</span></div>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))', gap: 12 }} data-testid="bought-area">
        {bought.map(s => <div key={s.id} className="card" style={{ padding: 12 }}><ShopCard s={s} onEdit={() => setEdit({ item: s })} /></div>)}
      </div>
      {!bought.length && <Empty title="Nothing bought yet" sub="Mark an item bought and it moves here." />}
      {edit && <EntityModal kind="shopping" item={edit.item} onClose={() => setEdit(null)} />}
    </div>
  );
}

export function Inspiration() {
  const { boards, react } = useStore();
  const [bid, setBid] = useState('b1');
  const board = boards.find(b => b.id === bid)!;
  const locked = board.hiddenFrom === me;
  return (
    <div className="page">
      <PageHeader title="Inspiration" sub="React with a heart, maybe or no. Images both of you love get pinned to the event." />
      <Tabs value={bid} onChange={setBid} options={boards.map(b => ({ v: b.id, label: (b.hiddenFrom === me ? '🔒 ' : '') + b.title }))} />
      {locked ? <div className="card" style={{ textAlign: 'center', padding: 56 }} data-testid="locked-board"><Lock size={28} color="var(--helena)" /><div className="disp mt8" style={{ fontSize: 28 }}>Gown reveal</div><div className="muted">Private to Helena · hidden from Thomas until 30 Jan</div></div> : (
        <div className="masonry">{board.images.map(im => { const hearts = Object.values(im.reactions).filter(r => r === 'heart').length; const pinned = hearts >= 2; const fn = functions.find(f => f.id === board.functionId); return (
          <div key={im.id} className="card flat" data-testid="inspo-img"><div style={{ height: 150 / im.ratio + 40, background: `linear-gradient(160deg, ${im.tint}, color-mix(in srgb, ${im.tint} 60%, #fff))`, position: 'relative' }}>{pinned && fn && <span className="pill gold" style={{ position: 'absolute', top: 8, left: 8 }}><Pin size={10} />Pinned to {fn.name}</span>}</div>
            <div style={{ padding: 10 }}><div className="small med">{im.caption}</div><div className="flex jc-b ai-c mt8"><div className="flex g4">{([['heart', Heart], ['maybe', HelpCircle], ['no', ThumbsDown]] as const).map(([r, I]) => <button key={r} className="btn icon sm" aria-label={`React ${r}`} aria-pressed={im.reactions.thomas === r} style={{ background: im.reactions.thomas === r ? 'var(--rose-t)' : undefined, color: im.reactions.thomas === r ? 'var(--rose)' : undefined }} onClick={() => react(board.id, im.id, r)}><I size={13} /></button>)}</div><div className="flex g4">{Object.entries(im.reactions).map(([m, r]) => <span key={m} className="flex ai-c" title={`${member(m)?.short}: ${r}`}><Avatar id={m} size={18} /><span style={{ fontSize: 11 }}>{r === 'heart' ? '♥' : r === 'maybe' ? '?' : '×'}</span></span>)}</div></div></div></div>); })}{!board.images.length && <Empty />}</div>)}
    </div>
  );
}


export function Decisions() {
  const { decisions, remove } = useStore();
  const [m, setM] = useState<{ item?: typeof decisions[number] } | null>(null);
  return (
    <div className="page" style={{ maxWidth: 900 }}>
      <PageHeader title="Decisions" sub="What you decided, why, and who agreed." actions={<button className="btn primary" onClick={() => setM({})}><Plus size={14} />New decision <span className="kbd">n d</span></button>} />
      <div className="flex col g12">{decisions.map(d => <div key={d.id} className="card" data-testid="decision"><div className="flex jc-b ai-s g12 wrap"><div className="h2">{d.question}</div><span className="flex ai-c g6"><span className="stack">{d.decidedBy.map(x => <Avatar key={x} id={x} size={22} />)}</span><span className="tiny muted">{d.date}</span><button className="btn ghost icon sm" aria-label={'Edit decision: ' + d.question} onClick={() => setM({ item: d })}><Pencil size={12} /></button><button className="btn ghost icon sm" aria-label={'Delete decision: ' + d.question} onClick={() => remove('decisions', d.id, 'Decision')}><Trash2 size={12} /></button></span></div>
        <div className="flex g6 wrap mt8">{d.options.map((o, i) => <Pill key={o} kind={i === d.chosen ? 'sage' : 'outline'}>{i === d.chosen && <Check size={10} />}{o}</Pill>)}</div><p className="small ink2 mt8">{d.reason}</p>{d.linked && <div className="tiny muted mt8">Linked: {d.linked}</div>}</div>)}
        {!decisions.length && <Empty title="No decisions logged" sub="Log the next big one with n d." />}</div>
      {m && <EntityModal kind="decision" item={m.item} onClose={() => setM(null)} />}
    </div>
  );
}
void Heart; void HelpCircle; void ThumbsDown; void Pin; void Tabs;
