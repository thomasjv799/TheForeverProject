import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, CornerDownRight, Plus, X } from 'lucide-react';
import { ApiProblem } from '@api/client';
import { fmtDate, todayISO } from '@mock';
import type { Decision, DecisionLinkType } from '@mock';
import { usesApi } from '../data/source';
import type { Slice } from '../loads';
import { useStore, uid } from '../store';
import { shortName, useCouple } from '../people';
import { Needs } from '../components/Needs';
import { Avatars, Drawer, Empty, Field, Page, PageHead, ScrollHeading, useSaving } from '../components/ui';
import { Confirm, RowActions } from '../components/forms';

/* ---- what a decision is about ---- */
const LINKS: Record<DecisionLinkType, { name: string; which: string; slice: Slice; to: (id: string) => string }> = {
  vendor: { name: 'Vendor', which: 'Which vendor', slice: 'vendors', to: id => `/vendors/${id}` },
  function: { name: 'Function', which: 'Which function', slice: 'functions', to: id => `/events/${id}` },
  task: { name: 'Task', which: 'Which task', slice: 'tasks', to: id => `/tasks?task=${id}` },
  budgetCategory: { name: 'Budget line', which: 'Which budget line', slice: 'budget', to: id => `/budget?view=sheet&line=${id}` },
};
const linkTypes = Object.keys(LINKS) as DecisionLinkType[];

/** The items of one kind a decision can be about. */
function useLinkable(type: DecisionLinkType): { id: string; label: string }[] {
  const { vendors, functions, tasks, categories } = useStore();
  if (type === 'task') return tasks.map(t => ({ id: t.id, label: t.title }));
  return (type === 'vendor' ? vendors : type === 'function' ? functions : categories).map(x => ({ id: x.id, label: x.name }));
}

/** The API names the item, and sends no link once it's gone; in mock mode it's looked up here. */
function LinkedItem({ link }: { link: NonNullable<Decision['link']> }) {
  const items = useLinkable(link.type);
  const label = usesApi ? link.label : items.find(x => x.id === link.id)?.label;
  if (!label) return null;
  return <Link className="dec-link small" data-testid="decision-link" to={LINKS[link.type].to(link.id)}><CornerDownRight size={14} aria-hidden /><span><span className="mute">{LINKS[link.type].name}</span> {label}</span></Link>;
}

/* ---- the page ---- */
/** `typed`: a date the person entered, kept while they change the choice. `at`: where the cursor starts, if not at the question. */
interface Editing { d: Decision; before?: Decision; tried?: boolean; typed?: string | null; at?: 'choice' | 'options' }
const blank = (): Decision => ({ id: uid('dc'), question: '', options: [], chosenOptionId: null, deciders: [], date: null, reason: '', link: null });
const newOption = () => ({ id: uid('do'), label: '' });

export default function Decisions() {
  const { decisions, deleteDecision, say } = useStore();
  const [edit, setEdit] = useState<Editing | null>(null);
  const [del, setDel] = useState<Decision | null>(null);
  const open = decisions.filter(d => d.chosenOptionId === null);
  const made = decisions.filter(d => d.chosenOptionId !== null).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''));
  const add = () => setEdit({ d: { ...blank(), options: [newOption(), newOption()] } });
  /** Straight to the options: to mark one, or to write some when there are none. */
  const choose = (d: Decision) => setEdit(d.options.length ? { d, before: d, at: 'choice' } : { d: { ...d, options: [newOption(), newOption()] }, before: d, at: 'options' });
  const rows = (list: Decision[]) => list.map(d => <DecisionRow key={d.id} d={d} onEdit={() => setEdit({ d, before: d })} onChoose={() => choose(d)} onDelete={() => setDel(d)} />);
  return (
    <Page>
      <PageHead title="Decisions" sub="What you're weighing, what you chose, and why.">{decisions.length > 0 && <button className="btn primary" data-testid="add-decision" onClick={add}><Plus size={15} /> Log a decision</button>}</PageHead>
      {open.length > 0 && <section data-testid="open-decisions"><ScrollHeading title="Still open" aside={<span className="small mute">{open.length}</span>} />{rows(open)}</section>}
      {made.length > 0 && <section data-testid="made-decisions"><ScrollHeading title="Decided" aside={<span className="small mute">{made.length}</span>} />{rows(made)}</section>}
      {decisions.length === 0 && <Empty title="No decisions logged" text="Log one you've made, or one you're still weighing: the church, the caterer, the guest cut-off." action={<button className="btn primary" data-testid="add-decision" onClick={add}><Plus size={15} /> Log a decision</button>} />}
      <DecisionForm edit={edit} setEdit={setEdit} />
      <Confirm open={!!del} title={`Delete “${del?.question}”?`} onYes={() => { if (del) { deleteDecision(del.id); say('Decision deleted'); } }} onClose={() => setDel(null)} />
    </Page>
  );
}

