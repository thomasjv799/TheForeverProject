import { useMemo, useState } from 'react';
import { Heart, HelpCircle, ThumbsDown, Lock, Pin, Plus, Check } from 'lucide-react';
import { functions, inr, member, type ShoppingItem } from '@mock';
import { useStore } from '../store';
import { Avatar, Empty, Modal, PageHeader, Pill, Seg, Field, Tabs } from '../components/ui';
import { done } from '../hooks';

const flow: ShoppingItem['status'][] = ['idea', 'shortlisted', 'ordered', 'bought', 'altered'];
const lists = ['all', 'Outfits', 'Jewellery', 'Gifts', 'Trousseau', 'Return gifts'];

export function Shopping() {
  const { shopping, setShopping } = useStore();
  const [list, setList] = useState('all'); const [by, setBy] = useState<'list' | 'person' | 'event'>('list'); const [add, setAdd] = useState(false); const [nt, setNt] = useState(''); const [np, setNp] = useState('');
  const visible = shopping.filter(s => s.hiddenFrom !== 'aarav' && (list === 'all' || s.list === list));
  const groups = useMemo(() => { const g: Record<string, ShoppingItem[]> = {}; visible.forEach(s => { const k = by === 'list' ? s.list : by === 'person' ? (member(s.forMember)?.short ?? s.forMember) : (functions.find(f => f.id === s.functionId)?.name ?? 'No event'); (g[k] ??= []).push(s); }); return g; }, [visible, by]);
  const advance = (s: ShoppingItem) => { const i = flow.indexOf(s.status); if (i >= flow.length - 1) return; const n = flow[i + 1]; setShopping(l => l.map(x => x.id === s.id ? { ...x, status: n } : x)); done(`${s.title} → ${n}`, () => setShopping(l => l.map(x => x.id === s.id ? { ...x, status: s.status } : x))); };
  const total = visible.reduce((a, s) => a + s.price, 0);
  return (
    <div className="page">
      <PageHeader title="Shopping" sub={`${visible.length} items · ${inr(total)}`} actions={<><Seg value={by} onChange={setBy} options={[{ v: 'list', label: 'By list' }, { v: 'person', label: 'By person' }, { v: 'event', label: 'By event' }]} /><button className="btn primary" onClick={() => setAdd(true)}><Plus size={14} />Add item</button></>} />
      <div className="flex g8 wrap mb16">{lists.map(l => <button key={l} className={'chip' + (list === l ? ' on' : '')} onClick={() => setList(l)}>{l === 'all' ? 'All lists' : l}</button>)}</div>
      {Object.entries(groups).map(([k, items]) => <div key={k} className="mb24"><div className="h2 mb8">{k}</div><div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(230px,1fr))', gap: 12 }}>{items.map(s => <div key={s.id} className="card flat" data-testid="shop-item"><div style={{ height: 84, background: s.tint }} /><div style={{ padding: 12 }}><div className="small med">{s.title}</div><div className="tiny muted">For {member(s.forMember)?.short ?? s.forMember}{s.functionId ? ' · ' + functions.find(f => f.id === s.functionId)?.name : ''}</div><div className="flex jc-b ai-c mt8"><b className="small num">{inr(s.price)}</b><button className="pill gold" style={{ border: 0 }} onClick={() => advance(s)} title="Advance status">{s.status}</button></div>{s.hiddenFrom && <div className="tiny mt8 flex ai-c g4" style={{ color: 'var(--meera)' }}><Lock size={11} />Hidden from {member(s.hiddenFrom)?.short}</div>}</div></div>)}</div></div>)}
      {!visible.length && <Empty />}
      <Modal open={add} onClose={() => setAdd(false)} title="Add shopping item" foot={<><button className="btn" onClick={() => setAdd(false)}>Cancel</button><button className="btn primary" disabled={!nt.trim()} onClick={() => { const id = 's' + Math.random().toString(36).slice(2, 6); setShopping(l => [{ id, title: nt.trim(), list: 'Outfits', forMember: 'aarav', price: Number(np) || 0, status: 'idea', tint: '#E8DCC8' }, ...l]); setAdd(false); setNt(''); setNp(''); done('Item added · Our space', () => setShopping(l => l.filter(x => x.id !== id))); }}>Add</button></>}>
        <div className="flex col g12"><Field label="Item"><input className="input" value={nt} onChange={e => setNt(e.target.value)} aria-label="Item" /></Field><Field label="Price (₹)"><input className="input" inputMode="numeric" value={np} onChange={e => setNp(e.target.value)} /></Field></div></Modal>
    </div>
  );
}

export function Inspiration() {
  const { boards, react } = useStore();
  const [bid, setBid] = useState('b1');
  const board = boards.find(b => b.id === bid)!;
  const locked = board.hiddenFrom === 'aarav';
  return (
    <div className="page">
      <PageHeader title="Inspiration" sub="React with a heart, maybe or no. Images both of you love get pinned to the event." />
      <Tabs value={bid} onChange={setBid} options={boards.map(b => ({ v: b.id, label: (b.hiddenFrom === 'aarav' ? '🔒 ' : '') + b.title }))} />
      {locked ? <div className="card" style={{ textAlign: 'center', padding: 56 }} data-testid="locked-board"><Lock size={28} color="var(--meera)" /><div className="disp mt8" style={{ fontSize: 28 }}>Outfit reveal</div><div className="muted">Private to Meera · hidden from Aarav until 14 Feb</div></div> : (
        <div className="masonry">{board.images.map(im => { const hearts = Object.values(im.reactions).filter(r => r === 'heart').length; const pinned = hearts >= 2; const fn = functions.find(f => f.id === board.functionId); return (
          <div key={im.id} className="card flat" data-testid="inspo-img"><div style={{ height: 150 / im.ratio + 40, background: `linear-gradient(160deg, ${im.tint}, color-mix(in srgb, ${im.tint} 60%, #fff))`, position: 'relative' }}>{pinned && fn && <span className="pill gold" style={{ position: 'absolute', top: 8, left: 8 }}><Pin size={10} />Pinned to {fn.name}</span>}</div>
            <div style={{ padding: 10 }}><div className="small med">{im.caption}</div><div className="flex jc-b ai-c mt8"><div className="flex g4">{([['heart', Heart], ['maybe', HelpCircle], ['no', ThumbsDown]] as const).map(([r, I]) => <button key={r} className="btn icon sm" aria-label={`React ${r}`} aria-pressed={im.reactions.aarav === r} style={{ background: im.reactions.aarav === r ? 'var(--rose-t)' : undefined, color: im.reactions.aarav === r ? 'var(--rose)' : undefined }} onClick={() => react(board.id, im.id, r)}><I size={13} /></button>)}</div><div className="flex g4">{Object.entries(im.reactions).map(([m, r]) => <span key={m} className="flex ai-c" title={`${member(m)?.short}: ${r}`}><Avatar id={m} size={18} /><span style={{ fontSize: 11 }}>{r === 'heart' ? '♥' : r === 'maybe' ? '?' : '×'}</span></span>)}</div></div></div></div>); })}{!board.images.length && <Empty />}</div>)}
    </div>
  );
}

export function Decisions() {
  const { decisions, addDecision } = useStore();
  const [open, setOpen] = useState(false); const [q, setQ] = useState(''); const [opts, setOpts] = useState('');
  return (
    <div className="page" style={{ maxWidth: 900 }}>
      <PageHeader title="Decisions" sub="What you decided, why, and who agreed." actions={<button className="btn primary" onClick={() => setOpen(true)}><Plus size={14} />Log decision</button>} />
      <div className="flex col g12">{decisions.map(d => <div key={d.id} className="card" data-testid="decision"><div className="flex jc-b ai-s g12 wrap"><div className="h2">{d.question}</div><span className="flex ai-c g6"><span className="stack">{d.decidedBy.map(m => <Avatar key={m} id={m} size={22} />)}</span><span className="tiny muted">{d.date}</span></span></div>
        <div className="flex g6 wrap mt8">{d.options.map((o, i) => <Pill key={o} kind={i === d.chosen ? 'sage' : 'outline'}>{i === d.chosen && <Check size={10} />}{o}</Pill>)}</div><p className="small ink2 mt8">{d.reason}</p>{d.linked && <div className="tiny muted mt8">Linked: {d.linked}</div>}</div>)}</div>
      <Modal open={open} onClose={() => setOpen(false)} title="Log a decision" foot={<><button className="btn" onClick={() => setOpen(false)}>Cancel</button><button className="btn primary" disabled={!q.trim()} onClick={() => { const o = opts.split(',').map(s => s.trim()).filter(Boolean); addDecision({ question: q.trim(), options: o.length ? o : ['Yes', 'No'], chosen: 0, decidedBy: ['aarav', 'meera'], date: '2026-12-08', reason: 'Logged just now.' }); setOpen(false); setQ(''); setOpts(''); done('Decision logged'); }}>Save</button></>}>
        <div className="flex col g12"><Field label="Question"><input className="input" value={q} onChange={e => setQ(e.target.value)} aria-label="Question" /></Field><Field label="Options (comma separated, first is chosen)"><input className="input" value={opts} onChange={e => setOpts(e.target.value)} /></Field></div></Modal>
    </div>
  );
}
