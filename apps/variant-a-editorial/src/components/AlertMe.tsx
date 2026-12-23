import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BellOff, BellRing } from 'lucide-react';
import { todayISO, type AlertKind, type Task } from '@mock';
import { useSlices } from '../loads';
import { useIsPartner } from '../people';
import { myAlerts, useStore } from '../store';
import { AlertDays, daysText } from './AlertDays';
import { Popover } from './ui';

const useOwnDays = (kind: AlertKind, id: string) => useStore(s => myAlerts(s).items.find(i => i.kind === kind && i.itemId === id)?.days);

/** The viewer's own email alert for one item (#64): the usual days, none, or days of its own. Each change is saved at once.
 * `theirs` is false for an item they'd hear about only by asking. */
export function AlertMe({ kind, id, title, due, theirs = true }: { kind: AlertKind; id: string; title: string; due?: string; theirs?: boolean }) {
  const { ready, failed, retry } = useSlices(['alerts']);
  const alerts = useStore(myAlerts);
  const setItemAlert = useStore(s => s.setItemAlert);
  const own = useOwnDays(kind, id);
  const [choosing, setChoosing] = useState(false);  // keeps the days open with none picked
  if (due && due < todayISO()) return <span className="small mute">This date has passed, so there's no alert.</span>;
  if (failed.length) return <div className="hstack"><span className="small mute">Couldn't load your alerts.</span><button type="button" className="btn sm" onClick={retry}>Try again</button></div>;
  if (!ready) return <span className="small mute" role="status">Loading…</span>;
  const usual = theirs ? alerts.days[kind] : [];
  const choice = !own ? 'usual' : own.length || choosing ? 'own' : 'off';
  const set = (days: number[] | null) => setItemAlert(kind, id, days);
  return (
    <div className="stack s" data-testid="alert-me">
      <select className="select" aria-label={`Email alert for ${title}`} value={choice}
        onChange={e => { setChoosing(e.target.value === 'own'); set(e.target.value === 'usual' ? null : e.target.value === 'off' ? [] : usual.length ? usual : [7, 1]); }}>
        <option value="usual">{theirs ? 'As usual' : "None, since it isn't yours"}</option>
        {(theirs || choice === 'off') && <option value="off">Don't alert me</option>}
        <option value="own">Choose the days</option>
      </select>
      {choice === 'usual' && theirs && <span className="small mute">{daysText(usual) ?? 'No alerts'}</span>}
      {own && choice === 'own' && <AlertDays label={title} days={own} onChange={d => { setChoosing(true); set(d); }} />}
      {own?.length === 0 && choice === 'own' && <span className="small mute" role="status">No days chosen, so no alert.</span>}
      {(!alerts.available || !alerts.enabled) && <span className="small mute">{alerts.available
        ? <>Your email alerts are off. <Link to="/members#email-alerts" style={{ textDecoration: 'underline' }}>Turn them on</Link></>
        : "Email isn't set up for this app yet, so nothing is sent."}</span>}
    </div>
  );
}

/** In the task drawer. */
export function TaskAlert({ t }: { t: Task }) {
  const viewer = useStore(s => s.viewer);
  const partner = useIsPartner();
  if (t.status === 'done') return null;
  return (
    <div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Alert me by email</span>
      {t.due ? <AlertMe kind="task" id={t.id} title={t.title} due={t.due} theirs={t.owners.includes(viewer) || (partner && t.owners.length === 0)} />
        : <span className="small mute">Give it a due date to be alerted.</span>}</div>
  );
}

/** A bell for a row: what it's set to shows in the icon, and opens under it. */
export function AlertBell({ kind, id, title, due }: { kind: AlertKind; id: string; title: string; due?: string }) {
  const [open, setOpen] = useState(false);
  useSlices(['alerts']);
  const own = useOwnDays(kind, id);
  const Icon = !own ? Bell : own.length ? BellRing : BellOff;
  return (
    <span className="alert-bell">
      <button type="button" className="icon-btn sm bare" data-pop-trigger aria-expanded={open} aria-label={`Email alert for ${title}${own ? own.length ? ', days of its own' : ', off' : ''}`} onClick={() => setOpen(!open)}><Icon size={15} /></button>
      <Popover open={open} onClose={() => setOpen(false)} style={{ width: 'min(320px, 78vw)', padding: 16 }}><div className="stack s"><span className="tiny mute" style={{ fontWeight: 500 }}>Alert me by email</span><b style={{ overflowWrap: 'anywhere' }}>{title}</b><AlertMe kind={kind} id={id} title={title} due={due} /></div></Popover>
    </span>
  );
}
