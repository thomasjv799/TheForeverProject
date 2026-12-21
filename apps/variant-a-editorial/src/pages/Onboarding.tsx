import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Church, Eye, Plus, X } from 'lucide-react';
import { inr, type Goal, type MemberId, type WeddingFunction } from '@mock';
import * as onboardingApi from '@data/onboardingApi';
import { slug } from '@data/apiBase';
import { functionPresets, prepPresets, templateCategories } from '../data/extra';
import { parseMoney } from '../lib';
import { usesApi } from '../data/source';
import { useSession } from '../session';
import { uid, useStore } from '../store';
import { KasavuRule, Field, EASE } from '../components/ui';

/**
 * Onboarding (#37): the Partner who created the Workspace sets up the wedding
 * the first time they sign in. The invited Partner gets PERSONAL_STEPS instead
 * (#39): their personal Target, then personal prep; Skip or Finish records
 * their personal steps (POST /me/onboarding). Mock mode shows those with
 * `?flow=personal`. Each step saves as it is completed, so leaving
 * halfway keeps what was entered; the step is in the address (`?step=2`), so a
 * reload or the browser's Back lands on it again. Skip, or finishing the last
 * step, ends Onboarding for the Workspace (POST /workspace/onboarding).
 *
 * To add a step, append it to STEPS: a title, and a component that renders its
 * fields and passes its save to `footer` (resolve false to stay on the step).
 */
interface StepProps { footer: (save: () => Promise<boolean>) => ReactNode }
interface Step { id: string; title: string; Body: (p: StepProps) => ReactNode }

const STEPS: Step[] = [
  { id: 'functions', title: 'Functions', Body: FunctionsStep },
  { id: 'dates', title: 'Dates and venues', Body: DatesStep },
  { id: 'budget', title: 'Budget', Body: BudgetStep },
  { id: 'sources', title: 'Sources', Body: SourcesStep },
  { id: 'invite', title: 'Invite your partner', Body: InviteStep },
  { id: 'prep', title: 'Personal prep', Body: PrepStep },
];

/** The invited Partner's own two steps (#39); never the couple's. */
const PERSONAL_STEPS: Step[] = [
  { id: 'target', title: 'Your budget', Body: TargetStep },
  { id: 'prep', title: 'Personal prep', Body: PrepStep },
];

