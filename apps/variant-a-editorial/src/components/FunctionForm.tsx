import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import type { WeddingFunction } from '@mock';
import { useStore } from '../store';
import { useIsPartner } from '../people';
import { usesApi } from '../data/source';
import { clockValue } from '../lib';
import { Empty, Field, Modal } from './ui';
import { Confirm } from './forms';
import { useMyFunctions } from './shared';

/** Only Partners add and delete functions; a Coordinator also edits the ones in their scope (`mayChange`, docs/access.md). */
export const useMayManageFunctions = useIsPartner;

const draftOf = (f?: WeddingFunction) => ({
  name: f?.name ?? '', subtitle: f?.subtitle ?? '', date: f?.date ?? '', time: clockValue(f?.time ?? ''), venue: f?.venue ?? '', guestEvent: f?.guestEvent ?? true,
});

/** Add a function, or edit the one given, or delete it as a Partner (#42). `onDeleted` runs instead of `onClose` after a delete. */
export function FunctionForm({ open, f, onClose, onDeleted }: { open: boolean; f?: WeddingFunction; onClose: () => void; onDeleted?: () => void }) {
  const { createFunction, updateFunction, deleteFunction, say } = useStore();
  const isWedding = useStore(s => !!f && s.workspace.weddingFunctionId === f.id);
  const mayDelete = useMayManageFunctions();
  const [d, setD] = useState(() => draftOf(f));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => { if (open) { setD(draftOf(f)); setError(''); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const edit = (p: Partial<typeof d>) => setD(x => ({ ...x, ...p }));

  const save = async () => {
    const name = d.name.trim();
    if (!name) { setError('Give the function a name.'); return; }
    const was = draftOf(f);
    // Only what changed, so a time kept as words ("After Sunday Mass") isn't cleared by saving something else.
    const fields = {
      ...(d.subtitle.trim() !== was.subtitle && { subtitle: d.subtitle.trim() || null }),
      ...(d.date !== was.date && { date: d.date || null }),
      ...(d.time !== was.time && { time: d.time || null }),
      ...(d.venue.trim() !== was.venue && { venue: d.venue.trim() || null }),
      ...((!f || d.guestEvent !== was.guestEvent) && { guestEvent: d.guestEvent }),
    };
    setBusy(true);
    try {
      const ok = f ? await updateFunction(f.id, { ...(name !== was.name && { name }), ...fields }) : await createFunction(name, fields);
      if (!ok) return; // the store has said why; what was typed stays
      if (usesApi) await useStore.getState().loadCalendar(); // its day on the calendar, and the order
      say(f ? 'Function saved' : `${name} added`); onClose();
    } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!f) return;
    // Both dialogs stay hidden while it's deleted; the form comes back only if that fails.
    setDeleting(true);
    const ok = await deleteFunction(f.id);
    setDeleting(false);
    if (!ok) return;
    say(`${f.name} deleted`); (onDeleted ?? onClose)();
    // What was linked to it has lost the link.
    const s = useStore.getState();
    if (usesApi) await Promise.all([s.loadCalendar(), s.loadTasks(), s.loadGuests(), s.loadVendors(), s.loadShopping()]);
  };

  return <>
    <Modal open={open && !del && !deleting} onClose={onClose} title={f ? 'Edit function' : 'Add a function'} foot={<>
      {f && mayDelete && <><button type="button" className="btn danger" disabled={busy} onClick={() => setDel(true)}><Trash2 size={15} /> Delete</button><span className="spacer" /></>}
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="submit" form="function-form" className="btn primary" disabled={busy} data-testid="save-function">Save</button></>}>
      <form id="function-form" className="stack" onSubmit={e => { e.preventDefault(); void save(); }}>
        <Field label="Name"><input className="input" aria-label="Function name" maxLength={120} placeholder="e.g. Reception" value={d.name} onChange={e => { edit({ name: e.target.value }); setError(''); }} autoFocus /></Field>
        {error && <p role="alert" className="small rose" style={{ margin: 0 }}>{error}</p>}
        <Field label="Description"><input className="input" aria-label="Function description" maxLength={200} placeholder="e.g. Lunch for both families" value={d.subtitle} onChange={e => edit({ subtitle: e.target.value })} /></Field>
        <div className="grid2" style={{ gap: 12 }}>
          <Field label="Date"><input className="input" type="date" aria-label="Function date" value={d.date} onChange={e => edit({ date: e.target.value })} /></Field>
          <Field label="Time"><input className="input" type="time" aria-label="Function time" value={d.time} onChange={e => edit({ time: e.target.value })} /></Field>
        </div>
        <span className="small mute">Leave the date empty if it isn't fixed yet.</span>
        <Field label="Venue"><input className="input" aria-label="Function venue" maxLength={300} placeholder="Where it is" value={d.venue} onChange={e => edit({ venue: e.target.value })} /></Field>
        <label className="hstack" style={{ cursor: 'pointer', minHeight: 44, flexWrap: 'nowrap' }}>
          <input type="checkbox" style={{ width: 20, height: 20, flex: 'none' }} checked={d.guestEvent} onChange={e => edit({ guestEvent: e.target.checked })} />
          <span>Guests are invited<span className="small mute" style={{ display: 'block' }}>{f?.guestEvent && !d.guestEvent && f.invited > 0
            ? "Replies so far are hidden. Changing a guest's other RSVPs while this is off clears theirs for this function."
            : 'It gets an RSVP column in Guests and a check-in list.'}</span></span>
        </label>
      </form>
    </Modal>
    <Confirm open={open && del} title={`Delete ${f?.name}?`} onClose={() => setDel(false)} onYes={() => void remove()}
      text={`Its run-sheet, RSVPs and check-ins are deleted too. Tasks, vendors and shopping stay, without the link.${isWedding ? ' It is The wedding, so the countdown stops until you mark another function.' : ''} This cannot be undone.`} />
  </>;
}

/** Where RSVPs would be, when no upcoming function invites guests. */
export function NoGuestFunctions() {
  const isPartner = useIsPartner(), mine = useMyFunctions().length > 0;
  // A Coordinator with no functions of their own has none to turn it on for.
  if (!isPartner && !mine) return <Empty title="No upcoming function takes RSVPs" text="The couple choose which functions guests are invited to." />;
  return <Empty title="No upcoming function takes RSVPs" text="Open a function in Events and turn on “Guests are invited”." action={<Link className="btn sm" to="/events">Go to Events</Link>} />;
}
