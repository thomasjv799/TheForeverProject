import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Plus, X, Columns3, Trash2 } from 'lucide-react';
import { motion } from 'motion/react';
import * as M from '@mock';
import { Page, Ring, Rings, Popover, Switch, Group, Row, GroupTitle, toast, Segmented, CountUp, useIsMobile } from '../ui';
import { useStore, newId, live } from '../store';
import { sumSpent, sumAmount, pctOf, relDue } from '../components';

const num = (v: string) => Number(v.replace(/[^\d.]/g, '')) || 0;
const letter = (i: number) => String.fromCharCode(65 + i);
const money = (n: number, dash = false) => (dash && !n ? '–' : M.inr(n));
const spentOfItem = (i: M.BudgetItem) => i.payments.reduce((a, p) => a + p.spent, 0);
const totalOfItem = (i: M.BudgetItem) => Math.max(i.amount, spentOfItem(i));

type Kind = 'cat' | 'item' | 'pay' | 'sub' | 'total' | 'additem' | 'addpay';
interface GRow { key: string; kind: Kind; cat?: M.BudgetCategory; item?: M.BudgetItem; pay?: M.Payment; idx?: number; n?: number; payFirst?: number; payLast?: number; itemNs?: number[]; first?: number; last?: number }
interface CellInfo { text: string; raw?: string; editable?: boolean; commit?: (v: string) => void; right?: boolean; formula?: string; color?: string; bold?: boolean; tid?: string; muted?: boolean }