export default function Onboarding() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const due = useSession(s => s.me?.onboarding);
  const name = useSession(s => s.me?.member.short ?? s.me?.member.name?.split(' ')[0]);
  const endOnboarding = useSession(s => s.endOnboarding);
  const loadCalendar = useStore(s => s.loadCalendar);
  const set = useStore(s => s.set);
  const say = useStore(s => s.say);
  const [busy, setBusy] = useState(false);
  // The steps start from what is saved, so wait for the functions and the workspace (api mode).
  const [ready, setReady] = useState(!usesApi);
  useEffect(() => { if (usesApi) void loadCalendar().then(() => setReady(true)); }, [loadCalendar]);

  // Coordinators, Helpers, the invited Partner, and anyone once it's over: straight to the app.
  if (usesApi && !due) return <Navigate to="/" replace />;
  const personal = usesApi ? due === 'personal' : params.get('flow') === 'personal';
  const STEPS_NOW = personal ? PERSONAL_STEPS : STEPS;

  const asked = Number(params.get('step'));
  const at = Number.isInteger(asked) && asked >= 1 && asked <= STEPS_NOW.length ? asked - 1 : -1;  // -1: the welcome
  const go = (i: number) => setParams({ ...(i >= 0 && { step: String(i + 1) }), ...(!usesApi && personal && { flow: 'personal' }) });
  const end = async (skipped: boolean) => {
    setBusy(true);
    const ok = await endOnboarding(skipped);
    setBusy(false);
    if (!ok) { say(`Couldn't ${skipped ? 'skip' : 'finish'} setting up. Try again.`); return; }
    set({ onboarded: true });
    void loadCalendar();
    nav('/', { replace: true });
  };
  const footer = (save: () => Promise<boolean>) => {
    const last = at === STEPS_NOW.length - 1;
    const next = async () => {
      setBusy(true);
      const saved = await save().finally(() => setBusy(false));
      if (!saved) return;
      if (last) await end(false); else go(at + 1);
    };
    return (
      <div className="hstack onb-foot">
        <button type="button" className="btn" onClick={() => go(at - 1)} disabled={busy}>Back</button>
        <button type="button" className="btn primary" onClick={() => void next()} disabled={busy} data-testid="onb-next">{last ? 'Finish' : 'Continue'}</button>
      </div>
    );
  };
  const step = at >= 0 ? STEPS_NOW[at] : null;

  return (
    <div className="onb">
      <div className="onb-art"><div style={{ position: 'absolute', bottom: 40, left: 48, right: 48 }}><KasavuRule style={{ marginBottom: 20, width: 200 }} /><p className="verse" style={{ fontSize: 26 }}>Plan together. Prepare individually. Grow together.</p></div></div>
      <main className="onb-main">
        <div className="hstack" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <span className="brand"><span className="brand-mark"><Church size={18} /></span><span className="brand-name">The Forever Project</span></span>
          <button type="button" className="btn ghost sm" onClick={() => void end(true)} disabled={busy} data-testid="onb-skip">Skip setup</button>
        </div>
        {step && <div>
          <div className="progress-dots" aria-hidden>{STEPS_NOW.map((s, i) => <i key={s.id} className={i <= at ? 'on' : ''} />)}</div>
          <div className="eyebrow" style={{ marginTop: 10 }}>Step {at + 1} of {STEPS_NOW.length} · {step.title}</div>
        </div>}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step?.id ?? 'welcome'} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25, ease: EASE }} className="stack l" style={{ flex: 1 }}>
            {!step && <>
              {personal ? <>
                <h1 className="display" style={{ fontSize: 'clamp(34px, 4.4vw, 54px)' }}>Welcome{name ? `, ${name}` : ''}. Let's set up your side.</h1>
                <p className="mute" style={{ fontSize: 17, maxWidth: 520 }}>Your partner has set up the wedding. Two short steps for you: your own budget, and what you'd like to work on before the day. You can change both later.</p>
              </> : <>
                <h1 className="display" style={{ fontSize: 'clamp(34px, 4.4vw, 54px)' }}>Welcome. Let's set up your wedding.</h1>
                <p className="mute" style={{ fontSize: 17, maxWidth: 520 }}>{STEPS_NOW.length} short steps. Everything is saved as you go, and anything you don't know yet can wait: you can change it all later.</p>
              </>}
              <div><button type="button" className="btn primary" onClick={() => go(0)} data-testid="onb-start">Begin</button></div>
            </>}
            {step && (ready ? <step.Body footer={footer} /> : <p className="mute">Loading…</p>)}
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Step 1: which Functions, and which of them is The wedding. */
function FunctionsStep({ footer }: StepProps) {
  const functions = useStore(s => s.functions);
  const weddingId = useStore(s => s.workspace.weddingFunctionId);
  const createFunction = useStore(s => s.createFunction);
  const deleteFunction = useStore(s => s.deleteFunction);
  const markTheWedding = useStore(s => s.markTheWedding);
  // A pick is a saved Function (id) or one to add on Continue; `key` is stable either way.
  type Pick = { key: string; name: string; id?: string };
  const [picks, setPicks] = useState<Pick[]>(() => functions.map(f => ({ key: f.id, name: f.name, id: f.id })));
  const [wedding, setWedding] = useState<string | null>(weddingId);
  const [custom, setCustom] = useState('');
  const [error, setError] = useState('');
  const picked = (name: string) => picks.find(p => same(p.name, name));
  const toggle = (name: string) => {
    setError('');
    const found = picked(name);
    setPicks(ps => found ? ps.filter(p => p.key !== found.key) : [...ps, { key: `new:${name}`, name }]);
  };
  const add = () => {
    const name = custom.trim();
    if (!name) return;
    if (!picked(name)) setPicks(ps => [...ps, { key: `new:${name}`, name }]);
    setCustom(''); setError('');
  };
  const own = picks.filter(p => !functionPresets.some(n => same(n, p.name)));
  const theWedding = picks.length === 1 ? picks[0].key : picks.some(p => p.key === wedding) ? wedding : null;

  const save = async () => {
    if (!picks.length) { setError('Choose at least one function.'); return false; }
    if (!theWedding) { setError('Choose which function is The wedding.'); return false; }
    for (const f of functions) if (!picks.some(p => p.id === f.id) && !await deleteFunction(f.id)) return false;
    const ids = new Map<string, string>();
    for (const p of picks) {
      const id = p.id ?? (await createFunction(p.name))?.id;
      if (!id) return false;
      ids.set(p.key, id);
    }
    // Saved now: a retry after a later failure mustn't add them twice.
    setPicks(ps => ps.map(p => ({ ...p, id: ids.get(p.key) ?? p.id })));
    const id = ids.get(theWedding)!;
    if (useStore.getState().workspace.weddingFunctionId !== id) await markTheWedding(id);
    return useStore.getState().workspace.weddingFunctionId === id;
  };

  const option = (name: string) => (
    <button type="button" key={name} className={`opt ${picked(name) ? 'on' : ''}`} aria-pressed={!!picked(name)} onClick={() => toggle(name)}><b>{name}</b></button>
  );
  return <>
    <div className="stack s">
      <h2 className="display" style={{ fontSize: 42 }}>Which functions are you having?</h2>
      <p className="mute">Choose all that apply, or add your own. You can rename them later.</p>
    </div>
    <div className="onb-options" role="group" aria-label="Functions">
      {functionPresets.map(option)}
      {own.map(p => option(p.name))}
    </div>
    <form className="hstack" onSubmit={e => { e.preventDefault(); add(); }}>
      <input className="input" style={{ flex: 1, minWidth: 0 }} aria-label="Add your own function" placeholder="Add your own, e.g. Madhuram Vaikkal" value={custom} onChange={e => setCustom(e.target.value)} />
      <button type="submit" className="btn" disabled={!custom.trim()}><Plus size={14} /> Add</button>
    </form>
    {picks.length > 0 && <fieldset className="onb-wedding">
      <legend className="eyebrow">Which one is The wedding?</legend>
      <p className="small mute">The function where you marry. The countdown counts down to it.</p>
      <div className="rows">
        {picks.map(p => <label key={p.key} className="row" style={{ cursor: 'pointer', minHeight: 48 }}>
          <input type="radio" name="the-wedding" checked={theWedding === p.key} onChange={() => { setWedding(p.key); setError(''); }} />
          <span>{p.name}</span>
        </label>)}
      </div>
    </fieldset>}
    {error && <p role="alert" className="small rose">{error}</p>}
    {footer(save)}
  </>;
}

