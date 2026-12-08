import { useState } from 'react';
import { motion } from 'motion/react';
import { Heart, HelpCircle, X, Lock, EyeOff, Plus } from 'lucide-react';
import * as M from '@mock';
import { Page, Segmented, Group, Row, GroupTitle, Sheet, Field, toast, Empty, VisChip } from '../ui';
import { useStore, newId } from '../store';
import { Chip, fnName } from '../components';

const STAGES: M.ShoppingItem['status'][] = ['idea', 'shortlisted', 'ordered', 'bought', 'altered'];
const LISTS = ['All', 'Outfits', 'Jewellery', 'Gifts', 'Trousseau', 'Return gifts'] as const;

export function ShoppingPage() {
  const { shopping, set } = useStore(); const [list, setList] = useState<(typeof LISTS)[number]>('All'); const [by, setBy] = useState<'list' | 'person'>('list'); const [add, setAdd] = useState(false);
  const [f, setF] = useState({ title: '', price: '', list: 'Outfits' as M.ShoppingItem['list'] });
  const items = shopping.filter(s => list === 'All' || s.list === list);
  const adv = (id: string) => set({ shopping: shopping.map(s => (s.id === id ? { ...s, status: STAGES[Math.min(4, STAGES.indexOf(s.status) + 1)] } : s)) });
  const groups: [string, M.ShoppingItem[]][] = by === 'list' ? [...new Set(items.map(i => i.list))].map(l => [l, items.filter(i => i.list === l)]) : [...new Set(items.map(i => String(M.member(i.forMember)?.short ?? i.forMember)))].map(p => [p, items.filter(i => String(M.member(i.forMember)?.short ?? i.forMember) === p)]);
  return (
    <Page title="Shopping" eyebrow="Our space" testId="shopping-page" right={<button className="btn sm press" data-testid="shop-add" onClick={() => setAdd(true)}><Plus size={14} />Add</button>}>
      <div className="hstack wrap" style={{ marginBottom: 16, justifyContent: 'space-between' }}><Segmented value={list} onChange={setList} testId="shop-lists" options={[...LISTS]} /><Segmented value={by} onChange={setBy} options={[{ value: 'list', label: 'By list' }, { value: 'person', label: 'By person' }]} /></div>
      {groups.length === 0 && <Empty>Nothing on this list.</Empty>}
      {groups.map(([name, xs]) => <div key={name}><GroupTitle right={<span className="tiny">{M.inr(xs.reduce((a, x) => a + x.price, 0))}</span>}>{name}</GroupTitle>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))' }}>{xs.map(s => { const hidden = s.hiddenFrom; return (
          <motion.div layout key={s.id} className="card" style={{ padding: 0, overflow: 'hidden' }} data-testid={'shop-' + s.id}>
            <div style={{ height: 96, background: s.tint, position: 'relative' }}>{hidden && <span className="chip" style={{ position: 'absolute', top: 8, left: 8, background: 'rgba(0,0,0,.55)', color: '#fff' }}><EyeOff size={11} />Hidden from {M.member(hidden)?.short}</span>}</div>
            <div style={{ padding: 14 }}><div style={{ fontWeight: 600 }}>{s.title}</div><div className="sub">For {M.member(s.forMember)?.short ?? s.forMember}{s.functionId ? ` · ${fnName(s.functionId)}` : ''} · {M.inr(s.price)}</div>
              <div className="hstack" style={{ marginTop: 10, gap: 3 }}>{STAGES.map((st, i) => <i key={st} style={{ flex: 1, height: 4, borderRadius: 2, background: i <= STAGES.indexOf(s.status) ? 'var(--rose)' : 'var(--fill)' }} />)}</div>
              <div className="hstack" style={{ marginTop: 8 }}><Chip tone="rose">{s.status}</Chip><span className="grow" />{s.status !== 'altered' && <button className="btn sm tint press" onClick={() => adv(s.id)}>Next stage</button>}</div></div>
          </motion.div>); })}</div></div>)}
      <Sheet open={add} onClose={() => setAdd(false)} title="New item" right={<button className="btn sm press" disabled={!f.title.trim()} data-testid="shop-save" onClick={() => { set({ shopping: [{ id: newId('s'), title: f.title.trim(), list: f.list, forMember: 'aarav', price: Number(f.price) || 0, status: 'idea', tint: '#E3D9CB' }, ...shopping] }); toast('Item added'); setF({ title: '', price: '', list: 'Outfits' }); setAdd(false); }}>Add</button>}>
        <Field label="Item"><input className="field" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} placeholder="e.g. Reception shoes" /></Field>
        <Field label="Price (₹)"><input className="field" inputMode="numeric" value={f.price} onChange={e => setF({ ...f, price: e.target.value })} /></Field>
        <Field label="List"><select className="field" value={f.list} onChange={e => setF({ ...f, list: e.target.value as M.ShoppingItem['list'] })}>{LISTS.slice(1).map(l => <option key={l}>{l}</option>)}</select></Field>
      </Sheet>
    </Page>
  );
}

