import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Trash2, MessageSquare } from 'lucide-react';
import { urgency, daysUntil, fmtShort, todayISO } from '@mock';
import type { Activity, CalendarEvent, Task, MemberId } from '@mock';
import { Avatar, Avatars, Chip, CheckBox, Field, useSaving } from './ui';
import { clockValue, iso, monthGrid, monthLabel, eventTone, parseISO } from '../lib';
import { useStore, uid, inMyScope, CALENDAR_BEFORE, CALENDAR_AFTER } from '../store';
import { loadedMonths } from '../dates';
import { usesApi } from '../data/source';
import { shortName } from '../people';
import { isApiMember } from '@data/apiBase';

/** Members the screens may offer as owners or attendees: in api mode, only those on the API. */
export const offerable = <T extends { id: string }>(list: T[]) => list.filter(m => !usesApi || isApiMember(m.id));

/** The wedding functions, from the store: every one the viewer knows of, some only by name. */
export const useFunctions = () => useStore(s => s.functions);
/** The functions the viewer may open and plan for. */
export const useMyFunctions = () => { const all = useFunctions(); return useMemo(() => all.filter(inMyScope), [all]); };
export const dueTone = (due: string, done = false) => done || !due ? '' : urgency(due) === 'past' ? 'rose' : urgency(due) === 'now' ? 'rose' : urgency(due) === 'soon' ? 'gold' : '';
export const dueLabel = (due: string) => { if (!due) return 'No date'; const d = daysUntil(due); return d < 0 ? `${-d}d overdue` : d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : fmtShort(due); };

export function TaskRow({ t, onOpen, showOwner = true }: { t: Task; onOpen?: (t: Task) => void; showOwner?: boolean }) {
  const toggle = useStore(s => s.toggleTask);
  const done = t.status === 'done';
  const f = useFunctions().find(x => x.id === t.functionId);
  return (
    <div className={`row ${onOpen ? 'click' : ''}`} onClick={() => onOpen?.(t)} data-testid="task-row">
      <CheckBox on={done} onChange={() => toggle(t.id)} label={`Mark ${t.title} done`} />
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="trunc" style={{ textDecoration: done ? 'line-through' : 'none', color: done ? 'var(--faint)' : 'var(--ink)', fontWeight: 500 }}>{t.title}</div>
        <div className="hstack tiny mute" style={{ gap: 6 }}>
          {f && <span><span className="dotc" style={{ background: f.color, marginRight: 4 }} />{f.name}</span>}
          <span style={{ color: done || !t.due ? undefined : urgency(t.due) === 'past' ? 'var(--rose)' : undefined }}>{dueLabel(t.due)}</span>
          {t.comments.length > 0 && <span><MessageSquare size={12} style={{ verticalAlign: -1 }} /> {t.comments.length}</span>}
        </div>
      </div>
      {t.priority === 'high' && !done && <span className="dotc" style={{ background: 'var(--rose)' }} title="High priority" />}
      {showOwner && <Avatars ids={t.owners} />}
    </div>
  );
}

export function MonthCalendar({ selected, onSelect, events, compact }: { selected?: string; onSelect?: (d: string) => void; events: CalendarEvent[]; compact?: boolean }) {
  // Mock mode shows the months the mock has events for.
  const { min, max } = usesApi ? loadedMonths(CALENDAR_BEFORE, CALENDAR_AFTER) : { min: '2026-12', max: '2027-02' };
  const [ym, setYm] = useState(() => todayISO().slice(0, 7));
  const [y, m] = ym.split('-').map(Number);
  const grid = useMemo(() => monthGrid(y, m - 1), [y, m]);
  const byDate = useMemo(() => { const r: Record<string, CalendarEvent[]> = {}; events.forEach(e => (r[e.date] ??= []).push(e)); return r; }, [events]);
  const shift = (n: number) => { const d = new Date(y, m - 1 + n, 1); setYm(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); };
  return (
    <div>
      <div className="hstack" style={{ marginBottom: 12 }}>
        <h3 className="h2 grow" aria-live="polite">{monthLabel(y, m - 1)}</h3>
        <button className="icon-btn" aria-label="Previous month" disabled={ym <= min} onClick={() => shift(-1)} style={{ opacity: ym <= min ? 0.4 : 1 }}><ChevronLeft size={16} /></button>
        <button className="icon-btn" aria-label="Next month" disabled={ym >= max} onClick={() => shift(1)} style={{ opacity: ym >= max ? 0.4 : 1 }}><ChevronRight size={16} /></button>
      </div>
      <div className={`cal ${compact ? 'compact' : ''}`} role="grid" aria-label={monthLabel(y, m - 1)}>
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div key={d} className="cal-h">{d}</div>)}
        {grid.map(d => {
          const k = iso(d); const evs = byDate[k] ?? []; const out = d.getMonth() !== m - 1;
          return (
            <button key={k} type="button" data-date={k} className={`cal-d ${out ? 'out' : ''} ${k === selected ? 'sel' : ''} ${k === todayISO() ? 'today' : ''}`} onClick={() => onSelect?.(k)} aria-label={`${k}, ${evs.length} events`}>
              <span className="n">{d.getDate()}</span>
              <span style={{ display: 'flex', flexDirection: 'column', gap: 2, flexWrap: 'wrap' }}>
                {evs.slice(0, 2).map(e => <span key={e.id} className={`ev-pill ${eventTone(e)}`}>{e.title}</span>)}
                {evs.length > 2 && <span className="tiny mute">+{evs.length - 2}</span>}
              </span>
            </button>
          );
        })}
      </div>
      <div className="hstack tiny mute" style={{ marginTop: 10, gap: 14 }}>
        <span><span className="dotc" style={{ background: 'var(--rose)' }} /> within 7 days</span>
        <span><span className="dotc" style={{ background: 'var(--gold)' }} /> 8 to 14 days</span>
        <span><span className="dotc" style={{ background: 'var(--sage)' }} /> later</span>
        <span><span className="dotc" style={{ background: 'var(--helena)' }} /> wedding functions</span>
      </div>
    </div>
  );
}