export default function BudgetPage() {
  const { categories, columns, collapsed, paidPayments, set, setBudget } = useStore(); const mobile = useIsMobile();
  const [colMenu, setColMenu] = useState(false); const [newCol, setNewCol] = useState('');
  const [sel, setSel] = useState({ r: 0, c: 0 }); const [editing, setEditing] = useState<{ r: number; c: number; initial: string; replace: boolean } | null>(null);
  // Keys typed after an edit starts but before its input mounts and takes focus; flushed into the input on mount.
  const typed = useRef<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null); const doneRef = useRef(false);
  const budget = categories.reduce((a, c) => a + c.budget, 0); const committed = categories.reduce((a, c) => a + sumAmount(c), 0); const spent = categories.reduce((a, c) => a + sumSpent(c), 0);
  const vis = columns.filter(c => c.visible);
  const keys = ['name', 'budget', ...vis.map(c => c.key)];
  const widthOf = (k: string) => (k === 'name' ? (mobile ? 170 : 240) : k === 'budget' ? 112 : k === 'spent' ? 120 : k === 'note' ? 230 : k === 'source' ? 112 : k === 'amount' || k === 'total' ? 112 : 132);
  const tableW = 40 + keys.reduce((a, k) => a + widthOf(k), 0);
  const labelOf = (k: string) => (k === 'name' ? 'Budget line / Expense' : k === 'budget' ? 'Budget' : columns.find(c => c.key === k)?.label ?? k);
  const isRightCol = (k: string) => k === 'budget' || k === 'amount' || k === 'spent' || k === 'total';

  const patchCat = (id: string, p: Partial<M.BudgetCategory>) => setBudget(cs => cs.map(c => (c.id === id ? { ...c, ...p } : c)));
  const patchItem = (cid: string, iid: string, p: Partial<M.BudgetItem>) => setBudget(cs => cs.map(c => (c.id === cid ? { ...c, items: c.items.map(i => (i.id === iid ? { ...i, ...p } : i)) } : c)));
  const patchPay = (cid: string, iid: string, pid: string, p: Partial<M.Payment>) => setBudget(cs => cs.map(c => (c.id === cid ? { ...c, items: c.items.map(i => (i.id === iid ? { ...i, payments: i.payments.map(x => (x.id === pid ? { ...x, ...p } : x)) } : i)) } : c)));
  const addItem = (cid: string) => { setBudget(cs => cs.map(c => (c.id === cid ? { ...c, items: [...c.items, { id: newId('i'), name: 'New item', amount: 0, payments: [] }] } : c))); set({ collapsed: { ...collapsed, [cid]: false } }); toast('Item added'); };
  const addPay = (cid: string, iid: string) => { setBudget(cs => cs.map(c => (c.id === cid ? { ...c, items: c.items.map(i => (i.id === iid ? { ...i, payments: [...i.payments, { id: newId('p'), spent: 0, note: '', source: '', custom: {} }] } : i)) } : c))); toast('Payment added'); };
  const addCategory = () => { setBudget(cs => [...cs, { id: newId('c'), name: 'New category', budget: 0, items: [] }]); toast('Category added'); };
  const addColumn = () => { const label = newCol.trim(); if (!label) return; set({ columns: [...columns, { key: 'x_' + newId(''), label, visible: true, custom: true }] }); setNewCol(''); toast(`Column "${label}" added`); };

  /* ---- flat row model ---- */
  const rows = useMemo(() => {
    const out: GRow[] = []; let n = 2;
    for (const cat of categories) {
      out.push({ key: 'c' + cat.id, kind: 'cat', cat, n: n++ });
      const closed = collapsed[cat.id]; const itemNs: number[] = []; const first = n;
      if (!closed) {
        for (const item of cat.items) {
          const row: GRow = { key: 'i' + item.id, kind: 'item', cat, item, n: n++ }; itemNs.push(row.n!); out.push(row);
          row.payFirst = n; item.payments.forEach((pay, idx) => out.push({ key: 'p' + pay.id, kind: 'pay', cat, item, pay, idx, n: n++ })); row.payLast = n - 1;
          out.push({ key: 'ap' + item.id, kind: 'addpay', cat, item });
        }
        out.push({ key: 'ai' + cat.id, kind: 'additem', cat });
      }
      out.push({ key: 's' + cat.id, kind: 'sub', cat, n: n++, itemNs, first, last: n - 2 });
    }
    out.push({ key: 'total', kind: 'total', n: n++ });
    return out;
  }, [categories, collapsed]);
  const selectable = useMemo(() => rows.map((r, i) => (r.n ? i : -1)).filter(i => i >= 0), [rows]);
  const rowSel = rows[sel.r] ?? rows[selectable[0]]; const selKey = keys[Math.min(sel.c, keys.length - 1)];
  const ref = (key: string, n?: number) => letter(keys.indexOf(key)) + (n ?? '');

  /* ---- cell model ---- */
  const cellOf = (row: GRow, k: string): CellInfo => {
    const cat = row.cat, item = row.item, pay = row.pay;
    if (row.kind === 'cat' && cat) {
      if (k === 'name') return { text: cat.name, raw: cat.name, editable: true, commit: v => patchCat(cat.id, { name: v.trim() || cat.name }), bold: true, tid: 'cell-name-' + cat.id };
      if (k === 'budget') return { text: money(cat.budget), raw: String(cat.budget), editable: true, right: true, commit: v => patchCat(cat.id, { budget: num(v) }), bold: true, tid: 'cell-budget-' + cat.id };
      if (k === 'note') return { text: cat.note ?? '', raw: cat.note ?? '', editable: true, commit: v => patchCat(cat.id, { note: v }), muted: true, tid: 'cell-note-' + cat.id };
      return { text: '', right: isRightCol(k), tid: `cell-${k}-${cat.id}` };
    }
    if (row.kind === 'item' && cat && item) {
      const sp = spentOfItem(item);
      if (k === 'name') return { text: item.name, raw: item.name, editable: true, commit: v => patchItem(cat.id, item.id, { name: v.trim() || item.name }), tid: 'cell-name-' + item.id };
      if (k === 'amount') return { text: money(item.amount), raw: String(item.amount), editable: true, right: true, commit: v => patchItem(cat.id, item.id, { amount: num(v) }), tid: 'cell-amount-' + item.id };
      if (k === 'spent') return { text: money(sp, true), right: true, formula: item.payments.length ? `=SUM(${ref('spent', row.payFirst)}:${ref('spent', row.payLast)})` : '=0', muted: !sp, tid: 'cell-spent-' + item.id };
      if (k === 'total') return { text: money(totalOfItem(item)), right: true, formula: `=MAX(${ref('amount', row.n)},${ref('spent', row.n)})`, tid: 'cell-total-' + item.id };
      return { text: '', right: isRightCol(k), tid: `cell-${k}-${item.id}` };
    }
    if (row.kind === 'pay' && cat && item && pay) {
      if (k === 'name') return { text: `Payment ${(row.idx ?? 0) + 1}`, muted: true, tid: 'cell-name-' + pay.id };
      if (k === 'spent') return { text: money(pay.spent, true), raw: String(pay.spent), editable: true, right: true, commit: v => patchPay(cat.id, item.id, pay.id, { spent: num(v) }), tid: 'cell-spent-' + pay.id };
      if (k === 'note') return { text: pay.note, raw: pay.note, editable: true, commit: v => patchPay(cat.id, item.id, pay.id, { note: v }), tid: 'cell-note-' + pay.id };
      if (k === 'source') return { text: pay.source, raw: pay.source, editable: true, commit: v => patchPay(cat.id, item.id, pay.id, { source: v }), tid: 'cell-source-' + pay.id };
      if (columns.find(c => c.key === k)?.custom) return { text: pay.custom[k] ?? '', raw: pay.custom[k] ?? '', editable: true, commit: v => patchPay(cat.id, item.id, pay.id, { custom: { ...pay.custom, [k]: v } }), tid: `cell-${k}-${pay.id}` };
      return { text: '', right: isRightCol(k), tid: `cell-${k}-${pay.id}` };
    }
    if (row.kind === 'sub' && cat) {
      const A = sumAmount(cat), S = sumSpent(cat), T = cat.items.reduce((a, i) => a + totalOfItem(i), 0); const list = (key: string) => (row.itemNs?.length ? '=' + row.itemNs.map(n => ref(key, n)).join('+') : '=0');
      if (k === 'name') return { text: `Subtotal · ${cat.name}`, bold: true, muted: true, tid: 'cell-name-sub-' + cat.id };
      if (k === 'budget') return { text: '', right: true, tid: 'cell-budget-sub-' + cat.id };
      if (k === 'amount') return { text: money(A), right: true, formula: list('amount'), bold: true, color: A > cat.budget ? 'var(--red)' : undefined, tid: 'cell-amount-sub-' + cat.id };
      if (k === 'spent') return { text: money(S, true), right: true, formula: list('spent'), bold: true, tid: 'cell-spent-sub-' + cat.id };
      if (k === 'total') return { text: money(T), right: true, formula: list('total'), bold: true, tid: 'cell-total-sub-' + cat.id };
      if (k === 'note') { const left = cat.budget - A; return { text: left >= 0 ? `${M.inr(left)} left of budget` : `Over budget by ${M.inr(-left)}`, formula: `=${ref('budget', rows.find(r => r.kind === 'cat' && r.cat?.id === cat.id)?.n)}-${ref('amount', row.n)}`, color: left < 0 ? 'var(--red)' : 'var(--ink2)', tid: 'cell-note-sub-' + cat.id }; }
      return { text: '', right: isRightCol(k), tid: `cell-${k}-sub-${cat.id}` };
    }
    if (row.kind === 'total') {
      const catNs = rows.filter(r => r.kind === 'cat').map(r => r.n!); const subNs = rows.filter(r => r.kind === 'sub').map(r => r.n!);
      const T = categories.reduce((a, c) => a + c.items.reduce((x, i) => x + totalOfItem(i), 0), 0);
      if (k === 'name') return { text: 'Grand total', bold: true, tid: 'cell-name-total' };
      if (k === 'budget') return { text: money(budget), right: true, bold: true, formula: '=' + catNs.map(n => ref('budget', n)).join('+'), tid: 'cell-budget-total' };
      if (k === 'amount') return { text: money(committed), right: true, bold: true, formula: '=' + subNs.map(n => ref('amount', n)).join('+'), tid: 'cell-amount-total' };
      if (k === 'spent') return { text: money(spent, true), right: true, bold: true, formula: '=' + subNs.map(n => ref('spent', n)).join('+'), tid: 'cell-spent-total' };
      if (k === 'total') return { text: money(T), right: true, bold: true, formula: '=' + subNs.map(n => ref('total', n)).join('+'), tid: 'cell-total-total' };
      if (k === 'note') return { text: `${M.inr(budget - committed)} unallocated`, color: budget - committed < 0 ? 'var(--red)' : 'var(--ink2)', formula: `=${ref('budget', 0 || undefined)}`.replace(/=.*/, `=${ref('budget', rows[rows.length - 1].n)}-${ref('amount', rows[rows.length - 1].n)}`), tid: 'cell-note-total' };
      return { text: '', right: isRightCol(k), tid: `cell-${k}-total` };
    }
    return { text: '' };
  };

  /* ---- navigation / editing ---- */
  const moveRow = (from: number, dir: 1 | -1) => { const pos = selectable.indexOf(from); const np = Math.min(selectable.length - 1, Math.max(0, pos + dir)); return selectable[np < 0 ? 0 : np]; };
  const focusGrid = () => requestAnimationFrame(() => gridRef.current?.focus());
  const startEdit = (r: number, c: number, initial?: string) => { const info = cellOf(rows[r], keys[c]); if (!info.editable) return false; doneRef.current = false; setEditing({ r, c, initial: initial ?? info.raw ?? '', replace: initial !== undefined }); return true; };
  const finish = (save: boolean, value: string, move: 'down' | 'right' | 'left' | null) => {
    typed.current = null; if (!editing || doneRef.current) return; doneRef.current = true; const { r, c } = editing; setEditing(null);
    if (save) { const info = cellOf(rows[r], keys[c]); if (value !== (info.raw ?? '')) info.commit?.(value); }
    if (move === 'down') setSel({ r: moveRow(r, 1), c }); if (move === 'right') setSel({ r, c: Math.min(keys.length - 1, c + 1) }); if (move === 'left') setSel({ r, c: Math.max(0, c - 1) });
    focusGrid();
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (editing) return; const { r, c } = sel; const cur = rows[r] ? r : selectable[0];
    const k = e.key;
    if (k === 'ArrowDown') { e.preventDefault(); setSel({ r: moveRow(cur, 1), c }); }
    else if (k === 'ArrowUp') { e.preventDefault(); setSel({ r: moveRow(cur, -1), c }); }
    else if (k === 'ArrowRight') { e.preventDefault(); setSel({ r: cur, c: Math.min(keys.length - 1, c + 1) }); }
    else if (k === 'ArrowLeft') { e.preventDefault(); setSel({ r: cur, c: Math.max(0, c - 1) }); }
    else if (k === 'Tab') { e.preventDefault(); const nc = e.shiftKey ? c - 1 : c + 1; if (nc >= 0 && nc < keys.length) setSel({ r: cur, c: nc }); else setSel({ r: moveRow(cur, e.shiftKey ? -1 : 1), c: e.shiftKey ? keys.length - 1 : 0 }); }
    else if (k === 'Enter' || k === 'F2') { e.preventDefault(); if (!startEdit(cur, c)) setSel({ r: moveRow(cur, 1), c }); }
    else if (k.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) { if (editing && typed.current !== null) { typed.current += k; e.preventDefault(); } else if (startEdit(cur, c, k)) { typed.current = k; e.preventDefault(); } }
  };
  useEffect(() => { gridRef.current?.querySelector('td[data-sel="1"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [sel, rows.length]);
  useEffect(() => { if (sel.r >= rows.length) setSel(s => ({ ...s, r: selectable[selectable.length - 1] ?? 0 })); }, [rows.length]); // eslint-disable-line

  const curRow = rows[sel.r] && rows[sel.r].n ? rows[sel.r] : rows[selectable[0]];
  const curInfo = curRow ? cellOf(curRow, selKey) : { text: '' };
  const selRef = curRow ? `${ref(selKey)}${curRow.n}` : '';
  const toolbarAddItem = () => { const cid = curRow?.cat?.id ?? categories[0]?.id; if (cid) addItem(cid); };
  const toolbarAddPay = () => { if (curRow?.item && curRow.cat) addPay(curRow.cat.id, curRow.item.id); else toast('Select an item or payment row first'); };
  const deleteRow = () => {
    if (!curRow) return; const { kind, cat, item, pay } = curRow;
    if (kind === 'pay' && cat && item && pay) { setBudget(cs => cs.map(c => (c.id === cat.id ? { ...c, items: c.items.map(i => (i.id === item.id ? { ...i, payments: i.payments.filter(p => p.id !== pay.id) } : i)) } : c))); toast('Payment deleted'); }
    else if (kind === 'item' && cat && item) { setBudget(cs => cs.map(c => (c.id === cat.id ? { ...c, items: c.items.filter(i => i.id !== item.id) } : c))); toast('Item deleted'); }
    else if (kind === 'cat' && cat) { setBudget(cs => cs.filter(c => c.id !== cat.id)); toast('Category deleted'); }
    else toast('Select an item, payment or category row to delete');
  };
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
          <div style={{ display: 'flex', height: 12, borderRadius: 6, overflow: 'hidden', gap: 2, margin: '4px 0 10px' }}>{live.contributions.map((c, i) => <motion.i key={c.source} initial={{ flexGrow: 0 }} animate={{ flexGrow: c.amount }} style={{ background: ['var(--rose)', 'var(--helena)', 'var(--thomas)'][i], display: 'block' }} />)}</div>
          {live.contributions.map((c, i) => <div key={c.source} className="hstack" style={{ fontSize: 14, padding: '2px 0' }}><i className="dot" style={{ background: ['var(--rose)', 'var(--helena)', 'var(--thomas)'][i] }} /><span className="grow">{c.source}</span><b>{M.lakh(c.amount)}</b></div>)}
        </section>
        <section className="card" style={{ gridColumn: 'span 3' }}><h3>Unspent</h3><div className="num" style={{ fontSize: 30 }}><CountUp to={budget - spent} format={n => M.lakh(n)} /></div><div className="tiny">still to allocate or pay</div><div style={{ marginTop: 10 }}><Ring size={52} stroke={7} pct={100 - pctOf(spent, budget)} color="var(--rose)" /></div></section>
      </div>

      <GroupTitle>Upcoming payments</GroupTitle>
      <Group testId="upcoming">
        {due.map(u => { const paid = paidPayments.includes(u.id); const late = M.daysUntil(u.due) < 0 && !paid; return (
          <Row key={u.id}><div className="grow"><div className="t" style={{ textDecoration: paid ? 'line-through' : 'none' }}>{u.vendor}</div><div className="s">{u.instalment} · <span style={{ color: late ? 'var(--red)' : undefined, fontWeight: late ? 600 : 400 }}>{relDue(u.due)}</span></div></div><b className="num" style={{ fontSize: 16 }}>{M.inr(u.amount)}</b>
            <button className={`btn sm press ${paid ? 'gray' : ''}`} data-testid={'markpaid-' + u.id} disabled={paid} onClick={() => { set({ paidPayments: [...paidPayments, u.id] }); toast(`${u.vendor} marked paid`); }}>{paid ? 'Paid' : 'Mark paid'}</button></Row>); })}
      </Group>


      <GroupTitle right={<span className="tiny">Arrows move · Enter edits · Tab next · Esc cancels</span>}>Budget sheet</GroupTitle>
      <div className="fstrip" data-testid="formula-strip"><span className="ref" data-testid="formula-ref">{selRef}</span><span style={{ color: 'var(--ink3)' }}>fx</span><span className="fx" data-testid="formula-text">{curInfo.formula ?? (curInfo.raw !== undefined ? curInfo.raw : curInfo.text)}</span></div>
      <div className="hstack wrap" style={{ marginBottom: 8, gap: 6 }}>
        <button className="btn sm tint press" data-testid="add-item" onClick={toolbarAddItem}><Plus size={13} />Item</button>
        <button className="btn sm tint press" data-testid="add-payment" onClick={toolbarAddPay}><Plus size={13} />Payment</button>
        <button className="btn sm tint press" data-testid="add-category" onClick={addCategory}><Plus size={13} />Category</button>
        <button className="btn sm red press" data-testid="delete-row" onClick={deleteRow}><Trash2 size={13} />Delete row</button>
      </div>
      <div className="bwrap" data-testid="budget-sheet">
        <div ref={gridRef} tabIndex={0} role="grid" aria-label="Budget sheet" onKeyDown={onKey} style={{ outline: 'none', width: tableW }}>
          <table className="bgridt" style={{ width: tableW }}>
            <colgroup><col style={{ width: 40 }} />{keys.map(k => <col key={k} style={{ width: widthOf(k) }} />)}</colgroup>
            <thead><tr><th className="rn">1</th>{keys.map((k, ci) => <th key={k} className={(isRightCol(k) ? 'r ' : '') + (ci === 0 ? 'fc' : '')} data-testid={'colhead-' + k}><span style={{ color: 'var(--ink3)', marginRight: 6 }}>{letter(ci)}</span>{labelOf(k)}</th>)}</tr></thead>
            <tbody>
              {rows.map((row, ri) => {
                if (row.kind === 'additem' || row.kind === 'addpay') return (
                  <tr key={row.key}><td className="rn" />{keys.map((k, ci) => <td key={k} className={ci === 0 ? 'fc' : ''} style={ci === 0 ? { paddingLeft: row.kind === 'addpay' ? 36 : 22 } : undefined}>{ci === 0 && <button className="link press" style={{ fontSize: 12.5 }} data-testid={(row.kind === 'additem' ? 'add-item-' + row.cat!.id : 'add-payment-' + row.item!.id)} onClick={() => (row.kind === 'additem' ? addItem(row.cat!.id) : addPay(row.cat!.id, row.item!.id))}>{row.kind === 'additem' ? '+ Add item' : '+ Add payment'}</button>}</td>)}</tr>);
                return (
                  <tr key={row.key} className={row.kind === 'cat' ? 'cat' : row.kind === 'sub' ? 'sub' : row.kind === 'total' ? 'tot' : ''} data-testid={row.kind === 'cat' ? 'cat-' + row.cat!.id : undefined}>
                    <td className="rn">{row.n}</td>
                    {keys.map((k, ci) => {
                      const info = cellOf(row, k); const isSel = sel.r === ri && sel.c === ci; const isEd = editing && editing.r === ri && editing.c === ci;
                      const indent = ci === 0 ? (row.kind === 'pay' ? 36 : row.kind === 'item' ? 22 : row.kind === 'cat' ? 4 : 8) : 8;
                      return (
                        <td key={k} className={'gc ' + (info.right ? 'r ' : '') + (ci === 0 ? 'fc ' : '') + (isSel ? 'sel' : '')} data-sel={isSel ? '1' : undefined} data-testid={info.tid} aria-selected={isSel} role="gridcell"
                          style={{ paddingLeft: indent, color: info.color ?? (info.muted ? 'var(--ink3)' : undefined), fontWeight: info.bold ? 700 : undefined }}
                          onClick={() => { const was = sel.r === ri && sel.c === ci; setSel({ r: ri, c: ci }); focusGrid(); if (was && info.editable && mobile) startEdit(ri, ci); }} onDoubleClick={() => startEdit(ri, ci)}>
                          {isEd ? <input className="ce" data-testid="cell-input" autoFocus defaultValue={editing!.initial} ref={el => { if (el && typed.current !== null) { el.value = typed.current; typed.current = null; } }} inputMode={info.right ? 'decimal' : 'text'} style={{ textAlign: info.right ? 'right' : 'left' }}
                            onFocus={e => { if (editing!.replace) { const n = e.target.value.length; e.target.setSelectionRange(n, n); } else e.target.select(); }}
                            onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); finish(true, e.currentTarget.value, 'down'); } else if (e.key === 'Tab') { e.preventDefault(); finish(true, e.currentTarget.value, e.shiftKey ? 'left' : 'right'); } else if (e.key === 'Escape') { e.preventDefault(); finish(false, '', null); } }}
                            onBlur={e => finish(true, e.currentTarget.value, null)} />
                            : <>{ci === 0 && row.kind === 'cat' && <button className="iconbtn plain press" aria-label={(collapsed[row.cat!.id] ? 'Expand ' : 'Collapse ') + row.cat!.name} style={{ width: 22, height: 22, marginRight: 2, verticalAlign: 'middle' }} onClick={e => { e.stopPropagation(); set({ collapsed: { ...collapsed, [row.cat!.id]: !collapsed[row.cat!.id] } }); }}>{collapsed[row.cat!.id] ? <ChevronRight size={14} /> : <ChevronDown size={14} />}</button>}{info.text}</>}
                        </td>);
                    })}
                  </tr>);
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="tiny" style={{ margin: '8px 4px' }}>Hairline grid, ₹ in lakh grouping. Hide or add columns from the Columns menu; custom columns are editable on payment rows.</div>
    </Page>
  );
}
export { Segmented };
