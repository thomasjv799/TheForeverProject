import { useRef, useState, type ReactNode } from 'react';
import { MailCheck, Pause, Pencil, Play, Trash2, UserPlus } from 'lucide-react';
import { fmtDate, todayISO, type AlertRecipient } from '@mock';
import { usesApi } from '../data/source';
import { myAlerts, useStore } from '../store';
import { Confirm } from './forms';
import { Chip, Field, Modal, useSaving } from './ui';

/** The API's limits (docs/openapi.yaml, AlertRecipientInput). */
const MOST = 5, LONGEST_NAME = 60;
const STATE: Record<AlertRecipient['state'], [label: string, tone: string]> = {
  waiting: ['Waiting for confirmation', 'gold'], receiving: ['Receiving', 'sage'], paused: ['Paused', ''], unsubscribed: ['Unsubscribed', 'rose'],
};

/** What there is to know past the state, or nothing. */
function detail(r: AlertRecipient): string {
  const expired = r.confirmBy && r.confirmBy.slice(0, 10) < todayISO();
  if (r.state === 'unsubscribed') return r.confirmBy && !expired ? 'They stopped the emails. We\'ve asked if they want them back.' : 'They stopped the emails. They get them again only if they confirm again.';
  if (r.state !== 'waiting') return '';
  if (!r.confirmBy) return "The email asking them to confirm hasn't gone out.";
  return expired ? 'The link we emailed has expired.' : `The link we emailed works until ${fmtDate(r.confirmBy.slice(0, 10))}.`;
}
const nameProblem = (name: string) => !name ? "Name can't be empty" : name.length > LONGEST_NAME ? `Name can be at most ${LONGEST_NAME} characters`
  : /[<>@/\\:]/.test(name) ? "Name can't have a link or any of < > @ / \\ : in it" : '';
