import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Plus, Columns3, ChevronDown, ChevronRight, X, Trash2, Wallet, Copy } from 'lucide-react';
import { inr, fmtShort, type BudgetCategory } from '@mock';
import { contributions, insights } from '../data/live';
import { urgency } from '../data/source';
import { useStore, uid, useDuePayments } from '../store';
import { Bar, Check_, FormModal, InsightCard, PageHeader, Popover, Switch } from '../components/ui';
import { useIsMobile, done } from '../hooks';
import { budgetTotals, catAmount, catSpent, itemSpent, pct, sum, urgencyColor } from '../lib';

interface Cell { raw: string; text: string; edit?: (v: string) => void; extra?: ReactNode; bold?: boolean }
interface Row { key: string; type: 'cat' | 'item' | 'pay' | 'sub' | 'grand'; cells: Record<string, Cell | undefined> }
interface Col { key: string; label: string; w: number; num?: boolean; first?: boolean }

const letter = (i: number) => String.fromCharCode(65 + (i % 26));
const money = (n: number, dash = false) => (dash && !n ? '–' : inr(n));
const parseNum = (v: string) => { const n = Number(v.replace(/[₹,\s]/g, '')); return Number.isFinite(n) ? n : null; };

export function Budget() {
  const mobile = useIsMobile();
  const { budget, setBudget } = useStore(); const due = useDuePayments();
  const { categories: cats, columns } = budget;
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [sel, setSel] = useState({ r: 1, c: 3 }); const [editing, setEditing] = useState(false); const [draft, setDraft] = useState('');
  const [colsOpen, setColsOpen] = useState(false); const [newCol, setNewCol] = useState(''); const [addItem, setAddItem] = useState(false); const [addCat, setAddCat] = useState(false);
  const wrap = useRef<HTMLDivElement>(null); const clip = useRef('');
  const bt = budgetTotals(cats);

  // ----- columns -----
  const cols: Col[] = useMemo(() => [
    { key: 'line', label: 'Budget line', w: mobile ? 112 : 168, first: true }, { key: 'budget', label: 'Budget', w: 118, num: true }, { key: 'item', label: 'Expense / Item', w: 210 },
    ...columns.filter(c => c.visible).map(c => ({ key: c.key, label: c.label, w: c.key === 'note' ? 240 : c.key === 'spent' ? 132 : ['amount', 'total'].includes(c.key) ? 120 : 140, num: ['amount', 'spent', 'total'].includes(c.key) })),
  ], [columns, mobile]);
  const RN = mobile ? 34 : 44; const totalW = RN + sum(cols.map(c => c.w));

  // ----- mutations -----
  const mapCat = (id: string, f: (c: BudgetCategory) => BudgetCategory) => setBudget(b => ({ ...b, categories: b.categories.map(c => (c.id === id ? f(c) : c)) }));
  const mapItem = (cid: string, iid: string, f: (i: BudgetCategory['items'][number]) => BudgetCategory['items'][number]) => mapCat(cid, c => ({ ...c, items: c.items.map(i => (i.id === iid ? f(i) : i)) }));
  const emptyPay = () => ({ id: uid('p'), spent: 0, note: '', source: '', custom: {} as Record<string, string> });
  type Pay = ReturnType<typeof emptyPay>;
  const editPay = (cid: string, iid: string, pid: string | null, f: (p: Pay) => Pay) => mapItem(cid, iid, i => ({ ...i, payments: pid ? i.payments.map(p => (p.id === pid ? f(p) : p)) : [f(emptyPay())] }));
  const delItem = (c: BudgetCategory, iid: string) => { const idx = c.items.findIndex(i => i.id === iid), it = c.items[idx]; mapCat(c.id, x => ({ ...x, items: x.items.filter(i => i.id !== iid) })); done(`${it.name} removed`, () => mapCat(c.id, x => { const n = [...x.items]; n.splice(idx, 0, it); return { ...x, items: n }; })); };
  const addPayment = (cid: string, iid: string) => { mapItem(cid, iid, i => ({ ...i, payments: i.payments.length ? [...i.payments, emptyPay()] : [emptyPay(), emptyPay()] })); done('Payment row added'); };
  const delPay = (cid: string, iid: string, pid: string) => mapItem(cid, iid, i => ({ ...i, payments: i.payments.filter(p => p.id !== pid) }));

  // ----- row model -----
  const rows: Row[] = useMemo(() => {
    const out: Row[] = []; const dyn = columns.filter(c => c.visible);
    const payCells = (c: BudgetCategory, iid: string, p: Pay | null): Record<string, Cell> => {
      const o: Record<string, Cell> = {};
      o.note = { raw: p?.note ?? '', text: p?.note ?? '', edit: v => editPay(c.id, iid, p?.id ?? null, x => ({ ...x, note: v })) };
      o.source = { raw: p?.source ?? '', text: p?.source ?? '', edit: v => editPay(c.id, iid, p?.id ?? null, x => ({ ...x, source: v })) };
      dyn.filter(d => d.custom).forEach(d => { const v = p?.custom[d.key] ?? ''; o[d.key] = { raw: v, text: v, edit: nv => editPay(c.id, iid, p?.id ?? null, x => ({ ...x, custom: { ...x.custom, [d.key]: nv } })) }; });
      return o;
    };
    cats.forEach(c => {
      const isC = collapsed[c.id];
      out.push({ key: 'cat-' + c.id, type: 'cat', cells: {
        line: { raw: c.name, text: c.name, bold: true, edit: v => mapCat(c.id, x => ({ ...x, name: v })), extra: <button className="btn ghost icon sm" style={{ width: 20, height: 20, marginRight: 2 }} aria-label={(isC ? 'Expand ' : 'Collapse ') + c.name} onClick={e => { e.stopPropagation(); setCollapsed(s => ({ ...s, [c.id]: !isC })); }}>{isC ? <ChevronRight size={13} /> : <ChevronDown size={13} />}</button> },
        budget: { raw: String(c.budget), text: money(c.budget), bold: true, edit: v => { const n = parseNum(v); if (n !== null) mapCat(c.id, x => ({ ...x, budget: n })); } },
        amount: { raw: String(catAmount(c)), text: money(catAmount(c)) }, spent: { raw: String(catSpent(c)), text: money(catSpent(c), true) },
      } });
      if (isC) return;
      c.items.forEach(i => {
        const many = i.payments.length >= 2; const p0 = many ? null : i.payments[0] ?? null; const sp = itemSpent(i);
        out.push({ key: 'item-' + i.id, type: 'item', cells: {
          item: { raw: i.name, text: i.name, edit: v => mapItem(c.id, i.id, x => ({ ...x, name: v })), extra: <span className="flex g4" style={{ marginLeft: 4, float: 'right' }}><button className="btn ghost icon sm" style={{ width: 20, height: 20 }} aria-label={'Add payment to ' + i.name} title="Add payment" onClick={e => { e.stopPropagation(); addPayment(c.id, i.id); }}><Plus size={12} /></button><button className="btn ghost icon sm" style={{ width: 20, height: 20 }} aria-label={'Delete ' + i.name} title="Delete item" onClick={e => { e.stopPropagation(); delItem(c, i.id); }}><Trash2 size={11} /></button></span> },
          amount: { raw: String(i.amount), text: money(i.amount), edit: v => { const n = parseNum(v); if (n !== null) mapItem(c.id, i.id, x => ({ ...x, amount: n })); } },
          spent: many ? { raw: String(sp), text: money(sp, true) } : { raw: String(sp || ''), text: money(sp, true), edit: v => { const n = parseNum(v); if (n !== null) editPay(c.id, i.id, p0?.id ?? null, x => ({ ...x, spent: n })); } },
          total: { raw: String(Math.max(i.amount, sp)), text: money(Math.max(i.amount, sp)) },
          ...(many ? {} : payCells(c, i.id, p0)),
        } });
        if (many) i.payments.forEach((p, k) => out.push({ key: 'pay-' + p.id, type: 'pay', cells: {
          item: { raw: `Payment ${k + 1}`, text: '↳ Payment ' + (k + 1), extra: <button className="btn ghost icon sm" style={{ width: 20, height: 20, float: 'right' }} aria-label={`Delete payment ${k + 1} of ${i.name}`} onClick={e => { e.stopPropagation(); delPay(c.id, i.id, p.id); }}><X size={11} /></button> },
          spent: { raw: String(p.spent), text: money(p.spent, true), edit: v => { const n = parseNum(v); if (n !== null) editPay(c.id, i.id, p.id, x => ({ ...x, spent: n })); } }, ...payCells(c, i.id, p),
        } }));
      });
      const ca = catAmount(c), cs = catSpent(c);
      out.push({ key: 'sub-' + c.id, type: 'sub', cells: { item: { raw: 'Subtotal · ' + c.name, text: 'Subtotal · ' + c.name }, budget: { raw: '', text: c.budget - ca >= 0 ? `${money(c.budget - ca)} unallotted` : `${money(ca - c.budget)} over` }, amount: { raw: String(ca), text: money(ca) }, spent: { raw: String(cs), text: money(cs, true) }, total: { raw: String(sum(c.items.map(i => Math.max(i.amount, itemSpent(i))))), text: money(sum(c.items.map(i => Math.max(i.amount, itemSpent(i))))) } } });
    });
    const tot = sum(cats.map(c => sum(c.items.map(i => Math.max(i.amount, itemSpent(i))))));
    out.push({ key: 'grand', type: 'grand', cells: { line: { raw: 'Grand total', text: 'Grand total' }, budget: { raw: String(bt.budget), text: money(bt.budget) }, amount: { raw: String(bt.allotted), text: money(bt.allotted) }, spent: { raw: String(bt.spent), text: money(bt.spent, true) }, total: { raw: String(tot), text: money(tot) } } });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cats, columns, collapsed]);

  const R = rows.length, C = cols.length;
  const r = Math.min(sel.r, R - 1), c = Math.min(sel.c, C - 1);
  const cur = rows[r]?.cells[cols[c].key];
  const addr = letter(c) + (r + 1);
  const move = (dr: number, dc: number) => setSel({ r: Math.max(0, Math.min(R - 1, r + dr)), c: Math.max(0, Math.min(C - 1, c + dc)) });
  const startEdit = (seed?: string) => { if (!cur?.edit) return; setDraft(seed ?? cur.raw); setEditing(true); };
  const commit = () => { if (editing && cur?.edit && draft !== cur.raw) cur.edit(draft); setEditing(false); wrap.current?.focus(); };
  const cancel = () => { setEditing(false); wrap.current?.focus(); };
  useEffect(() => { wrap.current?.querySelector('td.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [r, c]);

  const onKey = async (e: React.KeyboardEvent) => {
    if (editing) return;
    const meta = e.metaKey || e.ctrlKey;
    if (meta && e.key.toLowerCase() === 'c') { e.preventDefault(); clip.current = cur?.raw ?? ''; try { await navigator.clipboard.writeText(clip.current); } catch { /* internal clipboard only */ } done(`Copied ${addr}`); return; }
    if (meta && e.key.toLowerCase() === 'v') { e.preventDefault(); let t = clip.current; try { const x = await navigator.clipboard.readText(); if (x) t = x; } catch { /* use internal */ } if (!cur?.edit) { done(`${addr} is calculated and can't be pasted into`); return; } if (t !== '') { cur.edit(t); done(`Pasted into ${addr}`); } return; }
    if (meta || e.altKey) return;
    const k = e.key;
    if (k === 'ArrowDown') { e.preventDefault(); move(1, 0); } else if (k === 'ArrowUp') { e.preventDefault(); move(-1, 0); } else if (k === 'ArrowLeft') { e.preventDefault(); move(0, -1); } else if (k === 'ArrowRight') { e.preventDefault(); move(0, 1); }
    else if (k === 'Tab') { e.preventDefault(); if (e.shiftKey) { c === 0 ? setSel({ r: Math.max(0, r - 1), c: C - 1 }) : move(0, -1); } else { c === C - 1 ? setSel({ r: Math.min(R - 1, r + 1), c: 0 }) : move(0, 1); } }
    else if (k === 'Enter' || k === 'F2') { e.preventDefault(); startEdit(); }
    else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); if (cur?.edit) cur.edit(''); }
    else if (k.length === 1 && cur?.edit) { e.preventDefault(); startEdit(k); }
  };
  const inputKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); commit(); move(1, 0); } else if (e.key === 'Escape') { e.preventDefault(); cancel(); }
    else if (e.key === 'Tab') { e.preventDefault(); commit(); e.shiftKey ? move(0, -1) : move(0, 1); }
  };

  const catOptions = cats.map(x => ({ v: x.id, label: x.name }));
  const warn = insights.filter(i => i.scope === 'budget');
  return (
    <div className="page" style={{ maxWidth: 1600 }}>
      <PageHeader title="Budget" sub="Your Sheets template as a live grid. Click a cell and type, or use the arrow keys, Enter, Tab and ⌘C / ⌘V."
        actions={<>
          <div style={{ position: 'relative' }}>
            <button data-pop-trigger className="btn" onClick={() => setColsOpen(o => !o)} aria-haspopup="menu"><Columns3 size={14} />Columns</button>
            <Popover open={colsOpen} onClose={() => setColsOpen(false)} width={310}>
              <div style={{ padding: 14 }}>
                <div className="eyebrow mb8">Show or hide</div>
                {columns.map(col => <div key={col.key} className="row-line small"><span className="grow">{col.label}</span>{col.custom && <button className="btn ghost icon sm" aria-label={'Delete column ' + col.label} onClick={() => setBudget(b => ({ ...b, columns: b.columns.filter(x => x.key !== col.key) }))}><Trash2 size={12} /></button>}<Switch on={col.visible} label={`Show ${col.label}`} onChange={v => setBudget(b => ({ ...b, columns: b.columns.map(x => (x.key === col.key ? { ...x, visible: v } : x)) }))} /></div>)}
                <form className="flex g8 mt12" onSubmit={e => { e.preventDefault(); if (!newCol.trim()) return; setBudget(b => ({ ...b, columns: [...b.columns, { key: 'c_' + Math.random().toString(36).slice(2, 6), label: newCol.trim(), visible: true, custom: true }] })); done(`Column “${newCol.trim()}” added`); setNewCol(''); }}>
                  <input className="input" aria-label="Custom column name" placeholder="New column name" value={newCol} onChange={e => setNewCol(e.target.value)} /><button className="btn">Add</button></form>
              </div>
            </Popover>
          </div>
          <button className="btn" onClick={() => setAddCat(true)}><Plus size={14} />Category</button>
          <button className="btn primary" onClick={() => setAddItem(true)}><Plus size={14} />Add item</button>
        </>} />
      <div className="grid g4c mb16" style={{ gap: 12 }}>
        {[['Planned budget', bt.budget], ['Allotted to items', bt.allotted], ['Spent so far', bt.spent], ['Unspent plan', bt.remaining]].map(([l, v]) => <div key={l as string} className="card" style={{ padding: 14 }}><div className="small muted">{l}</div><div className="disp num" style={{ fontSize: 28 }}>{inr(v as number)}</div></div>)}
      </div>
      {warn.length > 0 && <div className="grid g2 mb16" style={{ gap: 8 }}>{warn.map((i, k) => <InsightCard key={k} i={i} />)}</div>}

      <div className="xl-bar" data-testid="formula-bar"><div className="addr" data-testid="cell-addr">{addr}</div>
        <input aria-label="Formula bar" data-testid="formula-input" readOnly={!cur?.edit} value={editing ? draft : cur?.raw ?? ''} onChange={e => { if (!editing) startEdit(e.target.value); else setDraft(e.target.value); }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit(); } else if (e.key === 'Escape') cancel(); }} placeholder={cur?.edit ? '' : 'Calculated'} /></div>
      <div className="xl-wrap" ref={wrap} tabIndex={0} onKeyDown={onKey} role="grid" aria-label="Budget spreadsheet" aria-rowcount={R} aria-colcount={C} data-testid="budget-grid">
        <table className="xl" style={{ width: totalW }}>
          <colgroup><col style={{ width: RN }} />{cols.map(k => <col key={k.key} style={{ width: k.w }} />)}</colgroup>
          <thead>
            <tr className="letters"><th className="rn" />{cols.map((k, i) => <th key={k.key} className={k.first ? 'fc' : ''} style={k.first ? { left: RN } : undefined}>{letter(i)}</th>)}</tr>
            <tr className="names"><th className="rn" />{cols.map(k => <th key={k.key} data-testid={'colhead-' + k.key} className={(k.first ? 'fc ' : '') + (k.num ? 'r' : '')} style={k.first ? { left: RN } : undefined}>{k.label}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((row, ri) => (
              <tr key={row.key} className={row.type} data-testid={'row-' + row.key}>
                <td className="rn">{ri + 1}</td>
                {cols.map((k, ci) => {
                  const cell = row.cells[k.key]; const isSel = ri === r && ci === c; const ed = isSel && editing;
                  return (
                    <td key={k.key} role="gridcell" aria-selected={isSel} aria-label={cell?.raw !== undefined && row.type === 'item' ? `${row.cells.item?.raw ?? ''} ${k.label}` : undefined} data-testid={`cell-${row.key}-${k.key}`} data-addr={letter(ci) + (ri + 1)}
                      className={[k.first ? 'fc' : '', k.num ? 'r' : '', isSel ? 'sel' : '', cell?.edit ? 'ed' : 'ro'].join(' ')} style={{ ...(k.first ? { left: RN } : {}), fontWeight: cell?.bold ? 600 : undefined, paddingLeft: row.type === 'pay' && k.key === 'item' ? 18 : undefined }}
                      onMouseDown={() => { setSel({ r: ri, c: ci }); if (editing && !isSel) commit(); }} onClick={() => wrap.current?.focus({ preventScroll: true })} onDoubleClick={() => { setSel({ r: ri, c: ci }); setDraft(cell?.raw ?? ''); if (cell?.edit) setEditing(true); }}>
                      {ed ? <input autoFocus value={draft} aria-label={`Editing ${letter(ci)}${ri + 1}`} onChange={e => setDraft(e.target.value)} onKeyDown={inputKey} onBlur={() => { if (editing) commit(); }} inputMode={k.num ? 'decimal' : undefined} />
                        : <>{cell?.extra}{cell?.text}</>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="tiny muted mt8 flex ai-c g8 wrap"><Copy size={11} />Selected {addr}{cur?.edit ? '' : ' (calculated)'} · ↑↓←→ move · Enter edit · Tab next · Esc cancel · type to replace · ⌘C / ⌘V copy and paste a value</div>

      <div className="grid g2 mt24" style={{ alignItems: 'start' }}>
        <div className="card"><div className="card-h"><span className="h3">Upcoming payments</span><span className="tiny muted">Linked to Vendors</span></div>
          {due.list.map(u => <div key={u.id} className="row-line small"><Check_ on={u.paid} onChange={v => { due.markPaid(u, v); done(v ? `${u.vendor} marked paid` : 'Marked unpaid', () => due.markPaid(u, !v)); }} label={'Mark paid ' + u.vendor} /><div className="grow"><div className="med">{u.vendor}</div><div className="tiny muted">{u.instalment}</div></div><span className="tiny" style={{ color: u.paid ? 'var(--sage)' : urgencyColor(urgency(u.due)) }}>{u.paid ? 'Paid' : fmtShort(u.due)}</span><b className="num" style={{ width: 90, textAlign: 'right' }}>{inr(u.amount)}</b></div>)}</div>
        <div className="card"><div className="card-h"><span className="h3 flex ai-c g6"><Wallet size={14} />Who is paying</span></div>
          {contributions.map(x => <div key={x.source} className="mb12"><div className="flex jc-b small"><span>{x.source}</span><b className="num">{inr(x.amount)}</b></div><Bar pct={pct(x.amount, sum(contributions.map(y => y.amount)))} /></div>)}</div>
      </div>

      <FormModal key={addItem ? 'open' : 'shut'} open={addItem} onClose={() => setAddItem(false)} title="Add budget item" saveLabel="Add item"
        fields={[{ key: 'cat', label: 'Category', type: 'select', options: catOptions }, { key: 'name', label: 'Expense / Item' }, { key: 'amount', label: 'Amount (₹)', type: 'number' }]} initial={{ cat: cats[0]?.id ?? '', name: '', amount: '' }}
        onSave={v => { const name = String(v.name).trim(); if (!name) return; const id = uid('i'); mapCat(String(v.cat), x => ({ ...x, items: [...x.items, { id, name, amount: Number(v.amount) || 0, payments: [] }] })); done(`${name} added`, () => mapCat(String(v.cat), x => ({ ...x, items: x.items.filter(i => i.id !== id) }))); }} />
      <FormModal open={addCat} onClose={() => setAddCat(false)} title="Add budget category" saveLabel="Add category" fields={[{ key: 'name', label: 'Category name' }, { key: 'budget', label: 'Budget (₹)', type: 'number' }]} initial={{ name: '', budget: '' }}
        onSave={v => { const name = String(v.name).trim(); if (!name) return; const id = uid('c'); setBudget(b => ({ ...b, categories: [...b.categories, { id, name, budget: Number(v.budget) || 0, items: [] }] })); done(`${name} category added`, () => setBudget(b => ({ ...b, categories: b.categories.filter(x => x.id !== id) }))); }} />
    </div>
  );
}