/** "11:00", "11:00 AM" or "6:30 PM" as an <input type=time> value; '' for anything else ("Sunday Mass"). */
function clock(time: string): string {
  const m = /^(\d{1,2}):(\d\d)\s*(AM|PM)?$/i.exec(time.trim());
  if (!m) return '';
  const h = !m[3] ? Number(m[1]) : (Number(m[1]) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0);
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

/** Step 2: each Function's date, time and venue. "Not fixed yet" is ticked while there's no date: ticking it
 * clears the date and time, and giving a date unticks it. */
function DatesStep({ footer }: StepProps) {
  const functions = useStore(s => s.functions);
  const weddingId = useStore(s => s.workspace.weddingFunctionId);
  const updateFunction = useStore(s => s.updateFunction);
  type Row = { date: string; time: string; venue: string; notFixed: boolean };
  const saved = (f: WeddingFunction): Row => ({ date: f.date, time: clock(f.time), venue: f.venue, notFixed: !f.date });
  const [rows, setRows] = useState<Record<string, Row>>(() => Object.fromEntries(functions.map(f => [f.id, saved(f)])));
  const edit = (id: string, p: Partial<Row>) => setRows(rs => ({ ...rs, [id]: { ...rs[id], ...p } }));
  // The wedding first, then the rest as listed.
  const ordered = [...functions].sort((a, b) => Number(b.id === weddingId) - Number(a.id === weddingId));

  const save = async () => {
    for (const f of functions) {
      const r = rows[f.id];
      if (!r) continue;
      const fields = { date: r.notFixed ? null : r.date || null, time: r.notFixed ? null : r.time || null, venue: r.venue.trim() || null };
      const was = saved(f);
      if (fields.date === (was.notFixed ? null : was.date || null) && fields.time === (was.notFixed ? null : was.time || null) && fields.venue === (was.venue.trim() || null)) continue;
      if (!await updateFunction(f.id, fields)) return false;
    }
    return true;
  };

  return <>
    <div className="stack s">
      <h2 className="display" style={{ fontSize: 42 }}>When and where?</h2>
      <p className="mute">Give what you know. If a date isn't fixed yet, say so and add it later.</p>
    </div>
    {!ordered.length && <p className="mute">No functions yet. Go back a step to choose them.</p>}
    <div className="rows">
      {ordered.map(f => {
        const r = rows[f.id] ?? saved(f);
        return (
          <section key={f.id} className="onb-fn" aria-label={f.name}>
            <div className="hstack" style={{ justifyContent: 'space-between' }}>
              <h3 className="display" style={{ fontSize: 22, margin: 0 }}>{f.name}</h3>
              {f.id === weddingId && <span className="chip solid">The wedding</span>}
            </div>
            <div className="onb-fn-when">
              <Field label="Date"><input className="input" type="date" value={r.date} onChange={e => edit(f.id, { date: e.target.value, notFixed: !e.target.value })} /></Field>
              <Field label="Time"><input className="input" type="time" value={r.time} onChange={e => edit(f.id, { time: e.target.value, ...(e.target.value && { notFixed: false }) })} /></Field>
            </div>
            <label className="hstack small" style={{ cursor: 'pointer' }}>
              <input type="checkbox" checked={r.notFixed} onChange={e => edit(f.id, e.target.checked ? { notFixed: true, date: '', time: '' } : { notFixed: false })} /> Not fixed yet
            </label>
            <Field label="Venue"><input className="input" placeholder="Where it is" value={r.venue} onChange={e => edit(f.id, { venue: e.target.value })} /></Field>
          </section>
        );
      })}
    </div>
    {footer(save)}
  </>;
}

/** An amount as typed: null when blank (not known yet). */
const amountOf = (typed: string): number | null => typed.trim() ? parseMoney(typed) : null;
const typed = (n: number | null | undefined) => n == null ? '' : String(n);

/** The budget sheet as the API has it, before a step builds its fields from it (api mode). */
function useBudgetLoaded() {
  return useStore(s => !usesApi || s.budgetTotals !== null);
}

/** Who the viewer is on the sheet: their member (api mode), or the demo viewer (mock mode). */
function useSelf(): { self: MemberId; also: string | undefined } {
  const id = useSession(s => s.me?.member.id);
  const viewer = useStore(s => s.viewer);
  return usesApi && id ? { self: slug(id), also: id } : { self: viewer, also: undefined };
}

/** Step 3: the combined Target, the template's categories with planned amounts, and the viewer's personal Target. */
function BudgetStep({ footer }: StepProps) {
  return useBudgetLoaded() ? <BudgetPlan footer={footer} /> : <p className="mute">Loading…</p>;
}

function BudgetPlan({ footer }: StepProps) {
  const categories = useStore(s => s.categories);
  const targets = useStore(s => s.budgetTargets);
  const { addCategory, patchCategory, deleteCategory, setTargets, startBudgetSave } = useStore.getState();
  const { self, also } = useSelf();
  const savedPersonal = targets.personal[self] ?? (also ? targets.personal[also as MemberId] : null) ?? null;
  type Row = { on: boolean; amount: string };
  const [rows, setRows] = useState<Record<string, Row>>(() => Object.fromEntries(templateCategories.map(t => {
    const saved = categories.find(c => same(c.name, t.name));
    return [t.name, { on: !!saved, amount: typed(saved?.budget) }];
  })));
  const [combined, setCombined] = useState(typed(targets.combined));
  const [personal, setPersonal] = useState(typed(savedPersonal));
  const edit = (name: string, p: Partial<Row>) => setRows(rs => ({ ...rs, [name]: { ...rs[name], ...p } }));
  const planned = templateCategories.reduce((sum, t) => sum + (rows[t.name].on ? amountOf(rows[t.name].amount) ?? 0 : 0), 0);
  const target = amountOf(combined);

  const save = async () => {
    const done = startBudgetSave();
    const st = useStore.getState();
    const change: { combined?: number | null; personal?: number | null } = {};
    if (target !== st.budgetTargets.combined) change.combined = target;
    if (amountOf(personal) !== savedPersonal) change.personal = amountOf(personal);
    if (Object.keys(change).length) setTargets(change);
    // Against what's saved, by name, so Continue again (after Back, or a failure) adds nothing twice.
    for (const t of templateCategories) {
      const r = rows[t.name];
      const saved = st.categories.find(c => same(c.name, t.name));
      const budget = amountOf(r.amount) ?? 0;
      if (r.on && !saved) addCategory({ name: t.name, budget, ...(t.personal && { ownerId: self }) });
      else if (r.on && saved && saved.budget !== budget) patchCategory(saved.id, { budget });
      else if (!r.on && saved && !saved.items.length) deleteCategory(saved.id);
    }
    return done();
  };

  return <>
    <div className="stack s">
      <h2 className="display" style={{ fontSize: 42 }}>Plan the budget</h2>
      <p className="mute">A Target for the whole wedding, then the lines you need from the budget template and what you plan for each. Leave anything you don't know yet.</p>
    </div>
    <Field label="Combined Target"><input className="input num" inputMode="numeric" placeholder="For the whole wedding, e.g. 1200000" value={combined} onChange={e => setCombined(e.target.value)} /></Field>
    <div className="rows" role="group" aria-label="Budget categories">
      {templateCategories.map(t => {
        const r = rows[t.name];
        const used = categories.find(c => same(c.name, t.name))?.items.length;
        return (
          <div key={t.name} className="row onb-line">
            <label className="hstack grow" style={{ cursor: 'pointer', flexWrap: 'nowrap', minWidth: 0 }}>
              <input type="checkbox" aria-label={t.name} checked={r.on} disabled={!!used} onChange={e => edit(t.name, { on: e.target.checked })} />
              <span style={{ minWidth: 0 }}>{t.name}{t.personal && <span className="chip" style={{ marginLeft: 8 }}>Yours</span>}</span>
            </label>
            <input className="input num onb-amount" inputMode="numeric" aria-label={`Planned for ${t.name}`} placeholder={String(t.budget)} value={r.amount}
              onChange={e => edit(t.name, { amount: e.target.value, ...(e.target.value.trim() && { on: true }) })} />
          </div>
        );
      })}
    </div>
    <p className="small mute" data-testid="onb-planned">{inr(planned)} planned{target !== null ? ` of the ${inr(target)} Target` : ''}{target !== null && planned > target ? <span className="rose"> · {inr(planned - target)} over</span> : null}</p>
    <Field label="Your personal Target"><input className="input num" inputMode="numeric" placeholder="Optional, for the lines that are yours" value={personal} onChange={e => setPersonal(e.target.value)} /></Field>
    <p className="small mute" style={{ marginTop: -16 }}>Lines marked Yours are your own budget. Your partner sees them and your Target, so the sheet adds up.</p>
    {footer(save)}
  </>;
}

/** Step 4: the Sources (seeded with the couple and both families), and what each has pledged, where known. */
function SourcesStep({ footer }: StepProps) {
  return useBudgetLoaded() ? <SourcesPlan footer={footer} /> : <p className="mute">Loading…</p>;
}

function SourcesPlan({ footer }: StepProps) {
  const sources = useStore(s => s.sources);
  const contributions = useStore(s => s.contributions);
  const { addSource, renameSource, removeSource, setPledge, removeContribution, startBudgetSave } = useStore.getState();
  // A row is a saved source (id) or one to add on Continue; `key` is stable either way.
  type Row = { key: string; id?: string; name: string; amount: string };
  const [rows, setRows] = useState<Row[]>(() => sources.map(x => ({
    key: x.id, id: x.id, name: x.name, amount: typed(contributions.find(c => c.sourceId === x.id)?.amount),
  })));
  const [adding, setAdding] = useState('');
  const [error, setError] = useState('');
  const edit = (key: string, p: Partial<Row>) => { setError(''); setRows(rs => rs.map(r => r.key === key ? { ...r, ...p } : r)); };
  const add = () => {
    const name = adding.trim();
    if (!name) return;
    const taken = rows.find(r => same(r.name, name));
    if (taken) { setError(`There is already a source called ${taken.name}.`); return; }
    setRows(rs => [...rs, { key: `new:${name}:${rs.length}`, name, amount: '' }]);
    setAdding(''); setError('');
  };

  const save = async () => {
    if (rows.some(r => !r.name.trim())) { setError('Give every source a name, or remove it.'); return false; }
    const dup = rows.find((r, i) => rows.some((o, j) => j < i && same(o.name, r.name)));
    if (dup) { setError(`There is already a source called ${dup.name.trim()}.`); return false; }
    const st = useStore.getState();
    const gone = st.sources.filter(x => !rows.some(r => r.id === x.id));
    const paid = gone.find(x => st.categories.some(c => c.items.some(i => i.payments.some(p => p.sourceId === x.id))));
    if (paid) { setError(`${paid.name} is used by payments on the budget sheet, so it can't be removed here.`); return false; }
    const done = startBudgetSave();
    for (const x of gone) {
      for (const c of st.contributions.filter(c => c.sourceId === x.id)) removeContribution(c.id);
      removeSource(x.id);
    }
    const ids = new Map<string, string>();
    for (const r of rows) {
      const saved = r.id ? st.sources.find(x => x.id === r.id) : undefined;
      if (saved && saved.name !== r.name.trim()) renameSource(saved.id, r.name);
      const id = saved?.id ?? addSource(r.name);
      if (!id) return false;
      ids.set(r.key, id);
      const amount = amountOf(r.amount);
      const pledge = useStore.getState().contributions.find(c => c.sourceId === id);
      if (pledge ? pledge.amount !== amount : amount !== null) setPledge(id, amount);
    }
    // Saved now: a retry after a later failure mustn't add them twice.
    setRows(rs => rs.map(r => ({ ...r, id: ids.get(r.key) ?? r.id })));
    return done();
  };

  return <>
    <div className="stack s">
      <h2 className="display" style={{ fontSize: 42 }}>Where is the money coming from?</h2>
      <p className="mute">The Sources paying for the wedding, and what each has pledged. Rename them to suit your families, and leave an amount blank if it isn't known yet.</p>
    </div>
    <div className="rows" role="group" aria-label="Sources">
      {rows.map(r => (
        <div key={r.key} className="row onb-line">
          <input className="input grow" style={{ minWidth: 0 }} aria-label="Source name" value={r.name} onChange={e => edit(r.key, { name: e.target.value })} />
          <input className="input num onb-amount" inputMode="numeric" aria-label={`Contribution from ${r.name.trim() || 'this source'}`} placeholder="Not known yet" value={r.amount} onChange={e => edit(r.key, { amount: e.target.value })} />
          <button type="button" className="icon-btn sm bare" aria-label={`Remove ${r.name.trim() || 'this source'}`} onClick={() => { setError(''); setRows(rs => rs.filter(o => o.key !== r.key)); }}><X size={16} /></button>
        </div>
      ))}
    </div>
    <form className="hstack" onSubmit={e => { e.preventDefault(); add(); }}>
      <input className="input" style={{ flex: 1, minWidth: 0 }} aria-label="Add a source" placeholder="Add a source, e.g. Savings" value={adding} onChange={e => setAdding(e.target.value)} />
      <button type="submit" className="btn" disabled={!adding.trim()}><Plus size={14} /> Add</button>
    </form>
    {error && <p role="alert" className="small rose">{error}</p>}
    {footer(save)}
  </>;
}

/** "₹4,50,000", "450000" or "4.5L" as rupees; null for blank; NaN for anything else. */
function rupees(text: string): number | null {
  const t = text.replace(/[₹,\s]/g, '').toLowerCase();
  if (!t) return null;
  const m = /^(\d+(?:\.\d+)?)(l|lakh|lakhs|cr|crore)?$/.exec(t);
  if (!m) return NaN;
  const n = Number(m[1]) * (m[2]?.startsWith('c') ? 1e7 : m[2] ? 1e5 : 1);
  return Math.round(n);
}

/** The invited Partner's step 1 (#39): their optional personal Target, compared with their own budget lines. */
function TargetStep({ footer }: StepProps) {
  const myId = useSession(s => s.me?.member.id);
  const viewer = useStore(s => s.viewer);
  const mockTarget = useStore(s => s.budgetTargets.personal[viewer] ?? null);
  const setTargets = useStore(s => s.setTargets);
  const [was, setWas] = useState<number | null | undefined>(usesApi ? undefined : mockTarget);
  const [text, setText] = useState(usesApi ? '' : mockTarget == null ? '' : String(mockTarget));
  const [error, setError] = useState('');
  useEffect(() => {
    if (!usesApi || !myId) return;
    onboardingApi.personalTarget(myId).then(t => { setWas(t); setText(t == null ? '' : String(t)); }, () => setWas(null));
  }, [myId]);

  const save = async () => {
    const amount = rupees(text);
    if (Number.isNaN(amount)) { setError('Enter an amount in rupees, like 450000 or 4.5L, or leave it empty.'); return false; }
    if (amount === was) return true;
    if (!usesApi) { setTargets({ personal: amount }); return true; }
    try { await onboardingApi.setPersonalTarget(amount); setWas(amount); return true; }
    catch { setError("Couldn't save your Target. Try again."); return false; }
  };

  return <>
    <div className="stack s">
      <h2 className="display" style={{ fontSize: 42 }}>Your own budget</h2>
      <p className="mute">An optional Target for what you'll spend on yourself: your attire, your grooming. Your partner sees it too, and it counts towards the wedding's total.</p>
    </div>
    {was === undefined ? <p className="mute">Loading…</p> : <Field label="Your personal Target (₹)">
      <input className="input" inputMode="decimal" aria-label="Your personal Target" placeholder="e.g. 4.5L, or leave empty" value={text} onChange={e => { setText(e.target.value); setError(''); }} data-testid="onb-personal-target" />
    </Field>}
    {error && <p role="alert" className="small rose">{error}</p>}
    {footer(save)}
  </>;
}

/** Step 5 (#39): invite the other Partner by email, or leave it empty to skip. A pending Invite is shown, not sent twice. */
function InviteStep({ footer }: StepProps) {
  const myId = useSession(s => s.me?.member.id);
  const [state, setState] = useState<onboardingApi.PartnerState | null>(usesApi ? null : { kind: 'none' });
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!usesApi || !myId) return;
    onboardingApi.partnerState(myId).then(setState, () => setState({ kind: 'none' }));
  }, [myId]);

  const change = async () => {
    if (state?.kind !== 'invited') return;
    if (usesApi) {
      try { await onboardingApi.revokeInvite(state.invite.id); } catch { setError("Couldn't cancel that invite. Try again."); return; }
    }
    setEmail(state.invite.email);
    setState({ kind: 'none' });
  };
  const save = async () => {
    const to = email.trim();
    if (state?.kind !== 'none' || !to) return true;  // joined, invited already, or skipped
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { setError('Enter a valid email address.'); return false; }
    if (!usesApi) { setState({ kind: 'invited', invite: { id: uid('inv'), email: to } }); return true; }
    try { setState({ kind: 'invited', invite: await onboardingApi.invitePartner(to) }); return true; }
    catch (e) { setError((e as Error).message || "Couldn't send the invite. Try again."); return false; }
  };

  return <>
    <div className="stack s">
      <h2 className="display" style={{ fontSize: 42 }}>Invite your partner</h2>
      <p className="mute">They join when they sign in with Google on this email, and set up their own side. Not ready? Leave it empty and invite them later from Members & settings.</p>
    </div>
    {!state && <p className="mute">Loading…</p>}
    {state?.kind === 'joined' && <p className="banner sage" data-testid="onb-partner-joined">{state.name} has joined already.</p>}
    {state?.kind === 'invited' && <div className="row" style={{ justifyContent: 'space-between' }} data-testid="onb-partner-invited">
      <span>Invited <b>{state.invite.email}</b></span>
      <button type="button" className="btn ghost sm" onClick={() => void change()}>Change</button>
    </div>}
    {state?.kind === 'none' && <Field label="Your partner's email">
      <input className="input" type="email" autoComplete="off" aria-label="Your partner's email" placeholder="name@example.com" value={email} onChange={e => { setEmail(e.target.value); setError(''); }} data-testid="onb-partner-email" />
    </Field>}
    {error && <p role="alert" className="small rose">{error}</p>}
    {footer(save)}
  </>;
}

