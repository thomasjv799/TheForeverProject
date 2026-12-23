import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { ChevronDown, ChevronRight, ChevronUp, Plus, Trash2, Columns3, Eye, EyeOff, Check, ListPlus, X, Pencil } from 'lucide-react';
import { inr, fmtShort, daysUntil, insights } from '@mock';
import { showMockOnlyTools } from '../components/nav';
import type { BudgetCategory, BudgetItem, MemberId, Payment, Source } from '@mock';
import { useStore, useDuePayments } from '../store';
import { useIsPartner } from '../people';
import { Page, PageHead, Bar, Chip, Popover, ScrollHeading, Empty, Seg, useSaving } from '../components/ui';
import { TargetField } from '../components/TargetField';
import { BudgetDashboard } from './BudgetDashboard';
import { Confirm } from '../components/forms';
import { catTotals, rupees, NOT_RUPEES } from '../lib';

/* ---------- grid model ---------- */
type Row =
  | { id: string; kind: 'cat'; cat: BudgetCategory }
  | { id: string; kind: 'item'; cat: BudgetCategory; item: BudgetItem }
  | { id: string; kind: 'pay'; cat: BudgetCategory; item: BudgetItem; pay: Payment; n: number }
  | { id: string; kind: 'sub'; cat: BudgetCategory }
  | { id: string; kind: 'add'; cat: BudgetCategory }
  | { id: 'grand'; kind: 'grand' };
interface Col { key: string; label: string; w: number; num: boolean; custom: boolean }
interface Cell { text: string; raw: string; edit: boolean; muted?: boolean }

const letter = (i: number) => String.fromCharCode(65 + i);
const WIDTHS: Record<string, number> = { amount: 120, spent: 124, total: 112, note: 220, source: 110 };
const sumSpent = (it: BudgetItem) => it.payments.reduce((a, p) => a + p.spent, 0);

/** Planned against a Target: a bar and what's left to plan, or how far over. */
function TargetRow({ testId, title, sub, planned, target, edit }: { testId: string; title: string; sub: string; planned: number; target: number | null; edit: ReactNode }) {
  const over = target !== null && planned > target;
  return (
    <div className="row" data-testid={testId} style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <div className="grow stack s" style={{ minWidth: 220 }}>
        <b>{title}</b>
        <span className="small mute">{sub}</span>
        {target !== null && <Bar pct={target ? Math.min(100, (planned / target) * 100) : 100} tone={over ? 'rose' : 'sage'} />}
      </div>
      <div className="stack s" style={{ alignItems: 'flex-end' }}>
        {edit}
        <span className="small num" data-testid={`${testId}-planned`}>
          {inr(planned)} planned{target === null ? '' : over ? <span className="rose"> · {inr(planned - target)} over</span> : <span className="mute"> · {inr(target - planned)} to plan</span>}
        </span>
      </div>
    </div>
  );
}

/** The dashboard to read (#64), or the sheet to edit at `?view=sheet`. What was picked on the dashboard stays in the address meanwhile. */
export default function BudgetPage() {
  const [params, setParams] = useSearchParams();
  const view = params.get('view') === 'sheet' ? 'sheet' : 'dashboard';
  const views = <Seg label="Budget view" value={view} onChange={v => setParams(was => { const next = new URLSearchParams(was); if (v === 'sheet') next.set('view', v); else next.delete('view'); return next; })} options={[{ id: 'dashboard', label: 'Dashboard' }, { id: 'sheet', label: 'Sheet' }]} />;
  return view === 'sheet' ? <SheetView views={views} /> : <BudgetDashboard views={views} />;
}