const emailProblem = (email: string) => /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[^\s@<>,;:"()[\]\\]{2,}$/.test(email) ? '' : 'Enter a valid email address';

/** Who a Partner's alerts go to (#70): themselves, and up to five people who confirm first. */
export function AlertRecipients() {
  const alerts = useStore(myAlerts);
  const { saveAlerts, changeRecipient, askRecipientAgain, removeRecipient, say } = useStore();
  const me = useStore(s => s.members.find(m => m.id === s.viewer));
  const [form, setForm] = useState<{ open: boolean; who: AlertRecipient | null }>({ open: false, who: null });
  const [removing, setRemoving] = useState<AlertRecipient | null>(null);
  const [failed, setFailed] = useState<{ id: string; text: string } | null>(null);
  const [busy, run] = useSaving();
  const addButton = useRef<HTMLButtonElement>(null), opener = useRef<HTMLElement | null>(null);
  const full = alerts.recipients.length >= MOST;
  const nobody = alerts.enabled && !alerts.toSelf && !alerts.recipients.some(r => r.state === 'receiving');
  const from = () => { opener.current = document.activeElement as HTMLElement | null; };
  // Once the dialog has closed: back to what opened it, or to adding if that's gone.
  const back = () => setTimeout(() => (opener.current?.isConnected ? opener.current : addButton.current)?.focus(), 0);
  const attempt = (r: AlertRecipient, act: () => Promise<unknown>, said: string) => run(async () => {
    setFailed(null);
    try { await act(); say(said); } catch (e) { setFailed({ id: r.id, text: (e as Error).message || "Couldn't save that. Try again." }); }
  });
  return (
    <div className="stack s" data-testid="alert-recipients" style={{ marginTop: 6 }}>
      <div className="hstack" style={{ justifyContent: 'space-between' }}>
        <h3 className="h3" style={{ margin: 0 }}>Who gets them</h3>
        <button ref={addButton} type="button" className="btn sm" disabled={full} onClick={() => { from(); setForm({ open: true, who: null }); }}><UserPlus size={15} /> Add someone</button>
      </div>
      {full && <span className="small mute">That's the most you can add. Remove someone to add another.</span>}
      <div className="rows">
        <Row testid="alert-recipient-you" name={me?.name ?? 'You'} email={alerts.email} chip={<Chip tone={alerts.toSelf ? 'sage' : ''}>{alerts.toSelf ? 'You' : 'You, paused'}</Chip>}>
          <PauseButton paused={!alerts.toSelf} who="you" onClick={() => saveAlerts({ toSelf: !alerts.toSelf }, alerts.toSelf ? 'Your own address is left out' : 'Alerts come to you again')} />
        </Row>
        {alerts.recipients.map(r => {
          const [label, tone] = STATE[r.state];
          return (
            <Row key={r.id} testid="alert-recipient" name={r.name} email={r.email} chip={<Chip tone={tone}>{label}</Chip>} detail={detail(r)} error={failed?.id === r.id && failed.text}>
              {(r.state === 'waiting' || r.state === 'unsubscribed') && <button type="button" className="btn sm" disabled={busy || !alerts.available} aria-label={`Ask ${r.name} again`}
                onClick={() => void attempt(r, () => askRecipientAgain(r.id), usesApi ? `We've emailed ${r.name} to confirm` : 'The demo sends no email')}><MailCheck size={14} /> {r.state === 'waiting' && !r.confirmBy ? 'Send it' : 'Ask again'}</button>}
              {(r.state === 'receiving' || r.state === 'paused') && <PauseButton paused={r.paused} who={r.name} disabled={busy}
                onClick={() => void attempt(r, () => changeRecipient(r.id, { paused: !r.paused }), r.paused ? `${r.name} gets your alerts again` : `${r.name}'s alerts are paused`)} />}
              <button type="button" className="icon-btn sm bare" aria-label={`Edit ${r.name}`} onClick={() => { from(); setFailed(null); setForm({ open: true, who: r }); }}><Pencil size={15} /></button>
              <button type="button" className="icon-btn sm bare" aria-label={`Remove ${r.name}`} onClick={() => { from(); setFailed(null); setRemoving(r); }}><Trash2 size={15} /></button>
            </Row>
          );
        })}
      </div>
      {nobody && <span role="status" className="small rose">Nobody gets your alerts right now.</span>}
      {!alerts.enabled && alerts.recipients.length > 0 && <span className="small mute">Your alerts are off, so nobody here gets any.</span>}
      <RecipientForm open={form.open} who={form.who} onClose={() => { setForm(f => ({ ...f, open: false })); back(); }} />
      <Confirm open={!!removing} title={`Remove ${removing?.name ?? ''}?`} text={`${removing?.email} gets no more of your alerts. If you add them again, they have to confirm again.`} yes="Remove"
        onYes={() => { if (removing) void attempt(removing, () => removeRecipient(removing.id), `${removing.name} removed`).then(back); }} onClose={() => { setRemoving(null); back(); }} />
    </div>
  );
}

function PauseButton({ paused, who, disabled, onClick }: { paused: boolean; who: string; disabled?: boolean; onClick: () => void }) {
  return <button type="button" className="btn sm" disabled={disabled} aria-label={`${paused ? 'Resume' : 'Pause'} alerts to ${who}`} onClick={onClick}>{paused ? <Play size={14} /> : <Pause size={14} />} {paused ? 'Resume' : 'Pause'}</button>;
}

function Row({ testid, name, email, chip, detail, error, children }: { testid: string; name: string; email: string; chip: ReactNode; detail?: string; error?: string | false; children: ReactNode }) {
  return (
    <div className="row alert-person" data-testid={testid}>
      <div className="who"><div className="hstack" style={{ gap: '2px 10px' }}><b>{name}</b>{chip}</div><div className="small mute">{email}</div>
        {detail && <div className="small mute">{detail}</div>}{error && <div role="alert" className="small rose">{error}</div>}</div>
      <div className="hstack" style={{ gap: 6 }}>{children}</div>
    </div>
  );
}

function RecipientForm({ open, who, onClose }: { open: boolean; who: AlertRecipient | null; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title={who ? `Edit ${who.name}` : 'Add someone'} foot={<>
      <button type="button" className="btn" onClick={onClose}>Cancel</button>
      <button type="submit" form="alert-recipient-form" className="btn primary" data-testid="save-recipient">{who ? 'Save' : 'Add'}</button></>}>
      <RecipientFields who={who} onClose={onClose} />
    </Modal>
  );
}

/** Apart from the dialog, so each opening starts afresh. */
function RecipientFields({ who, onClose }: { who: AlertRecipient | null; onClose: () => void }) {
  const { addRecipient, changeRecipient, say } = useStore();
  const [name, setName] = useState(who?.name ?? ''), [email, setEmail] = useState(who?.email ?? '');
  const [wrong, setWrong] = useState({ name: '', email: '', all: '' });
  const [, run] = useSaving();
  const form = useRef<HTMLFormElement>(null);
  const save = () => run(async () => {
    const n = name.trim().replace(/\s+/g, ' '), e = email.trim().toLowerCase();
    const found = { name: nameProblem(n), email: emailProblem(e), all: '' };
    setWrong(found);
    if (found.name || found.email) { form.current?.querySelector<HTMLInputElement>(`[name=${found.name ? 'recipient-name' : 'recipient-email'}]`)?.focus(); return; }
    try {
      const saved = who ? await changeRecipient(who.id, { ...(n !== who.name && { name: n }), ...(e !== who.email && { email: e }) }) : await addRecipient(n, e);
      const asked = !who || e !== who.email;
      say(!asked ? 'Saved' : !usesApi ? `${n} ${who ? 'saved' : 'added'}. The demo sends no email.`
        : saved.confirmBy ? `We've emailed ${n} to confirm` : `${n} ${who ? 'saved' : 'added'}, but not asked to confirm yet`);
      onClose();
    } catch (x) { setWrong({ name: '', email: '', all: (x as Error).message || "Couldn't save that. Try again." }); }
  });
  return (
    <form ref={form} id="alert-recipient-form" className="stack l" noValidate onSubmit={x => { x.preventDefault(); void save(); }}>
      <p className="mute" style={{ margin: 0 }}>{who ? 'A new address gets no alerts until its owner confirms. We email them once to ask.'
        : "We email them once to ask, and send nothing else until they confirm. Then they get the same dates as you, including your private tasks, but never something you've hidden in Shopping."}</p>
      <Field label="Name, for the greeting" error={wrong.name}><input className="input" name="recipient-name" autoComplete="off" aria-label="Name" aria-invalid={!!wrong.name} placeholder="Amma" value={name} autoFocus
        onChange={x => { setName(x.target.value); setWrong(w => ({ ...w, name: '', all: '' })); }} /></Field>
      <Field label="Email" error={wrong.email}><input className="input" name="recipient-email" type="email" autoComplete="off" aria-label="Email" aria-invalid={!!wrong.email} maxLength={254} placeholder="name@example.com" value={email}
        onChange={x => { setEmail(x.target.value); setWrong(w => ({ ...w, email: '', all: '' })); }} /></Field>
      {wrong.all && <p role="alert" className="small rose" style={{ margin: 0 }}>{wrong.all}</p>}
    </form>
  );
}