/** Personal prep (#39): each pick becomes a Visible goal in the Partner's My space, which they can edit or
 * delete there. Picks start from their own goals so far, so Back and Continue add nothing twice. */
function PrepStep({ footer }: StepProps) {
  const creating = useSession(s => s.me?.onboarding !== 'personal');
  const recordPersonalSteps = useSession(s => s.recordPersonalSteps);
  const goals = useStore(s => s.goals);
  const viewer = useStore(s => s.viewer);
  const weddingDate = useStore(s => s.workspace.weddingDate);
  const loadMySpace = useStore(s => s.loadMySpace);
  const saveGoal = useStore(s => s.saveGoal);
  const deleteGoal = useStore(s => s.deleteGoal);
  const [ready, setReady] = useState(!usesApi);
  useEffect(() => { if (usesApi) void loadMySpace().then(() => setReady(true)); }, [loadMySpace]);
  return ready ? <PrepPicks {...{ footer, creating, recordPersonalSteps, goals: goals.filter(g => g.owner === viewer), weddingDate, saveGoal, deleteGoal }} /> : <><p className="mute">Loading…</p>{footer(async () => false)}</>;
}

function PrepPicks({ footer, creating, recordPersonalSteps, goals, weddingDate, saveGoal, deleteGoal }: StepProps & {
  creating: boolean; recordPersonalSteps: () => Promise<boolean>; goals: Goal[]; weddingDate: string;
  saveGoal: (g: Goal, isNew: boolean) => Promise<void>; deleteGoal: (id: string) => void;
}) {
  const say = useStore(s => s.say);
  type Pick = { key: string; title: string; id?: string };
  const [picks, setPicks] = useState<Pick[]>(() => goals.map(g => ({ key: g.id, title: g.title, id: g.id })));
  const [custom, setCustom] = useState('');
  const picked = (title: string) => picks.find(p => same(p.title, title));
  const toggle = (title: string) => {
    const found = picked(title);
    setPicks(ps => found ? ps.filter(p => p.key !== found.key) : [...ps, { key: `new:${title}`, title }]);
  };
  const add = () => {
    const title = custom.trim();
    if (!title) return;
    if (!picked(title)) setPicks(ps => [...ps, { key: `new:${title}`, title }]);
    setCustom('');
  };
  const own = picks.filter(p => !prepPresets.some(n => same(n, p.title)));

  const save = async () => {
    for (const g of goals) if (!picks.some(p => p.id === g.id)) deleteGoal(g.id);
    const today = new Date().toISOString().slice(0, 10);
    const by = weddingDate && weddingDate > today ? weddingDate : new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10);
    for (const p of picks.filter(x => !x.id)) {
      const goal: Goal = { id: uid('gl'), owner: useStore.getState().viewer, title: p.title, current: 0, target: 10, unit: '', visibility: 'visible', startDate: today, targetDate: by, period: '', milestones: [] };
      try { await saveGoal(goal, true); }
      catch (e) { say(`Couldn't add ${p.title}: ${(e as Error).message}`); return false; }
      // Saved now: a retry after a later failure mustn't add it twice.
      const saved = useStore.getState().goals.find(g => g.title === p.title && g.owner === useStore.getState().viewer);
      setPicks(ps => ps.map(x => x.key === p.key ? { ...x, id: saved?.id ?? goal.id } : x));
    }
    if (creating) return recordPersonalSteps();
    return true;
  };

  const option = (title: string) => (
    <button type="button" key={title} className={`opt ${picked(title) ? 'on' : ''}`} aria-pressed={!!picked(title)} onClick={() => toggle(title)}><b>{title}</b></button>
  );
  return <>
    <div className="stack s">
      <h2 className="display" style={{ fontSize: 42 }}>Your personal prep</h2>
      <p className="mute">What would you like to work on before the day? Each one becomes a goal in My space, where you can set a target, edit it or delete it.</p>
    </div>
    <p className="banner" data-testid="onb-prep-visibility"><Eye size={16} aria-hidden style={{ flexShrink: 0 }} /><span>Visible to your partner: they see each goal's title and progress, read-only. You can make any goal Private in My space; then they see only that it counts in your progress.</span></p>
    <div className="onb-options" role="group" aria-label="Personal prep">
      {prepPresets.map(option)}
      {own.map(p => option(p.title))}
    </div>
    <form className="hstack" onSubmit={e => { e.preventDefault(); add(); }}>
      <input className="input" style={{ flex: 1, minWidth: 0 }} aria-label="Add your own" placeholder="Add your own, e.g. Learn to dance" value={custom} onChange={e => setCustom(e.target.value)} />
      <button type="submit" className="btn" disabled={!custom.trim()}><Plus size={14} /> Add</button>
    </form>
    {footer(save)}
  </>;
}