const RX = { heart: <Heart size={15} />, maybe: <HelpCircle size={15} />, no: <X size={15} /> } as const;
export function InspirationPage() {
  const { boards, reactions, set } = useStore(); const [bid, setBid] = useState('b1');
  const board = boards.find(b => b.id === bid)!; const locked = board.hiddenFrom === 'aarav';
  const rx = (iid: string, orig?: 'heart' | 'maybe' | 'no') => (iid in reactions ? reactions[iid] : orig);
  const cycle = (iid: string, orig?: 'heart' | 'maybe' | 'no') => { const cur = rx(iid, orig); const order = [undefined, 'heart', 'maybe', 'no'] as const; set({ reactions: { ...reactions, [iid]: order[(order.indexOf(cur as never) + 1) % 4] } }); };
  return (
    <Page title="Inspiration" eyebrow="Our space" testId="inspiration-page" sub="Tap a reaction to cycle: heart, maybe, no.">
      <div style={{ marginBottom: 16 }}><Segmented value={bid} onChange={setBid} testId="board-tabs" options={boards.map(b => ({ value: b.id, label: <span className="hstack" style={{ gap: 4 }}>{b.hiddenFrom === 'aarav' && <Lock size={11} />}{b.title}</span> }))} /></div>
      {locked ? (
        <div className="card" style={{ minHeight: 280, display: 'grid', placeItems: 'center', textAlign: 'center' }} data-testid="locked-board"><div><Lock size={36} color="var(--ink3)" /><div style={{ fontSize: 20, fontWeight: 700, marginTop: 10 }}>{board.title}</div><div className="sub">Hidden from you until {M.fmtDate(board.hiddenUntil!)}.</div><div className="tiny" style={{ marginTop: 6 }}>Meera is planning a surprise.</div></div></div>
      ) : (
        <div className="masonry" data-testid="masonry">{board.images.map(i => { const cur = rx(i.id, i.reactions.aarav); return (
          <motion.div layout key={i.id} style={{ background: i.tint, borderRadius: 18, height: 140 * i.ratio + 60, position: 'relative', overflow: 'hidden', color: '#fff', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', padding: 12 }}>
            <div style={{ fontWeight: 600, textShadow: '0 1px 6px rgba(0,0,0,.35)' }}>{i.caption}</div>
            <div className="hstack" style={{ marginTop: 8 }}>
              <button className="chip press" aria-label={`React to ${i.caption}`} onClick={() => cycle(i.id, i.reactions.aarav)} style={{ background: 'rgba(255,255,255,.88)', color: cur === 'heart' ? '#C0392B' : '#444' }}>{cur ? RX[cur] : <Heart size={15} opacity={0.4} />}You</button>
              {i.reactions.meera && <span className="chip" style={{ background: 'rgba(255,255,255,.88)', color: '#7B4B7A' }}>{RX[i.reactions.meera]}Meera</span>}</div>
          </motion.div>); })}{board.images.length === 0 && <Empty>No images yet.</Empty>}</div>
      )}
      <div style={{ marginTop: 16 }}><VisChip v={board.owner === 'both' ? 'shared' : 'summary'} /></div>
    </Page>
  );
}
export { Row, Group };
