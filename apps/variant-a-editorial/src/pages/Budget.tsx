import { useState } from 'react';
import { ChevronDown, ChevronRight, Plus, Trash2, Columns3, Eye, EyeOff, Check } from 'lucide-react';
import { contributions, upcomingPayments, inr, lakh, fmtShort, daysUntil, insights } from '@mock';
import type { BudgetColumn } from '@mock';
import { useStore, uid } from '../store';
import { Page, PageHead, Bar, Chip, Popover, ScrollHeading, Empty } from '../components/ui';
import { catTotals, parseMoney } from '../lib';

function MoneyCell({ value, onCommit, label }: { value: number; onCommit: (n: number) => void; label: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  return <input className="cell r" aria-label={label} inputMode="numeric" value={draft ?? (value ? value.toLocaleString('en-IN') : '')} placeholder="·" onFocus={e => { setDraft(value ? String(value) : ''); requestAnimationFrame(() => e.target.select()); }} onChange={e => setDraft(e.target.value)} onBlur={() => { if (draft !== null) onCommit(parseMoney(draft)); setDraft(null); }} onKeyDown={e => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}

export default function BudgetPage() {
  const s = useStore();
  const { categories, columns, patchCategory, patchItem, patchPayment, addItem, deleteItem, addPayment, addCategory, paidPayments, say } = s;
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState(false);
  const [newCol, setNewCol] = useState('');
  const vis = columns.filter(c => c.visible);
  const totals = categories.map(catTotals);
  const budget = categories.reduce((a, c) => a + c.budget, 0);
  const allotted = totals.reduce((a, c) => a + c.allotted, 0), spent = totals.reduce((a, c) => a + c.spent, 0);
  const contribTotal = contributions.reduce((a, c) => a + c.amount, 0);
  const setCols = (cols: BudgetColumn[]) => s.set({ columns: cols });
  const addColumn = () => { if (!newCol.trim()) return; setCols([...columns, { key: 'c_' + uid(), label: newCol.trim(), visible: true, custom: true }]); setNewCol(''); say('Column added'); };
  const colSpan = 3 + vis.length;
  return (
    <Page>
      <PageHead title="Budget" sub="Built on your Sheets template: a budget line per category, items with amounts, and as many payments per item as it takes. Click any cell to edit.">
        <button className="btn" onClick={addCategory}><Plus size={14} /> Add category</button>
      </PageHead>
      <div className="grid4" data-testid="budget-summary">
        <div className="stat"><b>{inr(budget)}</b><span>total budget</span></div>
        <div className="stat"><b>{inr(allotted)}</b><span>allotted to items</span></div>
        <div className="stat"><b data-testid="spent-total">{inr(spent)}</b><span>spent so far</span></div>
        <div className="stat"><b>{inr(budget - spent)}</b><span>left to spend</span></div>
      </div>
      <div className="bar-seg" aria-label="Budget used"><i style={{ width: `${(spent / budget) * 100}%`, background: 'var(--sage)' }} /><i style={{ width: `${((allotted - spent) / budget) * 100}%`, background: 'var(--gold)' }} /></div>

      <section className="split">
        <div>
          <ScrollHeading title="Contributions by source" />
          <div className="stack">{contributions.map(c => <div key={c.source} className="stack s"><div className="hstack" style={{ justifyContent: 'space-between' }}><span>{c.source}</span><span className="num">{inr(c.amount)} · {Math.round((c.amount / contribTotal) * 100)}%</span></div><Bar pct={(c.amount / contribTotal) * 100} tone={c.source === 'Couple' ? '' : c.source.startsWith('Bride') ? 'gold' : 'sage'} /></div>)}</div>
        </div>
        <div>
          <ScrollHeading title="Upcoming payments" />
          <div className="rows">{upcomingPayments.map(p => { const paid = paidPayments[p.id]; return (
            <div key={p.id} className="row" style={{ alignItems: 'flex-start', opacity: paid ? 0.55 : 1 }}>
              <div className="grow"><b>{p.vendor}</b><div className="small mute">{p.instalment} · due {fmtShort(p.due)}</div></div>
              <div className="stack s" style={{ alignItems: 'flex-end' }}><span className="num">{inr(p.amount)}</span>{paid ? <Chip tone="sage"><Check size={11} /> Paid</Chip> : <button className="btn sm" onClick={() => { useStore.setState(st => ({ paidPayments: { ...st.paidPayments, [p.id]: true } })); say(`${p.vendor} marked paid`); }}>{daysUntil(p.due) < 0 ? <span className="rose">Mark paid · overdue</span> : 'Mark paid'}</button>}</div>
            </div>); })}</div>
        </div>
      </section>

      <section>
        <div className="section-title" style={{ position: 'relative' }}>
          <h2>The sheet</h2>
          <div className="hstack" style={{ position: 'relative' }}>
            <button className="btn sm" data-pop-trigger onClick={() => setMenu(m => !m)} aria-haspopup="menu"><Columns3 size={14} /> Columns</button>
            <Popover open={menu} onClose={() => setMenu(false)} style={{ width: 260 }}>
              <div className="eyebrow" style={{ padding: '4px 8px' }}>Show or hide</div>
              {columns.map(c => <button key={c.key} className="menu-item" onClick={() => setCols(columns.map(x => x.key === c.key ? { ...x, visible: !x.visible } : x))}>{c.visible ? <Eye size={14} /> : <EyeOff size={14} className="faint" />}<span className="grow" style={{ opacity: c.visible ? 1 : 0.5 }}>{c.label}</span>{c.custom && <Chip>custom</Chip>}</button>)}
              <hr className="hair" style={{ margin: '8px 0' }} />
              <form className="hstack" style={{ flexWrap: 'nowrap', padding: 4 }} onSubmit={e => { e.preventDefault(); addColumn(); }}>
                <input className="input" aria-label="New column name" placeholder="New column name" value={newCol} onChange={e => setNewCol(e.target.value)} /><button type="submit" className="btn sm primary">Add</button>
              </form>
            </Popover>
          </div>
        </div>
        <div className="scroll-x" data-testid="budget-sheet">
          <table className="sheet" style={{ minWidth: 760 }}>
            <thead><tr><th style={{ minWidth: 230 }}>Budget line</th><th className="r" style={{ minWidth: 110 }}>Budget</th><th style={{ minWidth: 170 }}>Expense / Item</th>
              {vis.map(c => <th key={c.key} className={c.key === 'amount' || c.key === 'spent' || c.key === 'total' ? 'r' : ''} style={{ minWidth: c.key === 'note' ? 200 : 110 }}>{c.label}</th>)}</tr></thead>
            <tbody>
              {categories.map((c, ci) => {
                const t = totals[ci]; const open = !collapsed[c.id];
                return [
                  <tr className="cat" key={c.id}>
                    <td><div className="hstack" style={{ flexWrap: 'nowrap', gap: 0 }}><button className="icon-btn" style={{ border: 0, background: 'none', width: 30 }} aria-label={`${open ? 'Collapse' : 'Expand'} ${c.name}`} aria-expanded={open} onClick={() => setCollapsed(x => ({ ...x, [c.id]: open }))}>{open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</button><input className="cell" style={{ fontWeight: 600 }} aria-label="Category name" value={c.name} onChange={e => patchCategory(c.id, { name: e.target.value })} /></div></td>
                    <td><MoneyCell label={`Budget for ${c.name}`} value={c.budget} onCommit={n => patchCategory(c.id, { budget: n })} /></td>
                    <td colSpan={vis.length + 1} style={{ padding: '6px 10px' }}>
                      <div className="hstack" style={{ gap: 14, fontWeight: 400 }}>
                        <span className="small">Allotted <b className="num">{inr(t.allotted)}</b></span><span className="small">Spent <b className="num">{inr(t.spent)}</b></span><span className="small">Left <b className="num">{inr(t.left)}</b></span>
                        {t.flag && <Chip tone={t.flag === 'Over-allotted' ? 'rose' : t.flag === 'No items yet' ? '' : 'gold'}>{t.flag}</Chip>}
                        <div style={{ width: 120 }}><Bar pct={c.budget ? (t.spent / c.budget) * 100 : 0} tone="sage" /></div>
                      </div>
                    </td>
                  </tr>,
                  ...(open ? [
                    ...c.items.flatMap(it => {
                      const itemSpent = it.payments.reduce((a, p) => a + p.spent, 0);
                      const rowsN = Math.max(1, it.payments.length);
                      return Array.from({ length: rowsN }, (_, pi) => {
                        const p = it.payments[pi];
                        return (
                          <tr key={it.id + pi}>
                            <td className="ro" />
                            <td className="ro" style={{ textAlign: 'right' }}>{pi === 0 && <button className="icon-btn" style={{ width: 26, height: 26, border: 0, background: 'none' }} aria-label={`Delete ${it.name}`} onClick={() => { deleteItem(c.id, it.id); say('Item deleted'); }}><Trash2 size={13} /></button>}</td>
                            <td>{pi === 0 ? <input className="cell" aria-label="Item name" value={it.name} onChange={e => patchItem(c.id, it.id, { name: e.target.value })} /> : <span className="faint tiny" style={{ padding: '0 8px' }}>payment {pi + 1}</span>}</td>
                            {vis.map(col => {
                              if (col.key === 'amount') return <td key={col.key}>{pi === 0 ? <MoneyCell label={`Amount ${it.name}`} value={it.amount} onCommit={n => patchItem(c.id, it.id, { amount: n })} /> : null}</td>;
                              if (col.key === 'total') return <td key={col.key} className="ro r num">{pi === 0 && itemSpent ? inr(itemSpent) : ''}</td>;
                              if (!p) return <td key={col.key}>{col.key === 'spent' && <button className="cell" style={{ color: 'var(--faint)', textAlign: 'right', cursor: 'pointer' }} aria-label={`Add payment to ${it.name}`} onClick={() => addPayment(c.id, it.id)}>+ payment</button>}</td>;
                              if (col.key === 'spent') return <td key={col.key}><MoneyCell label={`Amount spent ${it.name} ${pi + 1}`} value={p.spent} onCommit={n => patchPayment(c.id, it.id, p.id, { spent: n })} /></td>;
                              if (col.key === 'note') return <td key={col.key}><input className="cell" aria-label={`Notes ${it.name} ${pi + 1}`} value={p.note} onChange={e => patchPayment(c.id, it.id, p.id, { note: e.target.value })} /></td>;
                              if (col.key === 'source') return <td key={col.key}><input className="cell" list="sources" aria-label={`Source ${it.name} ${pi + 1}`} value={p.source} onChange={e => patchPayment(c.id, it.id, p.id, { source: e.target.value })} /></td>;
                              return <td key={col.key}><input className="cell" aria-label={`${col.label} ${it.name} ${pi + 1}`} value={p.custom[col.key] ?? ''} onChange={e => patchPayment(c.id, it.id, p.id, { custom: { [col.key]: e.target.value } })} /></td>;
                            })}
                          </tr>
                        );
                      });
                    }),
                    <tr className="add" key={c.id + 'add'}><td /><td /><td colSpan={vis.length + 1}><button type="button" onClick={() => addItem(c.id)} aria-label={`Add item to ${c.name}`}>+ Add item</button>{c.items.length > 0 && <button type="button" onClick={() => addPayment(c.id, c.items[c.items.length - 1].id)}>+ Add payment to last item</button>}</td></tr>,
                    c.items.length > 0 && <tr className="tot" key={c.id + 'tot'}><td className="ro" /><td className="ro" /><td className="ro">Total</td>{vis.map(col => <td key={col.key} className="ro r num">{col.key === 'amount' ? inr(t.allotted) : col.key === 'spent' || col.key === 'total' ? inr(t.spent) : col.key === 'note' && t.allotted !== c.budget ? `${inr(c.budget - t.allotted)} unallotted` : ''}</td>)}</tr>,
                  ] : []),
                ];
              })}
            </tbody>
          </table>
          <datalist id="sources"><option>Salary</option><option>Savings</option><option>Bride's family</option><option>Groom's family</option><option>Gift</option></datalist>
        </div>
        {categories.length === 0 && <Empty title="No categories yet" text="Add your first budget line." />}
      </section>
      <section>
        <ScrollHeading title="Needs attention" />
        {insights.filter(i => i.scope === 'budget').map((i, k) => <div key={k} className="insight"><Chip tone={i.severity === 'warn' ? 'rose' : 'sage'}>{i.severity === 'warn' ? 'Attention' : 'Info'}</Chip><span>{i.text}</span></div>)}
      </section>
    </Page>
  );
}