export function EventEditor({ event, onClose }: { event: CalendarEvent; onClose: () => void }) {
  const members = useStore(s => s.members);
  const { saveEvent, deleteEvent, say, events } = useStore();
  const [isNew] = useState(() => !events.some(e => e.id === event.id)); // stays put while the save is on its way
  const [e, setE] = useState<CalendarEvent>(event);
  const [tried, setTried] = useState(false);
  const noDate = !e.date, badTime = /^\d{1,2}:\d\d\s*([ap]m)?$/i.test(e.time?.trim() ?? '') && !clockValue(e.time ?? '');  // "25:00"
  const [busy, run] = useSaving();
  const save = async () => {
    if (noDate || badTime) { setTried(true); return; }
    // A clock time however it's typed ("5:00 PM"); anything else ("After Mass") is kept as words.
    const time = e.time?.trim();
    if (!await saveEvent({ ...e, title: e.title.trim() || 'Untitled event', time: time && (clockValue(time) || time) })) return;
    say(isNew ? 'Event added' : 'Event saved'); onClose();
  };
  const toggleWho = (id: MemberId) => setE(x => ({ ...x, who: x.who.includes(id) ? x.who.filter(w => w !== id) : [...x.who, id] }));
  return (
    <form className="stack" data-testid="event-editor" onSubmit={ev => { ev.preventDefault(); void run(save); }} style={{ padding: '14px 0 18px', borderBottom: '1px solid var(--line)' }}>
      <Field label="Title"><input className="input" name="title" aria-label="Event title" value={e.title} onChange={x => setE({ ...e, title: x.target.value })} autoFocus /></Field>
      <div className="grid2" style={{ gap: 12 }}>
        <Field label="Date" error={tried && noDate && 'Pick a date.'}><input className="input" type="date" aria-label="Event date" value={e.date} onChange={x => setE({ ...e, date: x.target.value })} /></Field>
        <Field label="Time" error={tried && badTime && 'That isn’t a time. Try 5:00 PM.'}><input className="input" aria-label="Event time" placeholder="e.g. 4:00 PM" value={e.time ?? ''} onChange={x => setE({ ...e, time: x.target.value })} /></Field>
      </div>
      <Field label="Place"><input className="input" aria-label="Event place" value={e.place ?? ''} onChange={x => setE({ ...e, place: x.target.value })} /></Field>
      <div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Who</span><div className="hstack">{offerable(members).map(m => <Chip key={m.id} on={e.who.includes(m.id)} onClick={() => toggleWho(m.id)}>{m.short}</Chip>)}</div></div>
      <div className="hstack">
        <button type="submit" className="btn primary sm" disabled={busy}>Save</button>
        <button type="button" className="btn sm" onClick={onClose}>Cancel</button>
        {!isNew && <button type="button" className="btn sm danger" onClick={() => { deleteEvent(e.id); say('Event deleted'); onClose(); }}><Trash2 size={13} /> Delete</button>}
      </div>
    </form>
  );
}
/** A new appointment on `date`, for the viewer. */
export const newEvent = (date: string): CalendarEvent => ({ id: uid('e'), title: '', date, who: [useStore.getState().viewer] });
export const dateHuman = (d: string) => parseISO(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const whoNames = (ids: MemberId[]) => ids.map(shortName).filter(Boolean).join(' & ');

/** One line of an activity feed: "Thomas, via Claude Desktop added 'Book the choir'" (#20). */
export function ActivityRow({ a }: { a: Activity }) {
  return <div className="row"><Avatar id={a.by} size="sm" /><span className="grow small"><b>{shortName(a.by) ?? 'Someone'}</b>{a.via && <span className="mute">, via {a.via}</span>} {a.text}</span><span className="tiny mute">{a.ago}</span></div>;
}
