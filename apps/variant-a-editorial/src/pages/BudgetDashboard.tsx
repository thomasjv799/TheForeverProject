/**
 * The budget at a glance (#64): what's planned, committed and paid, whose part it is and who pays, each panel
 * filtering the others. It reads the same lines the sheet edits; the sums are in budgetView.ts.
 *
 * A panel leaves out its own filter, so the other choices stay there to pick, and marks what is picked. A Source is
 * on payments, not lines, so picking one shows the lines it has paid into, with their whole figures. What is picked is
 * in the address, so it is still there after a visit to the sheet, a reload or Back.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, ChevronDown, TriangleAlert, X } from 'lucide-react';
import { daysUntil, inr, lakh, urgency } from '@mock';
import type { Member, MemberId, WeddingSide } from '@mock';
import { useStore, useDuePayments, type DuePayment } from '../store';
import { linesOf, NO_SOURCE, paidBy, sum, ticks, whose, type Figures, type Line, type Part } from '../budgetView';
import { Page, PageHead, Chip, Empty, Popover, Seg, useSaving } from '../components/ui';
import { TargetField } from '../components/TargetField';
import { dayMonth, toneColor } from '../lib';
import '../styles/budget-dashboard.css';

const CRORE = 1e7;
/** "No source" in the address. */
const NONE = 'none';
const percent = (n: number, of: number) => of > 0 ? `${Math.round((n / of) * 100)}%` : '';
const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
/** What's left, in words when there is less than nothing. */
const leftText = (n: number) => n < 0 ? `${inr(-n)} over` : inr(n);

/* ---------- the exact figures, on hover and on keyboard focus ---------- */
type TipRows = [label: string, value: string, key?: string][];
interface Tip { el: HTMLElement; title: string; rows: TipRows }

function useTip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const hide = () => setTip(null);
  // A mark that has gone (its row unpicked) never says the pointer left it.
  useEffect(() => { if (tip && !tip.el.isConnected) setTip(null); });
  const on = (title: string, rows: TipRows) => ({
    onPointerEnter: (e: PointerEvent<HTMLElement>) => { if (e.pointerType === 'mouse') setTip({ el: e.currentTarget, title, rows }); },
    onPointerLeave: hide,
    onFocus: (e: FocusEvent<HTMLElement>) => { if (e.currentTarget.matches(':focus-visible')) setTip({ el: e.currentTarget, title, rows }); },
    onBlur: hide,
  });
  return { on, node: tip && <TipBox tip={tip} onClose={hide} /> };
}

/** Beside its mark, on the body so nothing clips it. Hidden from screen readers: the mark's own label says the same. */
function TipBox({ tip, onClose }: { tip: Tip; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState<CSSProperties>({ visibility: 'hidden' });
  useEffect(() => {
    const place = () => {
      const mark = tip.el.getBoundingClientRect(), box = ref.current!.getBoundingClientRect();
      const above = mark.top - box.height - 8;
      setAt({
        left: Math.min(window.innerWidth - box.width - 12, Math.max(12, mark.left + mark.width / 2 - box.width / 2)),
        top: above > 72 ? above : mark.bottom + 8,
      });
    };
    place();
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('scroll', place, true); window.addEventListener('keydown', key);
    return () => { window.removeEventListener('scroll', place, true); window.removeEventListener('keydown', key); };
  }, [tip]); // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(
    <div ref={ref} className="bd-tip" style={at} aria-hidden data-testid="budget-tip">
      <b>{tip.title}</b>
      <dl>{tip.rows.map(([label, value, key]) => <div key={label}><dt>{key && <i className={`bd-key ${key}`} />}{label}</dt><dd>{value}</dd></div>)}</dl>
    </div>, document.body);
}