function DecisionRow({ d, onEdit, onChoose, onDelete }: { d: Decision; onEdit: () => void; onChoose: () => void; onDelete: () => void }) {
  const isOpen = d.chosenOptionId === null;
  const choice = d.options.length ? 'Choose' : 'Add options';
  const who = d.deciders.map(shortName).filter(Boolean).join(' & ');
  return (
    <article className="dec" data-testid="decision-card">
      <div className="dec-main">
        <h3>{d.question}</h3>
        {d.options.length > 0 && <ul className="dec-options">{d.options.map(o => {
          const chosen = o.id === d.chosenOptionId;
          return <li key={o.id} className={chosen ? 'chosen' : ''}>{chosen ? <Check size={16} aria-hidden /> : <i aria-hidden />}<span>{o.label}{chosen && <span className="small"> Chosen</span>}</span></li>;
        })}</ul>}
        {d.reason && <p className="mute dec-reason">{d.reason}</p>}
      </div>
      <div className="dec-side small">
        {d.date && <span>{fmtDate(d.date)}</span>}
        {who && <span className="hstack" style={{ gap: 8 }}><Avatars ids={d.deciders} /> {isOpen ? `${who} to decide` : `Decided by ${who}`}</span>}
        {d.link && <LinkedItem link={d.link} />}
        {isOpen && <span><button type="button" className="btn sm" aria-label={`${choice}: ${d.question}`} onClick={onChoose}>{choice}</button></span>}
      </div>
      <div className="dec-acts"><RowActions name={d.question} onEdit={onEdit} onDelete={onDelete} /></div>
    </article>
  );
}

/* ---- the form ---- */
/** What to fix before saving, by field; an option by its id. A new row left empty is only dropped. */
function problems({ d, before }: Editing): Record<string, string> {
  const wrong: Record<string, string> = {};
  if (!d.question.trim()) wrong.question = 'Write the question you’re deciding.';
  const had = new Set(before?.options.map(o => o.id));
  for (const o of d.options) if (!o.label.trim() && (had.has(o.id) || o.id === d.chosenOptionId)) wrong[o.id] = 'Write this option, or remove it.';
  if (d.chosenOptionId !== null && !d.date) wrong.date = 'Pick the day you decided.';
  else if (d.date && d.date !== before?.date && d.date > todayISO()) wrong.date = 'Pick today or an earlier day.';
  if (d.link && !d.link.id) wrong.link = 'Pick one, or choose Nothing.';
  return wrong;
}

