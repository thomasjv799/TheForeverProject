import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Columns3, Trash2, Lock, CircleDollarSign } from 'lucide-react';
import { insights, inr, lakh, contributions, fmtShort, urgency, daysUntil } from '@mock';
import { useStore, uid } from '../store';
import { Cell, InsightCard, PageHeader, Pill, Popover, Switch, Bar, Empty } from '../components/ui';
import { budgetTotals, catAmount, catSpent, itemSpent, pct, sum } from '../lib';
import { done } from '../hooks';

const num = (v: string) => Number(v.replace(/[,₹\s]/g, '')) || 0;

export function Budget() {
  const { budget, setBudget, upcoming, paidUpcoming, markPaid } = useStore();
  const { categories: cats, columns } = budget;
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState(false); const [newCol, setNewCol] = useState('');
  const [viewer, setViewer] = useState<'owner' | 'bride' | 'groom'>('owner');
  const vis = columns.filter(c => c.visible);
  const tpl = ['minmax(220px,2fr)', '112px', ...vis.map(c => ({ amount: '112px', spent: '118px', total: '112px', note: 'minmax(170px,1.6fr)', source: '112px' } as Record<string, string>)[c.key] ?? '140px')].join(' ');
  const bt = budgetTotals(cats);
  const up = (f: (c: typeof cats) => typeof cats) => setBudget(b => ({ ...b, categories: f(b.categories) }));
  const mapCat = (cid: string, f: (c: typeof cats[number]) => typeof cats[number]) => up(cs => cs.map(c => c.id === cid ? f(c) : c));
  const mapItem = (cid: string, iid: string, f: (i: typeof cats[number]['items'][number]) => typeof cats[number]['items'][number]) => mapCat(cid, c => ({ ...c, items: c.items.map(i => i.id === iid ? f(i) : i) }));

  const addCategory = () => { const id = uid('c'); up(cs => [...cs, { id, name: 'New category', budget: 0, items: [] }]); done('Category added', () => up(cs => cs.filter(c => c.id !== id))); };
  const addItem = (cid: string) => { const id = uid('i'); mapCat(cid, c => ({ ...c, items: [...c.items, { id, name: 'New item', amount: 0, payments: [] }] })); done('Item added', () => mapCat(cid, c => ({ ...c, items: c.items.filter(i => i.id !== id) }))); };
  const addPayment = (cid: string, iid: string) => { const id = uid('p'); mapItem(cid, iid, i => ({ ...i, payments: [...i.payments, { id, spent: 0, note: '', source: '', custom: {} }] })); done('Payment row added', () => mapItem(cid, iid, i => ({ ...i, payments: i.payments.filter(p => p.id !== id) }))); };
  const addColumn = () => { const label = newCol.trim(); if (!label) return; const key = 'c_' + uid(); setBudget(b => ({ ...b, columns: [...b.columns, { key, label, visible: true, custom: true }] })); setNewCol(''); done(`Column “${label}” added`, () => setBudget(b => ({ ...b, columns: b.columns.filter(c => c.key !== key) }))); };

  const spentCell = (k: string) => k;
  void spentCell;
  const payLabel: Record<string, string> = {};
  vis.forEach(c => { payLabel[c.key] = c.label; });

  const contribVisible = viewer === 'owner' ? contributions : contributions.filter(c => c.source === (viewer === 'bride' ? "Bride's family" : "Groom's family"));
  const allocPct = pct(bt.allotted, bt.budget), spentPct = pct(bt.spent, bt.budget);
  const dyn = cats.filter(c => catAmount(c) > c.budget && c.budget > 0).map(c => ({ scope: 'budget' as const, severity: 'warn' as const, text: `${c.name} is ${inr(catAmount(c) - c.budget)} over its ${inr(c.budget)} line.` }));
  const empties = cats.filter(c => c.items.length === 0);
  const ins = [...dyn, ...insights.filter(i => i.scope === 'budget'), ...empties.filter(c => !insights.some(i => i.text.includes(c.name))).map(c => ({ scope: 'budget' as const, severity: 'info' as const, text: `${c.name} has a ${inr(c.budget)} budget but no items yet.` }))];

  return (
    <div className="page">
      <PageHeader title="Budget" sub="Your Sheets template: categories with their own budget, items, and several payments each. Every cell is editable." actions={<>
        <div style={{ position: 'relative' }}>
          <button data-pop-trigger className="btn" onClick={() => setMenu(m => !m)} aria-haspopup="menu"><Columns3 size={14} />Columns</button>
          <Popover open={menu} onClose={() => setMenu(false)} width={290}>
            <div style={{ padding: 14 }} data-testid="columns-menu"><div className="eyebrow mb8">Show or hide</div>
              {columns.map(c => <div key={c.key} className="flex ai-c jc-b" style={{ padding: '5px 0' }}><span className="small">{c.label}{c.custom && <span className="tiny muted"> · custom</span>}</span><span className="flex ai-c g8"><Switch on={c.visible} label={'Show ' + c.label} onChange={v => setBudget(b => ({ ...b, columns: b.columns.map(x => x.key === c.key ? { ...x, visible: v } : x) }))} />{c.custom && <button className="btn ghost icon sm" aria-label={'Remove ' + c.label} onClick={() => setBudget(b => ({ ...b, columns: b.columns.filter(x => x.key !== c.key) }))}><Trash2 size={13} /></button>}</span></div>)}
              <div className="eyebrow mb8 mt12">Add a custom column</div>
              <form className="flex g8" onSubmit={e => { e.preventDefault(); addColumn(); }}><input className="input" placeholder="e.g. Invoice no." aria-label="Custom column name" value={newCol} onChange={e => setNewCol(e.target.value)} /><button className="btn primary">Add</button></form>
            </div>
          </Popover>
        </div>
        <button className="btn primary" onClick={addCategory}><Plus size={14} />Category</button></>} />

      <div className="grid g4c mb16" style={{ gap: 12 }}>
        {[['Total budget', bt.budget, ''], ['Allotted to items', bt.allotted, `${allocPct}% of budget`], ['Spent so far', bt.spent, `${spentPct}% of budget`], ['Remaining', bt.remaining, 'budget minus spent']].map(([l, v, s]) => <div key={l as string} className="card" style={{ padding: 14 }}><div className="small muted">{l}</div><div className="disp num" style={{ fontSize: 28 }} data-testid={'tot-' + String(l).split(' ')[0].toLowerCase()}>{inr(v as number)}</div><div className="tiny muted">{s}</div></div>)}
      </div>
      <div className="card mb16" style={{ padding: 14 }}><div style={{ display: 'flex', height: 12, borderRadius: 8, overflow: 'hidden', background: 'var(--sunk)' }}><i style={{ width: Math.min(100, spentPct) + '%', background: 'var(--rose)' }} /><i style={{ width: Math.max(0, Math.min(100 - spentPct, allocPct - spentPct)) + '%', background: 'var(--gold)' }} /></div><div className="flex g16 tiny muted mt8"><span><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: 'var(--rose)', marginRight: 5 }} />Spent</span><span><i style={{ display: 'inline-block', width: 8, height: 8, borderRadius: 2, background: 'var(--gold)', marginRight: 5 }} />Allotted, not yet paid</span><span>Unallotted is the grey remainder</span></div></div>

      <div className="grid mb16" style={{ gridTemplateColumns: 'repeat(auto-fit,minmax(280px,1fr))' }}>
        <div className="flex col g8">{ins.slice(0, 4).map((i, k) => <InsightCard key={k} i={i} />)}</div>
        <div className="card">
          <div className="card-h"><span className="h3">Contributions</span><select className="select" style={{ width: 170, height: 28, fontSize: 12 }} aria-label="View as" value={viewer} onChange={e => setViewer(e.target.value as typeof viewer)}><option value="owner">Viewing as owner</option><option value="bride">Bride's family coordinator</option><option value="groom">Groom's family</option></select></div>
          {contribVisible.map(c => <div key={c.source} className="row-line small"><span className="grow">{c.source}</span><b className="num">{lakh(c.amount)}</b></div>)}
          <div className="tiny muted mt8 flex ai-c g4"><Lock size={11} />{viewer === 'owner' ? 'Owners see every share. Each family side sees only its own.' : 'You see only your own side’s share.'}</div>
        </div>
      </div>

      <div className="card flat mb16" style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: 980 }} data-testid="budget-sheet">
          <div className="sheet-row head" style={{ gridTemplateColumns: tpl }}><div>Budget line / Expense item</div><div>Budget</div>{vis.map(c => <div key={c.key} data-testid={'colhead-' + c.key}>{c.label}</div>)}</div>
          {cats.map(c => {
            const open = !collapsed[c.id]; const over = catAmount(c) > c.budget && c.budget > 0;
            return (
              <div key={c.id} data-testid="cat">
                <div className="sheet-row cat" style={{ gridTemplateColumns: tpl }}>
                  <div className="flex ai-c"><button className="btn ghost icon sm" aria-label={(open ? 'Collapse ' : 'Expand ') + c.name} onClick={() => setCollapsed(x => ({ ...x, [c.id]: open }))}>{open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button><Cell value={c.name} ariaLabel="Category name" bold onCommit={v => mapCat(c.id, x => ({ ...x, name: v }))} /></div>
                  <Cell value={c.budget} num align="right" bold ariaLabel={c.name + ' budget'} onCommit={v => mapCat(c.id, x => ({ ...x, budget: num(v) }))} />
                  {vis.map(col => <div key={col.key} className="small tr num" style={{ paddingRight: 10 }}>{col.key === 'amount' ? <span style={{ color: over ? 'var(--rose)' : undefined }}>{inr(catAmount(c))}</span> : col.key === 'total' ? inr(catSpent(c)) : col.key === 'note' ? <span className="muted" style={{ textAlign: 'left', display: 'block' }}>{c.items.length} items · {inr(c.budget - catAmount(c))} unallotted</span> : ''}</div>)}
                </div>
                {open && c.items.map(it => (
                  <div key={it.id}>
                    <div className="sheet-row" style={{ gridTemplateColumns: tpl }} data-testid="item">
                      <div className="flex ai-c" style={{ paddingLeft: 26 }}><Cell value={it.name} ariaLabel="Item name" onCommit={v => mapItem(c.id, it.id, x => ({ ...x, name: v }))} /><button className="btn ghost icon sm tt" data-tip="Add payment" aria-label={'Add payment to ' + it.name} onClick={() => addPayment(c.id, it.id)}><Plus size={13} /></button><button className="btn ghost icon sm" aria-label={'Delete ' + it.name} onClick={() => { const snap = it; mapCat(c.id, x => ({ ...x, items: x.items.filter(i => i.id !== it.id) })); done(`Removed “${it.name}”`, () => mapCat(c.id, x => ({ ...x, items: [...x.items, snap] }))); }}><Trash2 size={13} /></button></div>
                      <div />
                      {vis.map(col => <div key={col.key}>{col.key === 'amount' ? <Cell value={it.amount} num align="right" ariaLabel={it.name + ' amount'} onCommit={v => mapItem(c.id, it.id, x => ({ ...x, amount: num(v) }))} /> : col.key === 'total' ? <div className="small tr num med" style={{ paddingRight: 10 }}>{inr(itemSpent(it))}</div> : null}</div>)}
                    </div>
                    {it.payments.map((p, pi) => (
                      <div key={p.id} className="sheet-row pay" style={{ gridTemplateColumns: tpl }} data-testid="payment">
                        <div className="small muted" style={{ paddingLeft: 52 }}>Payment {pi + 1}</div><div />
                        {vis.map(col => <div key={col.key}>{col.key === 'spent' ? <Cell value={p.spent} num align="right" ariaLabel={`${it.name} payment ${pi + 1} amount spent`} onCommit={v => mapItem(c.id, it.id, x => ({ ...x, payments: x.payments.map(y => y.id === p.id ? { ...y, spent: num(v) } : y) }))} /> : col.key === 'note' ? <Cell value={p.note} placeholder="Notes" ariaLabel="Payment notes" onCommit={v => mapItem(c.id, it.id, x => ({ ...x, payments: x.payments.map(y => y.id === p.id ? { ...y, note: v } : y) }))} /> : col.key === 'source' ? <Cell value={p.source} placeholder="Source" ariaLabel="Payment source" onCommit={v => mapItem(c.id, it.id, x => ({ ...x, payments: x.payments.map(y => y.id === p.id ? { ...y, source: v } : y) }))} /> : col.custom ? <Cell value={p.custom[col.key] ?? ''} placeholder={col.label} ariaLabel={`${col.label} for ${it.name}`} onCommit={v => mapItem(c.id, it.id, x => ({ ...x, payments: x.payments.map(y => y.id === p.id ? { ...y, custom: { ...y.custom, [col.key]: v } } : y) }))} /> : null}</div>)}
                      </div>
                    ))}
                  </div>
                ))}
                {open && <div className="sheet-row" style={{ gridTemplateColumns: tpl }}><div style={{ paddingLeft: 26 }}><button className="btn ghost sm" onClick={() => addItem(c.id)}><Plus size={13} />Add item</button></div></div>}
              </div>
            );
          })}
          <div className="sheet-row cat" style={{ gridTemplateColumns: tpl, background: 'var(--surface)' }}><div style={{ paddingLeft: 12 }}>Grand total</div><div className="small tr num" data-testid="grand-budget" style={{ paddingRight: 10 }}>{inr(bt.budget)}</div>{vis.map(col => <div key={col.key} className="small tr num" style={{ paddingRight: 10 }} data-testid={'grand-' + col.key}>{col.key === 'amount' ? inr(bt.allotted) : col.key === 'total' ? inr(bt.spent) : ''}</div>)}</div>
        </div>
      </div>

      <div className="card"><div className="card-h"><span className="h3">Upcoming payments</span><span className="tiny muted">{inr(sum(upcoming.filter(u => !paidUpcoming[u.id]).map(u => u.amount)))} due</span></div>
        {upcoming.map(u => { const paid = paidUpcoming[u.id]; return (
          <div key={u.id} className="row-line small"><CircleDollarSign size={16} color={paid ? 'var(--sage)' : 'var(--ink3)'} /><div className="grow"><div className="med">{u.vendor}</div><div className="tiny muted">{u.instalment}</div></div><Pill kind={paid ? 'sage' : urgency(u.due) === 'past' || urgency(u.due) === 'now' ? 'rose' : 'gold'}>{paid ? 'Paid' : daysUntil(u.due) < 0 ? 'Overdue' : fmtShort(u.due)}</Pill><b className="num" style={{ width: 90, textAlign: 'right' }}>{inr(u.amount)}</b>
            {!paid ? <button className="btn sm" onClick={() => { markPaid(u.id, true); done(`Marked paid · ${u.vendor}`, () => markPaid(u.id, false), inr(u.amount)); }}>Mark paid</button> : <button className="btn ghost sm" onClick={() => markPaid(u.id, false)}>Undo</button>}</div>); })}
      </div>
      {!cats.length && <Empty />}
    </div>
  );
}