/* ---------- marks ---------- */
/** Planned as a band, with committed and paid as thinner bars inside it; what's past planned in the warning colour. */
function Bullet({ f, max, big, marker, grid, delay = 0, noOver }: { f: Pick<Figures, 'planned' | 'committed' | 'paid'>; max: number; big?: boolean; marker?: { at: number; label: string }; grid?: number[]; delay?: number; /** Past the band is fine: a Source may pay more than it pledged. */ noOver?: boolean }) {
  const w = (n: number) => `${max > 0 ? Math.max(0, Math.min(100, (n / max) * 100)) : 0}%`;
  const most = Math.max(f.committed, f.paid);
  return (
    <span className={`bd-bullet ${big ? 'big' : ''}`} style={{ '--delay': `${delay}ms` } as CSSProperties} aria-hidden>
      {grid?.map(t => <i key={t} className="gridline" style={{ left: w(t) }} />)}
      <i className="b planned" style={{ width: w(f.planned) }} />
      <i className="b committed" style={{ width: w(f.committed) }} />
      {!noOver && most > f.planned && <i className="b over" style={{ left: w(f.planned), width: `calc(${w(most)} - ${w(f.planned)})` }} />}
      <i className="b paid" style={{ width: w(f.paid) }} />
      {marker && <i className="marker" style={{ left: w(marker.at) }}><span className={marker.at / max > 0.6 ? 'before' : ''}>{marker.label}</span></i>}
    </span>
  );
}

const Legend = ({ items }: { items: [key: string, label: string][] }) => (
  <ul className="bd-legend">{items.map(([k, label]) => <li key={k}><i className={`bd-key ${k}`} aria-hidden />{label}</li>)}</ul>
);

const Panel = ({ id, title, sub, aside, children }: { id: string; title: string; sub?: ReactNode; aside?: ReactNode; children: ReactNode }) => (
  <section className={`bd-panel ${id}`} data-testid={`panel-${id}`} aria-labelledby={`bd-${id}`}>
    <header><div><h2 id={`bd-${id}`}>{title}</h2>{sub && <p>{sub}</p>}</div>{aside}</header>
    {children}
  </section>
);

