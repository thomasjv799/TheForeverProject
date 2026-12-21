import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import { Church, Plus } from 'lucide-react';
import type { WeddingFunction } from '@mock';
import { functionPresets } from '../data/extra';
import { usesApi } from '../data/source';
import { useSession } from '../session';
import { useStore } from '../store';
import { KasavuRule, Field, EASE } from '../components/ui';

/**
 * Onboarding (#37): the Partner who created the Workspace sets up the wedding
 * the first time they sign in. Each step saves as it is completed, so leaving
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
];

export default function Onboarding() {
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const due = useSession(s => s.me?.onboarding === 'workspace');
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

  const asked = Number(params.get('step'));
  const at = Number.isInteger(asked) && asked >= 1 && asked <= STEPS.length ? asked - 1 : -1;  // -1: the welcome
  const go = (i: number) => setParams(i < 0 ? {} : { step: String(i + 1) });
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
    const last = at === STEPS.length - 1;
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
  const step = at >= 0 ? STEPS[at] : null;

  return (
    <div className="onb">
      <div className="onb-art"><div style={{ position: 'absolute', bottom: 40, left: 48, right: 48 }}><KasavuRule style={{ marginBottom: 20, width: 200 }} /><p className="verse" style={{ fontSize: 26 }}>Plan together. Prepare individually. Grow together.</p></div></div>
      <main className="onb-main">
        <div className="hstack" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
          <span className="brand"><span className="brand-mark"><Church size={18} /></span><span className="brand-name">The Forever Project</span></span>
          <button type="button" className="btn ghost sm" onClick={() => void end(true)} disabled={busy} data-testid="onb-skip">Skip setup</button>
        </div>
        {step && <div>
          <div className="progress-dots" aria-hidden>{STEPS.map((s, i) => <i key={s.id} className={i <= at ? 'on' : ''} />)}</div>
          <div className="eyebrow" style={{ marginTop: 10 }}>Step {at + 1} of {STEPS.length} · {step.title}</div>
        </div>}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={step?.id ?? 'welcome'} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.25, ease: EASE }} className="stack l" style={{ flex: 1 }}>
            {!step && <>
              <h1 className="display" style={{ fontSize: 'clamp(34px, 4.4vw, 54px)' }}>Welcome. Let's set up your wedding.</h1>
              <p className="mute" style={{ fontSize: 17, maxWidth: 520 }}>{STEPS.length} short steps. Everything is saved as you go, and anything you don't know yet can wait: you can change it all later.</p>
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