function DecisionForm({ edit, setEdit }: { edit: Editing | null; setEdit: (e: Editing | null) => void }) {
  const { saveDecision, say } = useStore();
  const { members } = useCouple();
  const [busy, run] = useSaving();
  const form = useRef<HTMLFormElement>(null);
  const [attempt, setAttempt] = useState(0);
  // The first field to fix may be scrolled out of sight.
  useEffect(() => { if (attempt) form.current?.querySelector<HTMLElement>('[aria-invalid=true]')?.focus(); }, [attempt]);
  // An option added or removed takes the cursor with it, or it would be lost with the row.
  const next = useRef<string | null>(null);
  useEffect(() => { if (next.current) form.current?.querySelector<HTMLElement>(`[data-focus="${next.current}"]`)?.focus(); next.current = null; });
  const wrong = edit?.tried ? problems(edit) : {};
  const put = (p: Partial<Decision>) => edit && setEdit({ ...edit, d: { ...edit.d, ...p } });
  const save = () => void run(async () => {
    if (!edit) return;
    if (Object.keys(problems(edit)).length) { setEdit({ ...edit, tried: true }); setAttempt(n => n + 1); return; }
    const { d, before } = edit;
    const ready = { ...d, question: d.question.trim(), reason: d.reason.trim(), options: d.options.map(o => ({ ...o, label: o.label.trim() })).filter(o => o.label) };
    try { await saveDecision(ready, before); say(before ? 'Decision saved' : 'Decision logged'); setEdit(null); }
    catch (e) {
      const gone = !!before && e instanceof ApiProblem && e.status === 404;
      say(gone ? 'This decision was deleted, so your changes weren’t saved.' : (e as Error).message);
      if (gone) setEdit(null);
    }
  });
  const d = edit?.d;
  /** A date that was typed stays; without one, the saved choice has its own and another is made today. */
  const choose = (id: string | null) =>
    put({ chosenOptionId: id, date: id === null ? null : edit?.typed ?? (id === edit?.before?.chosenOptionId ? edit.before.date : todayISO()) });
  const addOption = () => {
    if (!d) return;
    const o = newOption();
    next.current = `label-${o.id}`; put({ options: [...d.options, o] });
  };
  const removeOption = (i: number) => {
    if (!d) return;
    const { id } = d.options[i], options = d.options.filter(o => o.id !== id), near = options[i] ?? options[i - 1];
    next.current = near ? `remove-${near.id}` : 'add'; put({ options, ...(d.chosenOptionId === id && { chosenOptionId: null, date: null }) });
  };
  return (
    <Drawer open={!!edit} onClose={() => setEdit(null)} wide title={edit?.before ? 'Edit decision' : 'Log a decision'} label="Decision form"
      foot={edit && <><button className="btn" onClick={() => setEdit(null)}>Cancel</button><button className="btn primary" data-testid="save-decision" disabled={busy} onClick={save}>{edit.before ? 'Save changes' : 'Save decision'}</button></>}>
      {d && <form ref={form} className="stack l dec-form" onSubmit={e => { e.preventDefault(); save(); }}>
        <Field label="Question" error={wrong.question}><input className="input" aria-label="Question" aria-invalid={!!wrong.question} maxLength={300} placeholder="e.g. Which caterer?" value={d.question} onChange={e => put({ question: e.target.value })} autoFocus={!edit.at} /></Field>
        <div className="stack s" role="group" aria-label="Options">
          <span className="tiny mute" style={{ fontWeight: 500 }}>Options. Mark the one you chose.</span>
          {d.options.map((o, i) => (
            <div key={o.id} className="stack s">
              <div className="hstack" style={{ flexWrap: 'nowrap' }}>
                <label className="dec-pick"><input type="radio" name="chosen" className="dec-radio" aria-label={`Chosen option ${i + 1}`} checked={d.chosenOptionId === o.id} onChange={() => choose(o.id)} autoFocus={edit.at === 'choice' && i === 0} /></label>
                <input className="input" data-focus={`label-${o.id}`} autoFocus={edit.at === 'options' && i === 0} aria-label={`Option ${i + 1}`} aria-invalid={!!wrong[o.id]} maxLength={300} value={o.label} onChange={e => put({ options: d.options.map(x => x.id === o.id ? { ...x, label: e.target.value } : x) })} />
                <button type="button" className="icon-btn sm bare" data-focus={`remove-${o.id}`} aria-label={`Remove option ${i + 1}`} onClick={() => removeOption(i)}><X size={16} /></button>
              </div>
              {wrong[o.id] && <span role="alert" className="small rose">{wrong[o.id]}</span>}
            </div>))}
          <label className="hstack small dec-open"><input type="radio" name="chosen" className="dec-radio" checked={d.chosenOptionId === null} onChange={() => choose(null)} /> Still open</label>
          {d.options.length < 20 && <div><button type="button" className="btn sm" data-focus="add" onClick={addOption}><Plus size={15} /> Add option</button></div>}
        </div>
        {d.chosenOptionId !== null && <Field label="Decided on" error={wrong.date}><input className="input" type="date" aria-label="Decision date" aria-invalid={!!wrong.date} max={todayISO()} value={d.date ?? ''} onChange={e => { const date = e.target.value || null; setEdit({ ...edit, typed: date, d: { ...d, date } }); }} /></Field>}
        <div className="stack s" role="group" aria-label="Who decides"><span className="tiny mute" style={{ fontWeight: 500 }}>{d.chosenOptionId === null ? 'Who decides' : 'Decided by'}</span>
          <div className="hstack">{members.filter(m => m.role === 'owner' || edit.before?.deciders.includes(m.id)).map(m => {
            const on = d.deciders.includes(m.id);
            return <button key={m.id} type="button" aria-pressed={on} className={`chip btnlike ${on ? 'on' : ''}`} onClick={() => put({ deciders: on ? d.deciders.filter(x => x !== m.id) : [...d.deciders, m.id] })}>{m.short}</button>;
          })}</div></div>
        <Field label="Why"><textarea className="textarea" aria-label="Reason" maxLength={5000} value={d.reason} onChange={e => put({ reason: e.target.value })} /></Field>
        <LinkPicker link={d.link} onChange={link => put({ link })} error={wrong.link} />
      </form>}
    </Drawer>
  );
}

function LinkPicker({ link, onChange, error }: { link: Decision['link']; onChange: (l: Decision['link']) => void; error?: string }) {
  return (
    <div className="grid2" style={{ gap: 12, alignItems: 'start' }}>
      <Field label="About"><select className="select" aria-label="Linked to" value={link?.type ?? ''} onChange={e => onChange(e.target.value ? { type: e.target.value as DecisionLinkType, id: '' } : null)}>
        <option value="">Nothing</option>{linkTypes.map(t => <option key={t} value={t}>{LINKS[t].name}</option>)}
      </select></Field>
      {link && <Needs slices={[LINKS[link.type].slice]}><LinkItems key={link.type} link={link} onChange={onChange} error={error} /></Needs>}
    </div>
  );
}

function LinkItems({ link, onChange, error }: { link: NonNullable<Decision['link']>; onChange: (l: Decision['link']) => void; error?: string }) {
  const items = useLinkable(link.type), { which } = LINKS[link.type];
  return (
    <Field label={which} error={error}><select className="select" aria-label={which} aria-invalid={!!error} value={link.id} onChange={e => onChange({ type: link.type, id: e.target.value })}>
      <option value="">{items.length ? 'Choose' : 'None yet'}</option>{items.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
    </select></Field>
  );
}
