import { useState } from 'react';
import { ChevronDown, Plus, X, Columns3 } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import * as M from '@mock';
import { Page, Ring, Rings, Popover, Switch, Cell, Group, Row, GroupTitle, toast, Segmented, CountUp } from '../ui';
import { useStore, newId } from '../store';
import { sumSpent, sumAmount, pctOf, relDue } from '../components';

const num = (v: string) => Number(v.replace(/[^\d.]/g, '')) || 0;

export default function BudgetPage() {
  const { categories, columns, totalOv, itemTotals, collapsed, paidPayments, set, setBudget } = useStore();
  const [colMenu, setColMenu] = useState(false); const [newCol, setNewCol] = useState('');
  const budget = categories.reduce((a, c) => a + c.budget, 0); const committed = categories.reduce((a, c) => a + sumAmount(c), 0); const spent = categories.reduce((a, c) => a + sumSpent(c), 0);
  const vis = columns.filter(c => c.visible);
  const tmpl = ['minmax(230px,1.7fr)', '110px', ...vis.map(c => (c.key === 'note' ? 'minmax(170px,1.2fr)' : c.key === 'source' ? '110px' : c.custom ? '130px' : '116px'))].join(' ');
  const patchCat = (id: string, p: Partial<M.BudgetCategory>) => setBudget(cs => cs.map(c => (c.id === id ? { ...c, ...p } : c)));
  const patchItem = (cid: string, iid: string, p: Partial<M.BudgetItem>) => setBudget(cs => cs.map(c => (c.id === cid ? { ...c, items: c.items.map(i => (i.id === iid ? { ...i, ...p } : i)) } : c)));
  const patchPay = (cid: string, iid: string, pid: string, p: Partial<M.Payment>) => setBudget(cs => cs.map(c => (c.id === cid ? { ...c, items: c.items.map(i => (i.id === iid ? { ...i, payments: i.payments.map(x => (x.id === pid ? { ...x, ...p } : x)) } : i)) } : c)));
  const addItem = (cid: string) => { setBudget(cs => cs.map(c => (c.id === cid ? { ...c, items: [...c.items, { id: newId('i'), name: 'New item', amount: 0, payments: [] }] } : c))); set({ collapsed: { ...collapsed, [cid]: false } }); };
  const addPay = (cid: string, iid: string) => setBudget(cs => cs.map(c => (c.id === cid ? { ...c, items: c.items.map(i => (i.id === iid ? { ...i, payments: [...i.payments, { id: newId('p'), spent: 0, note: '', source: '', custom: {} }] } : i)) } : c)));
  const addCategory = () => { setBudget(cs => [...cs, { id: newId('c'), name: 'New category', budget: 0, items: [] }]); toast('Category added'); };
  const addColumn = () => { const label = newCol.trim(); if (!label) return; set({ columns: [...columns, { key: 'x_' + newId(''), label, visible: true, custom: true }] }); setNewCol(''); toast(`Column "${label}" added`); };
  const rowBg = (extra?: React.CSSProperties) => ({ background: 'var(--surface)', ...extra });
  const cellFor = (k: string, cid: string, iid: string | null, p: M.Payment | null, kind: 'cat' | 'item' | 'pay', col: M.BudgetColumn) => {
    const cat = categories.find(c => c.id === cid)!; const item = iid ? cat.items.find(i => i.id === iid) : undefined;
    if (kind === 'cat') {
      if (k === 'amount') return <span className="cell r" style={{ fontWeight: 600 }}>{M.inr(sumAmount(cat))}</span>;
      if (k === 'spent') return <span className="cell r" style={{ fontWeight: 600 }}>{M.inr(sumSpent(cat))}</span>;
      if (k === 'total') return <Cell num testId={'cell-total-' + cid} value={totalOv[cid] ?? sumAmount(cat)} onCommit={v => set({ totalOv: { ...totalOv, [cid]: num(v) } })} />;
      if (k === 'note') return <Cell testId={'cell-note-' + cid} value={cat.note ?? ''} placeholder="Note" onCommit={v => patchCat(cid, { note: v })} />;
      return null;
    }
    if (kind === 'item' && item) {
      if (k === 'amount') return <Cell num testId={'cell-amount-' + item.id} value={item.amount} ariaLabel={item.name + ' amount'} onCommit={v => patchItem(cid, item.id, { amount: num(v) })} />;
      if (k === 'spent') return <span className="cell r">{M.inr(item.payments.reduce((a, x) => a + x.spent, 0))}</span>;
      if (k === 'total') return <Cell num testId={'cell-total-' + item.id} value={itemTotals[item.id] ?? ''} placeholder="—" onCommit={v => set({ itemTotals: { ...itemTotals, [item.id]: num(v) } })} />;
      return null;
    }
    if (kind === 'pay' && p && item) {
      if (k === 'spent') return <Cell num testId={'cell-spent-' + p.id} value={p.spent} onCommit={v => patchPay(cid, item.id, p.id, { spent: num(v) })} />;
      if (k === 'note') return <Cell testId={'cell-note-' + p.id} value={p.note} placeholder="Note" onCommit={v => patchPay(cid, item.id, p.id, { note: v })} />;
      if (k === 'source') return <Cell testId={'cell-source-' + p.id} value={p.source} placeholder="Source" onCommit={v => patchPay(cid, item.id, p.id, { source: v })} />;
      if (col.custom) return <Cell testId={`cell-${k}-${p.id}`} value={p.custom[k] ?? ''} placeholder="—" onCommit={v => patchPay(cid, item.id, p.id, { custom: { ...p.custom, [k]: v } })} />;
    }
    return null;
  };
  const minW = 340 + vis.reduce((a, c) => a + (c.key === 'note' ? 170 : c.key === 'source' ? 110 : c.custom ? 130 : 116), 0);
  const due = M.upcomingPayments;
  return (
    <Page title="Budget" eyebrow="Our space" testId="budget-page" right={
      <div style={{ position: 'relative' }}>
        <button className="btn sm gray press" data-testid="columns-btn" onClick={() => setColMenu(!colMenu)}><Columns3 size={15} />Columns</button>
        <Popover open={colMenu} onClose={() => setColMenu(false)} testId="columns-pop" style={{ width: 280 }}>
          <div style={{ padding: '8px 12px 4px', fontWeight: 600 }}>Show columns</div>
          {columns.map(c => <div key={c.key} className="hstack" style={{ padding: '6px 12px' }}><span className="grow">{c.label}</span>{c.custom && <button className="iconbtn plain" aria-label={'Remove ' + c.label} onClick={() => set({ columns: columns.filter(x => x.key !== c.key) })}><X size={14} /></button>}<Switch label={c.label} on={c.visible} onChange={v => set({ columns: columns.map(x => (x.key === c.key ? { ...x, visible: v } : x)) })} /></div>)}
          <div className="msep" style={{ height: 1, background: 'var(--hair)', margin: '6px 8px' }} />
          <form className="hstack" style={{ padding: '4px 8px 8px' }} onSubmit={e => { e.preventDefault(); addColumn(); }}><input className="field" data-testid="add-column-input" placeholder="New column name" value={newCol} onChange={e => setNewCol(e.target.value)} /><button className="btn sm press" type="submit" data-testid="add-column-btn">Add</button></form>
        </Popover>
      </div>}>
      <div className="desk-two" style={{ marginBottom: 16 }}>
        <section className="card" style={{ gridColumn: 'span 5' }} data-testid="budget-summary">
          <h3>Total budget</h3>
          <div className="hstack" style={{ gap: 16 }}>
            <Rings size={104} rings={[{ pct: pctOf(spent, budget), color: '#7A8B6F' }, { pct: pctOf(committed, budget), color: '#C9A15B' }]}><b style={{ fontSize: 17 }}>{pctOf(spent, budget)}%</b></Rings>
            <div className="stack" style={{ gap: 6 }}>
              <div><div className="num" style={{ fontSize: 28 }} data-testid="sum-budget">{M.inr(budget)}</div><div className="tiny">budget across {categories.length} categories</div></div>
              <div className="tiny"><i className="dot" style={{ background: 'var(--gold)' }} /> Committed <b data-testid="sum-committed">{M.inr(committed)}</b></div>
              <div className="tiny"><i className="dot" style={{ background: 'var(--sage)' }} /> Spent <b data-testid="sum-spent">{M.inr(spent)}</b> · left <b>{M.inr(budget - spent)}</b></div>
            </div>
          </div>
        </section>
        <section className="card" style={{ gridColumn: 'span 4' }}>
          <h3>Contributions</h3>
          <div style={{ display: 'flex', height: 12, borderRadius: 6, overflow: 'hidden', gap: 2, margin: '4px 0 10px' }}>{M.contributions.map((c, i) => <motion.i key={c.source} initial={{ flexGrow: 0 }} animate={{ flexGrow: c.amount }} style={{ background: ['var(--rose)', 'var(--meera)', 'var(--aarav)'][i], display: 'block' }} />)}</div>
          {M.contributions.map((c, i) => <div key={c.source} className="hstack" style={{ fontSize: 14, padding: '2px 0' }}><i className="dot" style={{ background: ['var(--rose)', 'var(--meera)', 'var(--aarav)'][i] }} /><span className="grow">{c.source}</span><b>{M.lakh(c.amount)}</b></div>)}
        </section>
        <section className="card" style={{ gridColumn: 'span 3' }}><h3>Unspent</h3><div className="num" style={{ fontSize: 30 }}><CountUp to={budget - spent} format={n => M.lakh(n)} /></div><div className="tiny">still to allocate or pay</div><div style={{ marginTop: 10 }}><Ring size={52} stroke={7} pct={100 - pctOf(spent, budget)} color="var(--rose)" /></div></section>
      </div>

      <GroupTitle>Upcoming payments</GroupTitle>
      <Group testId="upcoming">
        {due.map(u => { const paid = paidPayments.includes(u.id); const late = M.daysUntil(u.due) < 0 && !paid; return (
          <Row key={u.id}><div className="grow"><div className="t" style={{ textDecoration: paid ? 'line-through' : 'none' }}>{u.vendor}</div><div className="s">{u.instalment} · <span style={{ color: late ? 'var(--red)' : undefined, fontWeight: late ? 600 : 400 }}>{relDue(u.due)}</span></div></div><b className="num" style={{ fontSize: 16 }}>{M.inr(u.amount)}</b>
            <button className={`btn sm press ${paid ? 'gray' : ''}`} data-testid={'markpaid-' + u.id} disabled={paid} onClick={() => { set({ paidPayments: [...paidPayments, u.id] }); toast(`${u.vendor} marked paid`); }}>{paid ? 'Paid' : 'Mark paid'}</button></Row>); })}
      </Group>

      <GroupTitle>Budget sheet</GroupTitle>
      <div className="group" style={{ overflowX: 'auto' }} data-testid="budget-sheet"><div style={{ minWidth: minW }}>
        <div className="bgrid bhead" style={{ gridTemplateColumns: tmpl }}>
          <div style={{ position: 'sticky', left: 0, background: 'var(--surface)', zIndex: 2 }}>Budget line / Expense</div><div style={{ justifyContent: 'flex-end' }}>Budget</div>
          {vis.map(c => <div key={c.key} data-testid={'colhead-' + c.key} style={{ justifyContent: c.key === 'note' || c.key === 'source' || c.custom ? 'flex-start' : 'flex-end', background: 'var(--surface)' }}>{c.label}</div>)}
        </div>
        {categories.map(cat => {
          const closed = collapsed[cat.id]; const over = sumAmount(cat) > cat.budget; return (
            <div key={cat.id} data-testid={'cat-' + cat.id}>
              <div className="bgrid catrow" style={{ gridTemplateColumns: tmpl }}>
                <div style={{ position: 'sticky', left: 0, zIndex: 1, background: 'var(--surface2)', gap: 2 }}><button className="iconbtn plain press" aria-label={(closed ? 'Expand ' : 'Collapse ') + cat.name} onClick={() => set({ collapsed: { ...collapsed, [cat.id]: !closed } })} style={{ width: 28, height: 28 }}><ChevronDown size={16} style={{ transform: closed ? 'rotate(-90deg)' : 'none', transition: 'transform .25s' }} /></button><Cell testId={'cell-catname-' + cat.id} value={cat.name} onCommit={v => patchCat(cat.id, { name: v })} /></div>
                <div><Cell num testId={'cell-budget-' + cat.id} value={cat.budget} onCommit={v => patchCat(cat.id, { budget: num(v) })} /></div>
                {vis.map(col => <div key={col.key} style={over && col.key === 'amount' ? { color: 'var(--red)' } : undefined}>{cellFor(col.key, cat.id, null, null, 'cat', col)}</div>)}
              </div>
              <AnimatePresence initial={false}>
                {!closed && (
                  <motion.div key="body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ type: 'spring', duration: 0.4, bounce: 0 }} style={{ overflow: 'hidden' }}>
                    {cat.items.length === 0 && <div className="bgrid" style={{ gridTemplateColumns: tmpl }}><div style={{ gridColumn: '1 / -1', color: 'var(--ink3)', paddingLeft: 36 }}>No items yet for this budget.</div></div>}
                    {cat.items.map(item => (
                      <div key={item.id}>
                        <div className="bgrid" style={{ gridTemplateColumns: tmpl }}>
                          <div style={rowBg({ position: 'sticky', left: 0, zIndex: 1, paddingLeft: 30 })}><Cell testId={'cell-name-' + item.id} value={item.name} onCommit={v => patchItem(cat.id, item.id, { name: v })} /></div>
                          <div />
                          {vis.map(col => <div key={col.key}>{cellFor(col.key, cat.id, item.id, null, 'item', col)}</div>)}
                        </div>
                        {item.payments.map((p, pi) => (
                          <div key={p.id} className="bgrid" style={{ gridTemplateColumns: tmpl }}>
                            <div style={rowBg({ position: 'sticky', left: 0, zIndex: 1, paddingLeft: 52, color: 'var(--ink2)', fontSize: 13, gap: 4 })}><span className="grow">Payment {pi + 1}</span><button className="iconbtn plain" aria-label="Remove payment" style={{ width: 24, height: 24 }} onClick={() => patchItem(cat.id, item.id, { payments: item.payments.filter(x => x.id !== p.id) })}><X size={12} /></button></div>
                            <div />
                            {vis.map(col => <div key={col.key}>{cellFor(col.key, cat.id, item.id, p, 'pay', col)}</div>)}
                          </div>))}
                        <div className="bgrid" style={{ gridTemplateColumns: tmpl }}><div style={rowBg({ position: 'sticky', left: 0, zIndex: 1, paddingLeft: 52, minHeight: 30 })}><button className="link press" style={{ fontSize: 12.5 }} data-testid={'add-payment-' + item.id} onClick={() => addPay(cat.id, item.id)}>+ Add payment</button></div></div>
                      </div>))}
                    <div className="bgrid" style={{ gridTemplateColumns: tmpl }}><div style={rowBg({ position: 'sticky', left: 0, zIndex: 1, paddingLeft: 30 })}><button className="link press" data-testid={'add-item-' + cat.id} onClick={() => addItem(cat.id)}>+ Add item</button></div></div>
                  </motion.div>)}
              </AnimatePresence>
            </div>);
        })}
      </div></div>
      <div style={{ marginTop: 14 }}><button className="btn tint press" data-testid="add-category" onClick={addCategory}><Plus size={15} />Add category</button></div>
    </Page>
  );
}
export { Segmented };