/* ---------- the page ---------- */
export function BudgetDashboard({ views }: { views: ReactNode }) {
  const { categories, sources, contributions, budgetTotals, budgetTargets, members, viewer, setTargets, say } = useStore();
  const tip = useTip();
  const [params, setParams] = useSearchParams();
  const partSwitch = useRef<HTMLDivElement>(null);
  // A pick can add the filters above, or lengthen a panel: what was pressed stays under the pointer. `pressed` lasts
  // one click, and `anchor` is the one that made a pick.
  const pressed = useRef<{ el: Element; top: number } | null>(null), anchor = useRef<typeof pressed.current>(null);

  const partners = members.filter(m => m.role === 'owner');
  const inUrl = params.get('part');
  const part: Part | 'all' = inUrl === 'shared' ? 'shared' : partners.find(m => m.id === inUrl)?.id ?? 'all';
  const lineId = params.get('line'), sourceId = params.get('source') === NONE ? NO_SOURCE : params.get('source');
  /** One call for everything a pick changes: each starts from the address as it was drawn. */
  const pick = (p: { part?: Part | 'all'; line?: string | null; source?: string | null }) => { anchor.current = pressed.current; setParams(was => {
    const next = new URLSearchParams(was);
    const put = (key: string, v: string | null) => v === null ? next.delete(key) : next.set(key, v);
    if (p.part !== undefined) put('part', p.part === 'all' ? null : p.part);
    if (p.line !== undefined) put('line', p.line);
    if (p.source !== undefined) put('source', p.source === NO_SOURCE ? NONE : p.source);
    return next;
  }, { replace: true }); };
  const setLine = (id: string | null) => pick({ line: id });
  const press = (e: MouseEvent) => { const el = (e.target as Element).closest('button'); pressed.current = el && { el, top: el.getBoundingClientRect().top }; };
  useLayoutEffect(() => {
    const was = anchor.current; anchor.current = null;
    const by = was?.el.isConnected ? was.el.getBoundingClientRect().top - was.top : 0;
    if (Math.abs(by) > 1) window.scrollBy({ top: by, behavior: 'instant' });
  }, [params]);
  const onSheet = new URLSearchParams(params); onSheet.set('view', 'sheet');
  // Groom's then bride's once both are said; otherwise in the order they joined.
  const order = [...partners].sort((a, b) => Number(whose(b, partners) === "Groom's") - Number(whose(a, partners) === "Groom's"));
  const partName = (p: Part) => { const m = partners.find(x => x.id === p); return m ? `${whose(m, partners)} part` : 'Shared'; };
  const colour = (p: Part) => p === 'shared' ? 'shared' : partners.findIndex(m => m.id === p) === 0 ? 'one' : 'two';

  const lines = linesOf(categories, partners, budgetTotals?.lines);
  // A pick that is no longer there (a line deleted, a Source removed) stops counting.
  const line = lines.find(l => l.id === lineId);
  const source = sourceId === NO_SOURCE ? { id: NO_SOURCE, name: 'No source' } : sources.find(s => s.id === sourceId);
  const inPart = (l: Line) => part === 'all' || l.part === part;
  const inLine = (l: Line) => !line || l.id === line.id;
  const inSource = (l: Line) => !source || (l.bySource[source.id] ?? 0) > 0;

  const shown = lines.filter(l => inPart(l) && inLine(l) && inSource(l));
  const now = sum(shown);
  const picked = !!line || !!source;
  const target = picked || part === 'shared' ? null : part === 'all' ? budgetTargets.combined : budgetTargets.personal[part] ?? null;

  const pickPart = (p: Part | 'all') => pick({ part: p, ...(line && p !== 'all' && line.part !== p ? { line: null } : {}) });
  const pickSource = (id: string | null) => pick({ source: id, ...(id !== null && line && !line.bySource[id] ? { line: null } : {}) });
  /** Taking a filter off takes its button away: focus moves on first, to the next one or back to the part switch. */
  const off = (e: MouseEvent<HTMLElement>, then: () => void) => {
    const chip = e.currentTarget, all = [...chip.parentElement!.querySelectorAll<HTMLElement>('.chip')].filter(c => c !== chip);
    const next = chip.classList.contains('chip') && all.length ? all.find(c => chip.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) ?? all[all.length - 1]
      : partSwitch.current?.querySelector<HTMLElement>('[role=tab]');
    next?.focus({ preventScroll: true });
    then();
  };
  const clear = () => pick({ part: 'all', line: null, source: null });
  const chips: [string, () => void][] = [
    ...(part !== 'all' ? [[partName(part), () => pickPart('all')] as [string, () => void]] : []),
    ...(line ? [[line.name, () => setLine(null)] as [string, () => void]] : []),
    ...(source ? [[source.id === NO_SOURCE ? 'Paid with no source' : `Paid by ${source.name}`, () => pick({ source: null })] as [string, () => void]] : []),
  ];
  /** All a Source has pledged, the server's sum in api mode; null while no amount is known. */
  const pledgeOf = (id: string) => {
    const known = contributions.filter(c => c.sourceId === id && c.amount !== null);
    return known.length ? budgetTotals?.sources[id]?.pledged ?? known.reduce((a, c) => a + c.amount!, 0) : null;
  };
  // A line can be paid from several Sources, and its figures stay whole when one is picked.
  const through = source && (source.id === NO_SOURCE ? 'Lines with a payment that has no source, with all that was paid on them' : `Lines ${source.name} has paid into, with all that was paid on them`);
  const saveTarget = (p: { combined?: number | null; personal?: number | null }) =>
    void setTargets(p).then(ok => { if (ok) say(Object.values(p)[0] === null ? 'Target cleared' : 'Target saved'); });

  return (
    <Page className="bd">
      <PageHead title="Budget" sub="Where the money stands. Pick a line, a part or a source to see the rest of the page through it; edit on the sheet.">{views}</PageHead>

      <div className="bd-bar">
        <div ref={partSwitch} className="bd-switch"><Seg label="Whose part" value={part} onChange={pickPart}
          options={[{ id: 'all' as Part | 'all', label: 'Combined' }, ...order.map(p => ({ id: p.id as Part | 'all', label: <>{whose(p, partners)}<span className="word"> part</span></> }))]} /></div>
        <Sides partners={partners} />
        <p className="sr" role="status">{chips.length > 0 && `Filtered by ${chips.map(c => c[0]).join(', ')}: ${count(shown.length, 'line')}, ${inr(now.planned)} planned, ${inr(now.paid)} paid.`}</p>
      </div>

      <div className="bd-body" onClickCapture={press} onClick={() => { pressed.current = null; }}>
      {chips.length > 0 && <div className="bd-chips" data-testid="budget-filters">
        {chips.map(([label, remove]) => <button key={label} type="button" className="chip btnlike" aria-label={`Remove filter: ${label}`} onClick={e => off(e, remove)}><span>{label}</span> <X size={14} /></button>)}
        <button type="button" className="btn sm ghost" onClick={e => off(e, clear)}>Clear</button>
      </div>}

      <Headline f={now} target={target} tip={tip.on}
        aim={picked ? `on ${count(shown.length, 'line')}` : part === 'shared' ? 'on the lines you share'
          : part === 'all' ? <>{target === null ? 'no Target yet' : 'against a Target of'} <TargetField label="Combined Target" value={budgetTargets.combined} onSave={v => saveTarget({ combined: v })} /></>
          : part === viewer ? <>{target === null ? 'no personal Target yet' : 'against my Target of'} <TargetField label="My personal Target" value={target} onSave={v => saveTarget({ personal: v })} /></>
          : target === null ? 'no personal Target set' : `against a Target of ${inr(target)}`}
        paidNote={source && source.id !== NO_SOURCE ? `${inr(paidBy(shown, source.id))} from ${source.name}` : source ? `${inr(paidBy(shown, NO_SOURCE))} with no source` : undefined} />

      {lines.length === 0
        ? <Empty title="No budget lines yet" text="Add a line for each thing you'll spend on, such as food or photography. What's planned, committed and paid will show here."
            action={<Link className="btn primary" to="/budget?view=sheet">Open the sheet to add one</Link>} />
        : null}

      <div className="bd-grid">
        <div className="bd-col">
          {lines.length > 0 && <Lines lines={lines.filter(l => inPart(l) && inSource(l))} picked={line?.id} onPick={setLine} tip={tip.on} partName={partName} colour={colour} sub={through || 'Largest planned first'}
            none={source ? `${source.id === NO_SOURCE ? 'Every payment here has a source' : `${source.name} hasn't paid for any of these lines yet`}.` : `No lines here yet. On the sheet, choose whose a line is.`} />}
          <Payers sources={sources} pledges={Object.fromEntries(sources.map(s => [s.id, pledgeOf(s.id)]))}
            lines={lines.filter(l => inPart(l) && inLine(l))} scoped={part !== 'all' || !!line} loose={paidBy(lines, NO_SOURCE) > 0} sheet={`/budget?${onSheet}#sources`} planned={sum(lines).planned} picked={source?.id} onPick={pickSource} tip={tip.on} />
        </div>
        <div className="bd-col">
          {lines.length > 0 && <Parts lines={lines.filter(l => inLine(l) && inSource(l))} parts={[...order.map(p => p.id as Part), 'shared']} partners={partners}
            picked={part} onPick={pickPart} sub={through || "A line is its owner's, or shared"} tip={tip.on} partName={partName} colour={colour} />}
          {lines.length > 0 && <Over lines={lines.filter(l => inPart(l) && inSource(l))} some={part !== 'all' || !!source} picked={line?.id} onPick={setLine} />}
          <Upcoming filtered={chips.length > 0} />
        </div>
      </div>
      </div>
      {tip.node}
    </Page>
  );
}

type TipOn = ReturnType<typeof useTip>['on'];

/* ---------- headline figures ---------- */
function Headline({ f, target, aim, paidNote, tip }: { f: Figures; target: number | null; aim: ReactNode; paidNote?: string; tip: TipOn }) {
  const max = Math.max(f.planned, f.committed, f.paid, target ?? 0);
  const long = max >= CRORE ? 'long' : '';
  const gap = target === null ? null : target - f.planned;
  const past = (n: number) => n > f.planned && <span className="bd-warn"><TriangleAlert size={14} aria-hidden /> {inr(n - f.planned)} more than planned</span>;
  const rows: TipRows = [['Planned', inr(f.planned), 'planned'], ['Committed', inr(f.committed), 'committed'], ['Paid', inr(f.paid), 'paid'], ['Left', leftText(f.left)], ...(target === null ? [] : [['Target', inr(target), 'target'] as [string, string, string]])];
  return (
    <section className="bd-head" data-testid="budget-headline" aria-label="Headline figures">
      <dl className={long}>
        <div><dt><i className="bd-key planned" aria-hidden />Planned</dt><dd data-testid="head-planned">{inr(f.planned)}</dd><dd className="note">{aim}</dd></div>
        <div><dt><i className="bd-key committed" aria-hidden />Committed</dt><dd data-testid="head-committed">{inr(f.committed)}</dd>
          <dd className="note">{past(f.committed) || (f.planned ? `${percent(f.committed, f.planned)} of what's planned` : 'to items on the sheet')}</dd></div>
        <div><dt><i className="bd-key paid" aria-hidden />Paid</dt><dd data-testid="head-paid">{inr(f.paid)}</dd>{past(f.paid) && <dd className="note">{past(f.paid)}</dd>}{(paidNote || !past(f.paid)) && <dd className="note">{paidNote ?? (f.committed ? `${percent(f.paid, f.committed)} of what's committed` : 'nothing committed yet')}</dd>}</div>
        <div><dt>{f.left < 0 ? 'Overspent' : 'Left'}</dt><dd data-testid="head-left" className={f.left < 0 ? 'bad' : ''}>{inr(Math.abs(f.left))}</dd><dd className="note">{f.left < 0 ? 'paid beyond what was planned' : 'planned and not yet paid'}</dd></div>
      </dl>
      {max > 0 && <div className="bd-rail" role="img" tabIndex={0} aria-label={rows.map(([k, v]) => `${k} ${v}`).join(', ')} {...tip('Against the plan', rows)}>
        <Bullet big f={f} max={max} marker={target === null ? undefined : { at: target, label: `Target ${lakh(target)}` }} />
      </div>}
      {gap !== null && <p className="bd-verdict" data-testid="head-target">{gap < 0 ? <span className="bd-warn"><TriangleAlert size={15} aria-hidden /> The plan is {inr(-gap)} over the Target</span> : gap === 0 ? 'The plan uses the whole Target' : <>{inr(gap)} of the Target is still to plan</>}</p>}
    </section>
  );
}

/* ---------- lines ---------- */
const FIRST = 8;
function Lines({ lines, picked, onPick, tip, partName, colour, sub, none }: { sub: string; lines: Line[]; picked?: string; onPick: (id: string | null) => void; tip: TipOn; partName: (p: Part) => string; colour: (p: Part) => string; none: string }) {
  const [all, setAll] = useState(false);
  const [table, setTable] = useState(false);
  // Unpicked from its own row: the row stays, so neither the pointer nor the keyboard loses its place.
  const [kept, setKept] = useState<string | null>(null);
  const sorted = [...lines].sort((a, b) => b.planned - a.planned || b.committed - a.committed);
  // The picked line always shows, however small.
  const list = all ? sorted : sorted.filter((l, i) => i < FIRST || l.id === picked || l.id === kept);
  const axis = ticks(Math.max(0, ...lines.map(l => Math.max(l.planned, l.committed, l.paid))));
  const max = axis[axis.length - 1];
  const wide = lines.some(l => l.over >= CRORE || l.planned >= CRORE) ? 'wide' : '';
  return (
    <Panel id="lines" title="By budget line" sub={sub}
      aside={lines.length > 0 && <button type="button" className="bd-link" aria-pressed={table} onClick={() => setTable(t => !t)}>{table ? 'Show as chart' : 'Show as table'}</button>}>
      {lines.length === 0 ? <p className="bd-none">{none}</p> : table ? (
        <div className="bd-scroll" tabIndex={0} role="region" aria-label="Budget lines as a table">
          <table className="bd-table">
            <thead><tr><th scope="col">Line and whose</th><th scope="col">Planned</th><th scope="col">Committed</th><th scope="col">Paid</th><th scope="col">Left</th></tr></thead>
            <tbody>{sorted.map(l => <tr key={l.id}><th scope="row">{l.name}<small>{partName(l.part)}</small></th><td>{inr(l.planned)}</td><td className={l.committed > l.planned ? 'bd-warn' : ''}>{inr(l.committed)}</td><td className={l.paid > l.planned ? 'bd-warn' : ''}>{inr(l.paid)}</td><td>{leftText(l.left)}</td></tr>)}</tbody>
          </table>
        </div>
      ) : <>
        <Legend items={[['planned', 'Planned'], ['committed', 'Committed'], ['paid', 'Paid'], ...(lines.some(l => l.over) ? [['over', 'Over what was planned'] as [string, string]] : [])]} />
        <div className={`bd-axis ${wide}`} aria-hidden><span className="plot">{axis.map(t => <i key={t} style={{ left: `${max ? (t / max) * 100 : 0}%` }}>{t ? lakh(t) : '0'}</i>)}</span></div>
        <div className={`bd-lines ${wide} ${picked ? 'has-pick' : ''}`}>
          {list.map((l, i) => {
            const on = picked === l.id;
            return (
              <button key={l.id} type="button" className={`bd-line ${on ? 'on' : ''}`} data-testid="budget-line" aria-pressed={on} onClick={() => { setKept(on ? l.id : null); onPick(on ? null : l.id); }}
                aria-label={`${l.name}, ${partName(l.part)}: planned ${inr(l.planned)}, committed ${inr(l.committed)}, paid ${inr(l.paid)}${l.over ? `, over by ${inr(l.over)}` : ''}`}
                {...tip(l.name, [['Planned', inr(l.planned), 'planned'], ['Committed', inr(l.committed), 'committed'], ['Paid', inr(l.paid), 'paid'], ['Left', leftText(l.left)], ...(l.over ? [['Over by', inr(l.over), 'over'] as [string, string, string]] : []), ['Whose', partName(l.part), colour(l.part)]])}>
                <span className="name"><i className={`bd-key ${colour(l.part)}`} aria-hidden /><span>{l.name}</span></span>
                <Bullet f={l} max={max} grid={axis} delay={i * 45} />
                <span className="fig">{inr(l.planned)}{l.over > 0 && <small className="bd-warn"><TriangleAlert size={12} aria-hidden /> {inr(l.over)} over</small>}</span>
                {on && <span className="more" data-testid="line-figures"><span>Committed <b>{inr(l.committed)}</b></span><span>Paid <b>{inr(l.paid)}</b></span><span>{l.left < 0 ? 'Overspent' : 'Left'} <b>{inr(Math.abs(l.left))}</b></span></span>}
              </button>
            );
          })}
        </div>
        {sorted.length > FIRST && <button type="button" className="bd-link more" onClick={() => { setKept(null); setAll(a => !a); }}>{all ? `Show the largest ${FIRST}` : `Show all ${sorted.length} lines`}</button>}
      </>}
    </Panel>
  );
}

/* ---------- parts ---------- */
function Parts({ lines, parts, partners, picked, onPick, sub, tip, partName, colour }: { sub: string; lines: Line[]; parts: Part[]; partners: Member[]; picked: Part | 'all'; onPick: (p: Part | 'all') => void; tip: TipOn; partName: (p: Part) => string; colour: (p: Part) => string }) {
  const all = sum(lines);
  const rows = parts.map(p => ({ p, f: sum(lines.filter(l => l.part === p)), n: lines.filter(l => l.part === p).length }));
  const mark = (p: Part) => picked === 'all' ? '' : picked === p ? 'on' : 'off';
  const rowTip = ({ p, f, n }: (typeof rows)[number]) => tip(partName(p), [['Planned', inr(f.planned)], ['Committed', inr(f.committed)], ['Paid', inr(f.paid)], ['Left', leftText(f.left)], ['Share of the plan', percent(f.planned, all.planned) || 'none'], ['Lines', String(n)]]);
  return (
    <Panel id="parts" title="Whose part" sub={sub}>
      {all.planned > 0 && <div className="bd-stack" aria-hidden>
        {rows.filter(r => r.f.planned > 0).map(r => <i key={r.p} className={`${colour(r.p)} ${mark(r.p)}`} style={{ flexGrow: r.f.planned }} onClick={() => onPick(picked === r.p ? 'all' : r.p)} {...rowTip(r)} />)}
      </div>}
      <div className={`bd-parts ${Math.max(all.planned, all.committed, all.paid) >= CRORE ? 'long' : ''}`}>
        <div className="head" aria-hidden><span /><span>Planned</span><span>Committed</span><span>Paid</span></div>
        {rows.map(r => {
          const m = partners.find(x => x.id === r.p);
          return (
            <button key={r.p} type="button" className={mark(r.p)} data-testid={`part-${r.p}`} aria-pressed={picked === r.p} onClick={() => onPick(picked === r.p ? 'all' : r.p)}
              aria-label={`${partName(r.p)}: planned ${inr(r.f.planned)}, committed ${inr(r.f.committed)}, paid ${inr(r.f.paid)}`} {...rowTip(r)}>
              <span className="name"><i className={`bd-key ${colour(r.p)}`} aria-hidden /><span>{partName(r.p)}<small>{[m && whose(m, partners) !== `${m.short}'s` && m.short, percent(r.f.planned, all.planned)].filter(Boolean).join(' · ')}</small></span></span>
              <span>{inr(r.f.planned)}</span><span>{inr(r.f.committed)}</span><span>{inr(r.f.paid)}</span>
            </button>
          );
        })}
        <div className="total" data-testid="part-total"><span>Combined</span><span>{inr(all.planned)}</span><span>{inr(all.committed)}</span><span>{inr(all.paid)}</span></div>
      </div>
    </Panel>
  );
}

/* ---------- who pays ---------- */
function Payers({ sources, pledges, lines, scoped, loose, sheet, planned, picked, onPick, tip }: { sources: { id: string; name: string }[]; pledges: Record<string, number | null>; lines: Line[]; scoped: boolean; /** Some payment has no Source, whatever is picked. */ loose: boolean; sheet: string; planned: number; picked?: string; onPick: (id: string | null) => void; tip: TipOn }) {
  const rows = [
    ...sources.map(s => ({ ...s, pledged: pledges[s.id] ?? null, paid: paidBy(lines, s.id) })),
    ...(loose || picked === NO_SOURCE ? [{ id: NO_SOURCE, name: 'No source', pledged: null, paid: paidBy(lines, NO_SOURCE) }] : []),
  ];
  const max = Math.max(0, ...rows.map(r => Math.max(r.pledged ?? 0, r.paid)));
  const pledged = rows.reduce((a, r) => a + (r.pledged ?? 0), 0);
  return (
    <Panel id="payers" title="Who pays" aside={<Link className="bd-link" to={sheet}>Edit sources</Link>}
      sub={scoped ? 'Paid is for what is picked; a pledge is for the whole wedding' : pledged === 0 ? 'No pledges yet' : planned === 0 ? `${inr(pledged)} pledged` : pledged < planned ? `${inr(pledged)} pledged, ${inr(planned - pledged)} short of what's planned` : `${inr(pledged)} pledged, enough for everything planned`}>
      {rows.length === 0 ? <p className="bd-none">No sources yet. Add where the money comes from on the sheet.</p> : <>
        <Legend items={[['planned', 'Pledged'], ['paid', 'Paid']]} />
        <div className={`bd-lines ${picked !== undefined ? 'has-pick' : ''}`}>
          {rows.map((r, i) => {
            const on = picked === r.id;
            return (
              <button key={r.id} type="button" className={`bd-line ${on ? 'on' : ''}`} data-testid="budget-payer" aria-pressed={on} onClick={() => onPick(on ? null : r.id)}
                aria-label={`${r.name}: paid ${inr(r.paid)}, ${r.pledged === null ? 'no pledge' : `pledged ${inr(r.pledged)}`}`}
                {...tip(r.name, [['Paid', inr(r.paid), 'paid'], ['Pledged', r.pledged === null ? 'Not known' : inr(r.pledged), 'planned'], ...(scoped || r.pledged === null ? [] : [[r.paid > r.pledged ? 'Past the pledge' : 'Pledge left', inr(Math.abs(r.pledged - r.paid))] as [string, string]])])}>
                <span className="name"><span>{r.name}</span></span>
                <Bullet f={{ planned: r.pledged ?? 0, committed: 0, paid: r.paid }} max={max} delay={i * 45} noOver />
                <span className="fig">{inr(r.paid)}<small>{r.pledged === null ? 'no pledge' : `of ${inr(r.pledged)}`}</small></span>
              </button>
            );
          })}
        </div>
      </>}
    </Panel>
  );
}

/* ---------- lines running over ---------- */
function Over({ lines, some, picked, onPick }: { lines: Line[]; /** A part or a Source leaves some out. */ some: boolean; picked?: string; onPick: (id: string | null) => void }) {
  const over = lines.filter(l => l.over > 0).sort((a, b) => b.over - a.over);
  const full = lines.filter(l => !l.over && l.planned > 0 && l.committed === l.planned);
  return (
    <Panel id="over" title="Running over" sub={over.length ? `${count(over.length, 'line')}, ${inr(over.reduce((a, l) => a + l.over, 0))} past the plan` : undefined}>
      {over.length === 0
        ? <p className="bd-none"><Check size={16} aria-hidden /> {some ? "None of these lines is past what's planned." : "Nothing is past what's planned."}{full.length > 0 && ` ${full.map(l => l.name).join(' and ')} ${full.length === 1 ? 'has' : 'have'} no room left.`}</p>
        : <div className="bd-over">{over.map(l => (
          <button key={l.id} type="button" aria-pressed={picked === l.id} onClick={() => onPick(picked === l.id ? null : l.id)}>
            <span>{l.name}<small>{l.paid > l.committed ? 'Paid' : 'Committed'} {inr(Math.max(l.paid, l.committed))} of {inr(l.planned)} planned</small></span>
            <b className="bd-warn"><TriangleAlert size={14} aria-hidden /> {inr(l.over)}</b>
          </button>))}</div>}
    </Panel>
  );
}

/* ---------- upcoming payments ---------- */
const SOON = 5;
function Upcoming({ filtered }: { filtered: boolean }) {
  const { list, markPaid } = useDuePayments();
  const say = useStore(s => s.say);
  const [busy, run] = useSaving();
  const [all, setAll] = useState(false);
  const owed = list.filter(p => !p.paid);
  const total = (ps: DuePayment[]) => ps.reduce((a, p) => a + p.amount, 0);
  const month = owed.filter(p => daysUntil(p.due) <= 30);
  const when = (p: DuePayment) => { const d = daysUntil(p.due); return p.paid ? 'paid' : d < 0 ? `${count(-d, 'day')} overdue` : d === 0 ? 'today' : d === 1 ? 'tomorrow' : `in ${d} days`; };
  return (
    <Panel id="upcoming" title="Upcoming payments" aside={<Link className="bd-link" to="/vendors">Vendors</Link>}
      sub={owed.length ? `${inr(total(owed))} to vendors, ${inr(total(month))} of it due within 30 days` : undefined}>
      {filtered && owed.length > 0 && <p className="bd-aside">Vendor payments aren't tied to a budget line, so these are for the whole wedding.</p>}
      {list.length === 0 ? <p className="bd-none">No payments due. Add instalments to a vendor and they'll show here.</p>
        : <div className="bd-due">{(all ? list : list.slice(0, SOON)).map(p => (
          <div key={p.id} className={`row ${p.paid ? 'done' : ''}`}>
            <i className="bd-key dot" style={{ background: p.paid ? 'var(--faint)' : toneColor[urgency(p.due) === 'past' ? 'now' : urgency(p.due)] }} aria-hidden />
            <div className="grow"><b>{p.vendor}</b><small>{p.instalment} · {dayMonth(p.due)} · <span className={!p.paid && daysUntil(p.due) < 0 ? 'bd-warn' : ''}>{when(p)}</span></small></div>
            <span className="num">{inr(p.amount)}</span>
            {p.paid ? <Chip tone="sage"><Check size={12} /> Paid</Chip>
              : <button type="button" className="btn sm" disabled={busy} aria-label={`Mark paid: ${p.vendor}, ${p.instalment}`} onClick={() => void run(async () => { if (await markPaid(p)) say(`${p.vendor} marked paid`); })}>Mark paid</button>}
          </div>))}</div>}
      {list.length > SOON && <button type="button" className="bd-link more" onClick={() => setAll(a => !a)}>{all ? 'Show fewer' : `Show all ${list.length} payments`}</button>}
    </Panel>
  );
}

/* ---------- who is the bride and who the groom ---------- */
/** Names the parts. Nothing else in the app asks, and it can stay unsaid. */
function Sides({ partners }: { partners: Member[] }) {
  const { setWeddingSide, say } = useStore();
  const [open, setOpen] = useState(false);
  const [busy, run] = useSaving();
  const trigger = useRef<HTMLButtonElement>(null);
  const choices: [WeddingSide | null, string][] = [['bride', 'Bride'], ['groom', 'Groom'], [null, 'Not said']];
  const choose = (id: MemberId, side: WeddingSide | null) => void run(async () => { if (await setWeddingSide(id, side)) say('Saved'); });
  return (
    <div style={{ position: 'relative' }} onKeyDown={e => { if (e.key === 'Escape' && open) { setOpen(false); trigger.current?.focus(); } }}>
      <button ref={trigger} type="button" className="btn sm ghost" data-pop-trigger aria-haspopup="dialog" aria-expanded={open} data-testid="wedding-sides" onClick={() => setOpen(o => !o)}>Bride and groom <ChevronDown size={15} /></button>
      <Popover open={open} onClose={() => setOpen(false)} align="left" style={{ width: 320, maxWidth: 'calc(100vw - 32px)' }}>
        <div className="bd-sides" role="dialog" aria-label="Bride and groom">
          {partners.map(p => (
            <div key={p.id} role="group" aria-label={`${p.short} is the`}>
              <b>{p.short}</b>
              <div className="seg">{choices.map(([side, label]) => <button key={label} type="button" aria-disabled={busy} className={(p.weddingSide ?? null) === side ? 'on' : ''} aria-pressed={(p.weddingSide ?? null) === side} onClick={() => choose(p.id, side)}>{label}</button>)}</div>
            </div>))}
          <p>This names the parts of the budget. Without it, or if you're both the same, they go by your names.</p>
        </div>
      </Popover>
    </div>
  );
}