function SheetView({ views }: { views: ReactNode }) {
  const s = useStore();
  const duePayments = useDuePayments();
  const { categories, columns, sources, contributions, budgetTotals, budgetTargets, viewer, setTargets, patchCategory, patchItem, patchPayment, addItem, deleteItem, addPayment, addCategory, deleteCategory, deletePayment, addColumn: addCol, patchColumn, removeColumn, say } = s;
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState(false);
  const [newCol, setNewCol] = useState('');
  const [renaming, setRenaming] = useState<{ key: string; label: string } | null>(null);
  const at = useSearchParams()[0].get('at');  // /budget?view=sheet&at=<id> goes to that line (a decision's link); `line` is the dashboard's pick
  const [sel, setSel] = useState<{ rid: string; col: number }>({ rid: 'cat-' + (at ?? categories[0]?.id), col: at ? 0 : 1 });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [delCat, setDelCat] = useState<BudgetCategory | null>(null);
  const editRef = useRef(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const vis = columns.filter(c => c.visible);
  const cols: Col[] = [
    { key: 'item', label: 'Expense / Item', w: 240, num: false, custom: false },
    ...vis.map(c => ({ key: c.key, label: c.label, w: WIDTHS[c.key] ?? 140, num: ['amount', 'spent', 'total'].includes(c.key), custom: c.custom })),
  ];
  const ACT_W = 188, RN_W = 44;
  const tableW = RN_W + ACT_W + cols.reduce((a, c) => a + c.w, 0);

  // In api mode the figures are the server's (refreshed once each edit lands); in mock mode, added up here.
  const totals = categories.map(c => {
    const own = catTotals(c), server = budgetTotals?.lines[c.id];
    return server ? { ...own, allotted: server.committed, spent: server.spent, left: server.left } : own;
  });
  const sheetTotals = budgetTotals?.sheet;
  const budget = sheetTotals?.budget ?? categories.reduce((a, c) => a + c.budget, 0);
  const allotted = sheetTotals?.committed ?? totals.reduce((a, c) => a + c.allotted, 0);
  const spent = sheetTotals?.spent ?? totals.reduce((a, c) => a + c.spent, 0);
  // Per source, what it pledged against what it has paid: the server's figures in api mode, added up here in mock mode.
  const allPayments = categories.flatMap(c => c.items.flatMap(i => i.payments));
  const sourceTotals = (src: Source) => budgetTotals?.sources[src.id] ?? {
    pledged: contributions.filter(c => c.sourceId === src.id).reduce((a, c) => a + (c.amount ?? 0), 0),
    paid: allPayments.filter(p => p.sourceId === src.id).reduce((a, p) => a + p.spent, 0),
  };
  const sourceName = (id: string | null | undefined) => sources.find(x => x.id === id)?.name ?? '';
  // Targets (#35): the server's planned figures in api mode; added up here in mock mode.
  const partners = Object.keys(budgetTargets.personal) as MemberId[];
  const members = useStore(x => x.members);
  const person = (id: MemberId) => members.find(m => m.id === id);
  const shortName = (id: MemberId) => person(id)?.short ?? 'Partner';
  const plannedAll = budgetTotals?.planned.combined ?? budget;
  const plannedBy = (id: MemberId) => budgetTotals?.planned.partners[id] ?? categories.filter(c => c.ownerId === id).reduce((a, c) => a + c.budget, 0);

  const rows: Row[] = useMemo(() => {
    const r: Row[] = [];
    categories.forEach(cat => {
      r.push({ id: 'cat-' + cat.id, kind: 'cat', cat });
      if (collapsed[cat.id]) return;
      cat.items.forEach(item => {
        r.push({ id: 'item-' + item.id, kind: 'item', cat, item });
        item.payments.slice(1).forEach((pay, i) => r.push({ id: 'pay-' + pay.id, kind: 'pay', cat, item, pay, n: i + 2 }));
      });
      r.push({ id: 'add-' + cat.id, kind: 'add', cat });
      if (cat.items.length) r.push({ id: 'sub-' + cat.id, kind: 'sub', cat });
    });
    r.push({ id: 'grand', kind: 'grand' });
    return r;
  }, [categories, collapsed]);
  const navRows = rows.filter(r => r.kind !== 'add');
  const sheetNo = (rid: string) => rows.findIndex(r => r.id === rid) + 2; // header names row is row 1

  const catOf = (row: Row) => ('cat' in row ? row.cat : undefined);
  const cellOf = (row: Row, key: string): Cell => {
    const t = row.kind === 'cat' || row.kind === 'sub' ? totals[categories.findIndex(c => c.id === row.cat.id)] : undefined;
    const money = (n: number, blankZero = true): Cell => ({ text: blankZero && !n ? '' : inr(n), raw: String(n), edit: false });
    const edMoney = (n: number): Cell => ({ text: n ? inr(n) : '', raw: String(n), edit: true });
    const firstPay = row.kind === 'item' ? row.item.payments[0] : row.kind === 'pay' ? row.pay : undefined;
    const textCell = (v: string, edit = true): Cell => ({ text: v, raw: v, edit });
    switch (key) {
      case 'item':
        return row.kind === 'cat' ? textCell(row.cat.name) : row.kind === 'item' ? textCell(row.item.name) : row.kind === 'pay' ? { text: `payment ${row.n}`, raw: `payment ${row.n}`, edit: false, muted: true } : row.kind === 'sub' ? { text: 'Subtotal', raw: 'Subtotal', edit: false } : row.kind === 'grand' ? { text: 'Grand total', raw: 'Grand total', edit: false } : textCell('', false);
      case 'amount':
        return row.kind === 'cat' ? edMoney(row.cat.budget) : row.kind === 'item' ? edMoney(row.item.amount) : row.kind === 'sub' ? money(t!.allotted, false) : row.kind === 'grand' ? money(allotted, false) : money(0);
      case 'spent':
        return row.kind === 'cat' || row.kind === 'sub' ? money(t!.spent) : row.kind === 'grand' ? money(spent) : row.kind === 'item' ? edMoney(firstPay?.spent ?? 0) : row.kind === 'pay' ? edMoney(row.pay.spent) : money(0);
      case 'total':
        return row.kind === 'item' ? money(sumSpent(row.item)) : row.kind === 'sub' ? money(t!.spent) : row.kind === 'grand' ? money(spent) : money(0);
      case 'note':
        if (row.kind === 'cat') return { text: row.cat.note || t!.flag, raw: row.cat.note ?? '', edit: true, muted: !row.cat.note };
        if (row.kind === 'sub') return { text: row.cat.budget !== t!.allotted ? `${inr(Math.abs(row.cat.budget - t!.allotted))} ${row.cat.budget > t!.allotted ? 'unallotted' : 'over budget'}` : 'Fully allotted', raw: '', edit: false, muted: true };
        if (row.kind === 'grand') return { text: `Budget ${inr(budget)} · left ${inr(budget - spent)}`, raw: '', edit: false, muted: true };
        return row.kind === 'item' || row.kind === 'pay' ? textCell(firstPay?.note ?? '') : textCell('', false);
      case 'source':
        return row.kind === 'item' || row.kind === 'pay' ? { text: sourceName(firstPay?.sourceId), raw: firstPay?.sourceId ?? '', edit: true } : textCell('', false);
      default:
        return row.kind === 'item' || row.kind === 'pay' ? textCell(firstPay?.custom[key] ?? '') : textCell('', false);
    }
  };

  const commit = (row: Row, key: string, raw: string) => {
    const typed = rupees(raw);
    if ((key === 'amount' || key === 'spent') && Number.isNaN(typed)) { say(NOT_RUPEES); return; }
    if (key === 'item' && !raw.trim()) { say('A line needs a name, so the old one stays'); return; }
    const money = typed ?? 0;
    const onPay = (patch: { spent?: number; note?: string; sourceId?: string | null; custom?: Record<string, string> }) => {
      if (row.kind === 'pay') patchPayment(row.cat.id, row.item.id, row.pay.id, patch);
      else if (row.kind === 'item') { const p0 = row.item.payments[0]; if (p0) patchPayment(row.cat.id, row.item.id, p0.id, patch); else addPayment(row.cat.id, row.item.id, patch); }
    };
    if (key === 'item') { if (row.kind === 'cat') patchCategory(row.cat.id, { name: raw }); else if (row.kind === 'item') patchItem(row.cat.id, row.item.id, { name: raw }); }
    else if (key === 'amount') { if (row.kind === 'cat') patchCategory(row.cat.id, { budget: money }); else if (row.kind === 'item') patchItem(row.cat.id, row.item.id, { amount: money }); }
    else if (key === 'spent') onPay({ spent: money });
    else if (key === 'note') { if (row.kind === 'cat') patchCategory(row.cat.id, { note: raw }); else onPay({ note: raw }); }
    else if (key === 'source') onPay({ sourceId: raw || null });
    else onPay({ custom: { [key]: raw } });
  };

  const selRow = rows.find(r => r.id === sel.rid) ?? rows[0];
  const selCol = Math.min(sel.col, cols.length - 1);
  const selKey = cols[selCol].key;
  const selCell = cellOf(selRow, selKey);
  const addr = `${letter(selCol)}${sheetNo(selRow.id)}`;

  const focusCell = (rid: string, col: number) => requestAnimationFrame(() => (wrapRef.current?.querySelector(`[data-cell="${rid}:${cols[col]?.key}"]`) as HTMLElement | null)?.focus());
  useEffect(() => { if (at) focusCell('cat-' + at, 0); }, [at]);
  const move = (dr: number, dc: number) => {
    const i = navRows.findIndex(r => r.id === selRow.id);
    const ni = Math.min(navRows.length - 1, Math.max(0, i + dr)); const nc = Math.min(cols.length - 1, Math.max(0, selCol + dc));
    setSel({ rid: navRows[ni].id, col: nc }); focusCell(navRows[ni].id, nc);
  };
  const startEdit = (initial?: string) => {
    if (!selCell.edit) return;
    editRef.current = true; setDraft(selKey === 'source' ? selCell.raw : initial ?? selCell.raw); setEditing(true);
  };
  const finishEdit = (save: boolean, dr = 0, dc = 0) => {
    if (!editRef.current) return;
    editRef.current = false;
    if (save) commit(selRow, selKey, draft);
    setEditing(false);
    if (dr || dc) move(dr, dc); else focusCell(selRow.id, selCol);
  };
  const onGridKey = (e: KeyboardEvent) => {
    if (editing) return;
    const k = e.key;
    if (k === 'ArrowDown') { e.preventDefault(); move(1, 0); }
    else if (k === 'ArrowUp') { e.preventDefault(); move(-1, 0); }
    else if (k === 'ArrowLeft') { e.preventDefault(); move(0, -1); }
    else if (k === 'ArrowRight') { e.preventDefault(); move(0, 1); }
    else if (k === 'Tab') { e.preventDefault(); move(0, e.shiftKey ? -1 : 1); }
    else if (k === 'Enter' || k === 'F2') { e.preventDefault(); startEdit(); }
    else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && selCell.edit) { e.preventDefault(); startEdit(k); }
  };
  useEffect(() => { if (!rows.some(r => r.id === sel.rid)) setSel({ rid: rows[0].id, col: 1 }); }, [rows, sel.rid]);

  // Links from the dashboard name the part of the page to open at.
  const { hash } = useLocation();
  useEffect(() => { if (hash) document.getElementById(hash.slice(1))?.scrollIntoView(); }, [hash]);

  const [busy, run] = useSaving();
  const addColumn = () => run(async () => { const label = newCol.trim(); if (label && await addCol(label)) { setNewCol(''); say('Column added'); } });

  const cellEl = (row: Row, c: Col, ci: number) => {
    const cell = cellOf(row, c.key);
    const isSel = sel.rid === row.id && selCol === ci;
    const isEd = isSel && editing;
    const cls = ['cell', c.num ? 'r' : '', isSel ? 'sel' : '', ci === 0 ? 'fc' : '', cell.edit ? '' : 'ro'].filter(Boolean).join(' ');
    return (
      <td key={c.key} className={cls} role="gridcell" aria-selected={isSel} tabIndex={isSel ? 0 : -1} data-cell={`${row.id}:${c.key}`} data-addr={`${letter(ci)}${sheetNo(row.id)}`}
        style={cell.muted && !isEd ? { color: 'var(--mute)', fontWeight: row.kind === 'cat' ? 400 : undefined } : undefined}
        title={cell.text.length > 24 ? cell.text : undefined}
        onClick={() => { if (editing && !(isSel)) finishEdit(true); setSel({ rid: row.id, col: ci }); }}
        onDoubleClick={() => { setSel({ rid: row.id, col: ci }); if (cell.edit) { editRef.current = true; setDraft(cell.raw); setEditing(true); } }}>
        {ci === 0 && row.kind === 'cat' && (
          <button type="button" className="chev" aria-label={`${collapsed[row.cat.id] ? 'Expand' : 'Collapse'} ${row.cat.name}`} aria-expanded={!collapsed[row.cat.id]} onClick={e => { e.stopPropagation(); setCollapsed(x => ({ ...x, [row.cat.id]: !x[row.cat.id] })); }}>{collapsed[row.cat.id] ? <ChevronRight size={16} /> : <ChevronDown size={16} />}</button>
        )}
        {isEd && c.key === 'source' ? (
          <select autoFocus aria-label={`Edit ${c.label}`} value={draft}
            onChange={e => { const v = e.target.value; editRef.current = false; commit(row, c.key, v); setEditing(false); focusCell(row.id, ci); }}
            onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); finishEdit(false); } }}
            onBlur={() => finishEdit(false)}>
            <option value="">No source</option>
            {sources.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        ) : isEd ? (
          <input className={c.num ? 'r' : ''} autoFocus aria-label={`Edit ${c.label}`} inputMode={c.num ? 'numeric' : 'text'} value={draft} onChange={e => setDraft(e.target.value)}
            onFocus={e => e.target.select()}
            onKeyDown={e => {
              e.stopPropagation();
              if (e.key === 'Enter') { e.preventDefault(); finishEdit(true); }
              else if (e.key === 'Escape') { e.preventDefault(); finishEdit(false); }
              else if (e.key === 'Tab') { e.preventDefault(); finishEdit(true, 0, e.shiftKey ? -1 : 1); }
            }}
            onBlur={() => finishEdit(true)} />
        ) : (
          <>{cell.text}{ci === 0 && row.kind === 'cat' && (row.cat.ownerId
            ? <span className="tagb" data-testid="owner-tag" style={{ color: person(row.cat.ownerId)?.color }}>{shortName(row.cat.ownerId)}'s ›</span>
            : <span className="tagb">Budget ›</span>)}</>
        )}
      </td>
    );
  };

  return (
    <Page>
      <PageHead title="Budget" sub="Built on your Sheets template: a budget line per category, items with amounts, and as many payments per item as it takes. Click a cell, then type, or press Enter to edit.">
        {views}
        <button className="btn" onClick={() => { addCategory(); say('Category added'); }}><Plus size={15} /> Add category</button>
      </PageHead>
      <div className="grid4" data-testid="budget-summary">
        <div className="stat"><b>{inr(budget)}</b><span>total budget</span></div>
        <div className="stat"><b data-testid="allotted-total">{inr(allotted)}</b><span>allotted to items</span></div>
        <div className="stat"><b data-testid="spent-total">{inr(spent)}</b><span>spent so far</span></div>
        <div className="stat"><b>{inr(budget - spent)}</b><span>left to spend</span></div>
      </div>
      <div className="bar-seg" aria-label="Budget used"><i style={{ width: `${(spent / budget) * 100}%`, background: 'var(--sage)' }} /><i style={{ width: `${((allotted - spent) / budget) * 100}%`, background: 'var(--kasavu)' }} /></div>

      <section data-testid="budget-targets">
        <ScrollHeading title="Targets" />
        <div className="rows">
          <TargetRow testId="target-combined" title="The wedding" sub="Combined Target: every line on the sheet, personal ones included"
            planned={plannedAll} target={budgetTargets.combined}
            edit={<TargetField label="Combined Target" value={budgetTargets.combined} onSave={v => void setTargets({ combined: v }).then(ok => { if (ok) say(v === null ? 'Target cleared' : 'Target saved'); })} />} />
          {partners.map(id => (
            <TargetRow key={id} testId={`target-${id}`} title={`${shortName(id)}'s personal budget`}
              sub={`${categories.filter(c => c.ownerId === id).map(c => c.name).join(', ') || 'No lines of their own yet'}`}
              planned={plannedBy(id)} target={budgetTargets.personal[id] ?? null}
              edit={id === viewer
                ? <TargetField label="My personal Target" value={budgetTargets.personal[id] ?? null} onSave={v => void setTargets({ personal: v }).then(ok => { if (ok) say(v === null ? 'Target cleared' : 'Target saved'); })} />
                : <span className="num">{budgetTargets.personal[id] == null ? <span className="mute">No target</span> : inr(budgetTargets.personal[id]!)}</span>} />
          ))}
        </div>
      </section>

      <section className="split">
        <div id="sources" style={{ scrollMarginTop: 96 }}>
          <ScrollHeading title="Sources" />
          <Sources sources={sources} pledgeOf={id => contributions.find(c => c.sourceId === id)?.amount ?? null} totalsOf={sourceTotals} />
        </div>
        <div>
          <ScrollHeading title="Upcoming payments" />
          <div className="rows">{duePayments.list.map(p => { const paid = p.paid; return (
            <div key={p.id} className="row" style={{ alignItems: 'flex-start', opacity: paid ? 0.55 : 1 }}>
              <div className="grow"><b>{p.vendor}</b><div className="small mute">{p.instalment} · due {fmtShort(p.due)}</div></div>
              <div className="stack s" style={{ alignItems: 'flex-end' }}><span className="num">{inr(p.amount)}</span>{paid ? <Chip tone="sage"><Check size={12} /> Paid</Chip> : <button className="btn sm" onClick={() => void duePayments.markPaid(p).then(ok => { if (ok) say(`${p.vendor} marked paid`); })}>{daysUntil(p.due) < 0 ? <span className="rose">Mark paid · overdue</span> : 'Mark paid'}</button>}</div>
            </div>); })}</div>
        </div>
      </section>

      <section id="sheet" style={{ scrollMarginTop: 96 }}>
        <div className="section-title" style={{ position: 'relative' }}>
          <h2>The sheet</h2>
          <div className="hstack" style={{ position: 'relative' }}>
            <span className="small mute hide-m">Arrows move · Enter edits · Esc cancels · Tab moves right</span>
            <button className="btn sm" data-pop-trigger onClick={() => setMenu(m => !m)} aria-haspopup="menu" data-testid="columns-menu"><Columns3 size={15} /> Columns</button>
            <Popover open={menu} onClose={() => setMenu(false)} style={{ width: 300 }}>
              <div className="eyebrow" style={{ padding: '6px 10px' }}>Show, hide, rename or remove</div>
              {columns.map(c => (
                renaming?.key === c.key ? (
                <form key={c.key} className="hstack" style={{ flexWrap: 'nowrap', padding: 4 }} onSubmit={e => {
                  e.preventDefault(); const label = renaming.label.trim();
                  if (!label || label === c.label) { setRenaming(null); return; }
                  void run(async () => { if (await patchColumn(c.key, { label })) { say('Column renamed'); setRenaming(null); } });
                }}>
                  <input className="input" autoFocus aria-label={`New name for column ${c.label}`} value={renaming.label} onChange={e => setRenaming({ key: c.key, label: e.target.value })} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setRenaming(null); } }} />
                  <button className="btn sm" type="submit">Save</button>
                </form>
                ) :
                <div key={c.key} className="hstack" style={{ flexWrap: 'nowrap', gap: 0 }}>
                  <button className="menu-item" aria-label={`${c.visible ? 'Hide' : 'Show'} column ${c.label}`} onClick={() => patchColumn(c.key, { visible: !c.visible })}>{c.visible ? <Eye size={16} /> : <EyeOff size={16} className="faint" />}<span className="grow" style={{ opacity: c.visible ? 1 : 0.5 }}>{c.label}</span>{c.custom && <Chip>custom</Chip>}</button>
                  <button className="icon-btn sm bare" aria-label={`Rename column ${c.label}`} onClick={() => setRenaming({ key: c.key, label: c.label })}><Pencil size={15} /></button>
                  {c.custom && <button className="icon-btn sm bare" aria-label={`Remove column ${c.label}`} onClick={() => { removeColumn(c.key); say('Column removed'); }}><X size={16} /></button>}
                </div>
              ))}
              <hr className="hair" style={{ margin: '8px 0' }} />
              <form className="hstack" style={{ flexWrap: 'nowrap', padding: 4 }} onSubmit={e => { e.preventDefault(); void addColumn(); }}>
                <input className="input" aria-label="New column name" placeholder="New column name" value={newCol} onChange={e => setNewCol(e.target.value)} /><button type="submit" className="btn sm primary" disabled={busy}>Add</button>
              </form>
            </Popover>
          </div>
        </div>
        <div className="fx" data-testid="formula-bar" aria-label="Formula bar">
          <span className="addr" data-testid="fx-addr">{addr}</span><span className="fxl">fx</span>
          <span className={`val ${editing ? 'editing' : ''}`} data-testid="fx-value" aria-live="polite" aria-label="Selected cell value">{editing ? draft : (selCell.edit ? selCell.raw : selCell.text) || ' '}</span>
        </div>
        <div className="xl-wrap" ref={wrapRef} data-testid="budget-sheet" onKeyDown={onGridKey}>
          <table className="xl" role="grid" aria-label="Wedding budget" style={{ width: tableW }}>
            <colgroup><col style={{ width: RN_W }} />{cols.map(c => <col key={c.key} style={{ width: c.w }} />)}<col style={{ width: ACT_W }} /></colgroup>
            <thead>
              <tr className="letters"><th className="rn" aria-hidden /> {cols.map((c, i) => <th key={c.key} className={i === 0 ? 'fc' : ''} data-testid="col-letter">{letter(i)}</th>)}<th /></tr>
              <tr className="names"><th className="rn">1</th>{cols.map((c, i) => <th key={c.key} className={`${i === 0 ? 'fc' : ''} ${c.num ? 'r' : ''}`}>{c.label}</th>)}<th /></tr>
            </thead>
            <tbody>
              {rows.map(row => {
                const cls = row.kind === 'item' ? '' : row.kind;
                const rn = <td className="rn" aria-hidden>{sheetNo(row.id)}</td>;
                if (row.kind === 'add') {
                  return (
                    <tr key={row.id} className="add">{rn}
                      <td className="fc"><button type="button" className="xl-link" aria-label={`Add item to ${row.cat.name}`} onClick={() => { const id = addItem(row.cat.id); setSel({ rid: 'item-' + id, col: 0 }); focusCell('item-' + id, 0); }}><Plus size={15} /> Add item</button></td>
                      {cols.slice(1).map(c => <td key={c.key} />)}<td />
                    </tr>
                  );
                }
                return (
                  <tr key={row.id} className={cls} data-row={row.id}>
                    {rn}
                    {cols.map((c, ci) => cellEl(row, c, ci))}
                    <td className="act">
                      {row.kind === 'cat' && <>
                        <select className="own" aria-label={`Whose budget is ${row.cat.name}`} value={row.cat.ownerId ?? ''}
                          onChange={e => { const v = (e.target.value || null) as MemberId | null; patchCategory(row.cat.id, { ownerId: v }); say(v ? `${row.cat.name} is now ${shortName(v)}'s` : `${row.cat.name} is shared`); }}>
                          <option value="">Shared</option>
                          {partners.map(id => <option key={id} value={id}>{shortName(id)}'s</option>)}
                        </select>
                        <button type="button" aria-label={`Add item to ${row.cat.name}`} title="Add item" onClick={() => { setCollapsed(x => ({ ...x, [row.cat.id]: false })); const id = addItem(row.cat.id); setSel({ rid: 'item-' + id, col: 0 }); focusCell('item-' + id, 0); }}><ListPlus size={17} /></button>
                        <button type="button" aria-label={`Delete category ${row.cat.name}`} title="Delete category" onClick={() => setDelCat(row.cat)}><Trash2 size={16} /></button></>}
                      {row.kind === 'item' && <>
                        <button type="button" aria-label={`Add payment to ${row.item.name}`} title="Add payment" onClick={() => { const pid = addPayment(row.cat.id, row.item.id); const idx = row.item.payments.length; if (idx === 0) { setSel({ rid: row.id, col: Math.max(1, cols.findIndex(c => c.key === 'spent')) }); } else { setSel({ rid: 'pay-' + pid, col: Math.max(1, cols.findIndex(c => c.key === 'spent')) }); } say('Payment added'); }}><Plus size={17} /></button>
                        <button type="button" aria-label={`Delete ${row.item.name}`} title="Delete item" onClick={() => { deleteItem(row.cat.id, row.item.id); say('Item deleted'); }}><Trash2 size={16} /></button></>}
                      {row.kind === 'pay' && <button type="button" aria-label={`Delete payment ${row.n} of ${row.item.name}`} title="Delete payment" onClick={() => { deletePayment(row.cat.id, row.item.id, row.pay.id); say('Payment deleted'); }}><Trash2 size={16} /></button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {categories.length === 0 && <Empty title="No categories yet" text="Add your first budget line." />}
      </section>
      {showMockOnlyTools && <section>
        <ScrollHeading title="Needs attention" />
        {insights.filter(i => i.scope === 'budget').map((i, k) => <div key={k} className="insight"><Chip tone={i.severity === 'warn' ? 'rose' : 'sage'}>{i.severity === 'warn' ? 'Attention' : 'Info'}</Chip><span>{i.text}</span></div>)}
      </section>}
      <Confirm open={!!delCat} title={`Delete “${delCat?.name}”?`} text="The category, its items and their payments will be removed." onYes={() => { if (delCat) { deleteCategory(delCat.id); say('Category deleted'); } }} onClose={() => setDelCat(null)} />
    </Page>
  );
}

/** A Coordinator's part of the budget (docs/access.md): the sources of the sides they look after, never the sheet. */
export function ContributionsPage() {
  const { sources, contributions, sourceTotals } = useStore();
  return (
    <Page>
      <PageHead title="Contributions" sub="What the side you look after has pledged towards the wedding, and how much of it has been paid. The couple keep the rest of the budget." />
      <section style={{ maxWidth: 760 }}>
        {sources.length ? <Sources sources={sources} pledgeOf={id => contributions.find(c => c.sourceId === id)?.amount ?? null} totalsOf={src => sourceTotals?.[src.id] ?? { pledged: 0, paid: 0 }} />
          : <Empty title="Nothing here yet" text="The couple haven't kept a source for your side." />}
      </section>
    </Page>
  );
}

/** Where money comes from: each source's pledge (editable, blank while not
 * known) against what it has paid, with rename and reorder; only partners add and remove. */
function Sources({ sources, pledgeOf, totalsOf }: { sources: Source[]; pledgeOf: (id: string) => number | null; totalsOf: (s: Source) => { pledged: number; paid: number } }) {
  const { addSource, renameSource, moveSource, removeSource, setPledge, say } = useStore();
  const isPartner = useIsPartner();
  const [name, setName] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [pledges, setPledges] = useState<Record<string, string>>({});
  const savePledge = (src: Source) => {
    const draft = pledges[src.id];
    if (draft === undefined) return;
    const amount = rupees(draft);
    if (Number.isNaN(amount)) say(NOT_RUPEES);
    else if (amount !== pledgeOf(src.id)) setPledge(src.id, amount);
    setPledges(p => { const { [src.id]: _, ...rest } = p; return rest; });
  };
  return (
    <div className="stack" data-testid="sources">
      <div className="rows">
        {sources.map((src, i) => {
          const t = totalsOf(src);
          const pledge = pledgeOf(src.id);
          return (
            <div key={src.id} className="row wrap-m" data-testid="source-row" style={{ alignItems: 'flex-start' }}>
              <div className="grow stack s">
                {renaming?.id === src.id ? (
                  <form className="hstack" style={{ flexWrap: 'nowrap' }} onSubmit={e => { e.preventDefault(); const n = renaming.name.trim(); if (n && n !== src.name) renameSource(src.id, n); setRenaming(null); }}>
                    <input className="input" autoFocus aria-label={`New name for ${src.name}`} value={renaming.name} onChange={e => setRenaming({ id: src.id, name: e.target.value })} onKeyDown={e => { if (e.key === 'Escape') setRenaming(null); }} />
                    <button className="btn sm" type="submit">Save</button>
                  </form>
                ) : <b>{src.name}</b>}
                <div className="small mute"><span data-testid="source-paid">{inr(t.paid)}</span> paid of <span data-testid="source-pledged">{inr(t.pledged)}</span> pledged</div>
                <Bar pct={t.pledged ? Math.min(100, (t.paid / t.pledged) * 100) : 0} tone={src.side === 'bride' ? 'gold' : src.side === 'groom' ? 'sage' : ''} />
              </div>
              <input className="input num" style={{ width: 120 }} inputMode="numeric" placeholder="Not known" aria-label={`Pledged by ${src.name}`}
                value={pledges[src.id] ?? (pledge === null ? '' : String(pledge))}
                onChange={e => setPledges(p => ({ ...p, [src.id]: e.target.value }))}
                onBlur={() => savePledge(src)} onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />
              <div className="hstack" style={{ gap: 0, flexWrap: 'nowrap' }}>
                {(isPartner || sources.length > 1) && <>
                <button className="icon-btn sm bare" aria-label={`Move ${src.name} up`} disabled={i === 0} onClick={() => moveSource(src.id, -1)}><ChevronUp size={15} /></button>
                <button className="icon-btn sm bare" aria-label={`Move ${src.name} down`} disabled={i === sources.length - 1} onClick={() => moveSource(src.id, 1)}><ChevronDown size={15} /></button></>}
                <button className="icon-btn sm bare" aria-label={`Rename source ${src.name}`} onClick={() => setRenaming({ id: src.id, name: src.name })}><Pencil size={15} /></button>
                {isPartner && <button className="icon-btn sm bare" aria-label={`Remove source ${src.name}`} onClick={() => removeSource(src.id)}><X size={16} /></button>}
              </div>
            </div>
          );
        })}
      </div>
      {isPartner && <form className="hstack" style={{ flexWrap: 'nowrap' }} onSubmit={e => { e.preventDefault(); if (name.trim() && addSource(name)) { setName(''); say('Source added'); } }}>
        <input className="input" aria-label="New source name" placeholder="Add a source, e.g. Savings" value={name} onChange={e => setName(e.target.value)} />
        <button type="submit" className="btn sm primary">Add source</button>
      </form>}
    </div>
  );
}
