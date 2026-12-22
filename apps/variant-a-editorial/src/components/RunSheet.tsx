import { useState } from 'react';
import { ChevronDown, ChevronUp, Plus } from 'lucide-react';
import type { RunSheetItem } from '@mock';
import { useStore, uid } from '../store';
import { clock12, clockValue, sameTime } from '../lib';
import { Avatar, Chip, Empty, Field, Modal } from './ui';
import { Confirm, RowActions } from './forms';
import { offerable } from './shared';

const statusTone = { confirmed: 'sage', draft: 'gold', pending: '' } as const;
const STATUSES: { id: RunSheetItem['status']; label: string }[] = [{ id: 'draft', label: 'Draft' }, { id: 'pending', label: 'Pending' }, { id: 'confirmed', label: 'Confirmed' }];
/** The owner menu's choice for someone who isn't a member. */
const OTHER = '~other';

type Draft = { item: RunSheetItem; isNew: boolean; who: string; other: string };

/** A function's running order; partners, and coordinators for the functions in their scope, add, edit, reorder and delete its slots (#54). */
export function RunSheet({ functionId, sheet, mayEdit }: { functionId: string; sheet: RunSheetItem[]; mayEdit: boolean }) {
  const { saveSlot, deleteSlot, moveSlot, say } = useStore();
  const members = useStore(s => s.members);
  const [d, setD] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState<RunSheetItem | null>(null);
  const edit = (p: Partial<RunSheetItem>) => setD(x => x && { ...x, item: { ...x.item, ...p } });
  const open = (item?: RunSheetItem) => {
    const isMember = members.some(m => m.id === item?.owner);
    setError('');
    setD({
      isNew: !item, item: item ? { ...item, time: clockValue(item.time) } : { id: uid('rs'), position: 0, time: '', segment: '', note: '', owner: '', status: 'draft' },
      who: !item?.owner ? '' : isMember ? item.owner : OTHER, other: isMember ? '' : item?.owner ?? '',
    });
  };
  const during = async (act: () => Promise<boolean>) => { setBusy(true); try { return await act(); } finally { setBusy(false); } };
  const save = async () => {
    if (!d || busy) return;
    const segment = d.item.segment.trim();
    if (!segment) { setError('Say what happens in this slot.'); return; }
    setError('');
    const item = { ...d.item, segment, note: d.item.note.trim(), owner: d.who === OTHER ? d.other.trim() : d.who };
    // On a failure the store has said why; what was typed stays.
    if (await during(() => saveSlot(functionId, item, d.isNew))) { say(d.isNew ? 'Slot added' : 'Slot saved'); setD(null); }
  };
  const remove = async (r: RunSheetItem) => { if (await during(() => deleteSlot(functionId, r.id))) say('Slot deleted'); };

  return <>
    {sheet.length === 0
      ? <Empty title="No run-sheet yet" text={mayEdit ? 'Add the first time slot to start the running order.' : 'The running order shows here once it is planned.'} action={mayEdit && <button className="btn primary" data-testid="add-slot" onClick={() => open()}><Plus size={15} /> Add a slot</button>} />
      : <div className="stack">
        {mayEdit && <div className="hstack" style={{ justifyContent: 'space-between' }}>
          <span className="small mute" style={{ flex: '1 1 240px' }}>Slots run in time order. Those at the same time can be moved up or down.</span>
          <button className="btn" data-testid="add-slot" onClick={() => open()}><Plus size={15} /> Add a slot</button>
        </div>}
        <div className="rows" data-testid="runsheet">{sheet.map((r, i) => {
          const owner = members.find(m => m.id === r.owner);
          const up = i > 0 && sameTime(sheet[i - 1], r), down = i < sheet.length - 1 && sameTime(sheet[i + 1], r);
          return (
            <div key={r.id} className="slot" data-testid="slot">
              <span className="num" style={{ fontWeight: 600 }}>{clock12(r.time) || <span className="mute">No time</span>}</span>
              <div className="what"><div style={{ fontWeight: 500 }}>{r.segment}</div>{r.note && <div className="small mute">{r.note}</div>}</div>
              <span className="who small">{owner ? <span className="hstack" style={{ gap: 6 }}><Avatar id={owner.id} size="sm" />{owner.short}</span> : r.owner || <span className="mute">No owner yet</span>}</span>
              <Chip tone={statusTone[r.status]}>{r.status}</Chip>
              {mayEdit && <span className="acts hstack" style={{ gap: 2, flexWrap: 'nowrap' }}>
                {(up || down) && <>
                  <button type="button" className="icon-btn sm bare" style={{ opacity: up ? 1 : 0.35 }} disabled={busy || !up} aria-label={`Move ${r.segment} up`} onClick={() => void during(() => moveSlot(functionId, r.id, -1))}><ChevronUp size={16} /></button>
                  <button type="button" className="icon-btn sm bare" style={{ opacity: down ? 1 : 0.35 }} disabled={busy || !down} aria-label={`Move ${r.segment} down`} onClick={() => void during(() => moveSlot(functionId, r.id, 1))}><ChevronDown size={16} /></button>
                </>}
                <RowActions name={r.segment} onEdit={() => open(r)} onDelete={() => setDel(r)} />
              </span>}
            </div>
          );
        })}</div>
      </div>}
    <Modal open={!!d} onClose={() => setD(null)} title={d?.isNew ? 'Add a slot' : 'Edit slot'} foot={<>
      <button type="button" className="btn" onClick={() => setD(null)}>Cancel</button>
      <button type="submit" form="slot-form" className="btn primary" disabled={busy} data-testid="save-slot">Save</button></>}>
      {d && <form id="slot-form" className="stack" onSubmit={e => { e.preventDefault(); void save(); }}>
        <Field label="What happens"><input className="input" aria-label="Segment" maxLength={200} placeholder="e.g. Cake cutting" value={d.item.segment} onChange={e => { edit({ segment: e.target.value }); setError(''); }} autoFocus /></Field>
        {error && <p role="alert" className="small rose" style={{ margin: 0 }}>{error}</p>}
        <div className="grid2" style={{ gap: 12 }}>
          <Field label="Time (empty if not fixed yet)"><input className="input" type="time" aria-label="Slot time" value={d.item.time} onChange={e => edit({ time: e.target.value })} /></Field>
          <Field label="Status"><select className="select" style={{ width: '100%' }} aria-label="Slot status" value={d.item.status} onChange={e => edit({ status: e.target.value as RunSheetItem['status'] })}>{STATUSES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}</select></Field>
          <Field label="Owner"><select className="select" style={{ width: '100%' }} aria-label="Slot owner" value={d.who} onChange={e => setD({ ...d, who: e.target.value })}>
            <option value="">No one yet</option>{offerable(members).map(m => <option key={m.id} value={m.id}>{m.short}</option>)}<option value={OTHER}>Someone else</option></select></Field>
          {d.who === OTHER && <Field label="Who"><input className="input" aria-label="Owner's name" maxLength={120} placeholder="e.g. The caterer" value={d.other} onChange={e => setD({ ...d, other: e.target.value })} /></Field>}
        </div>
        <Field label="Notes"><textarea className="textarea" aria-label="Slot notes" maxLength={2000} value={d.item.note} onChange={e => edit({ note: e.target.value })} /></Field>
        <span className="small mute">Notes are printed in the order of service.</span>
      </form>}
    </Modal>
    <Confirm open={!!del} title={`Delete “${del?.segment}”?`} onYes={() => { if (del) void remove(del); }} onClose={() => setDel(null)} />
  </>;
}
