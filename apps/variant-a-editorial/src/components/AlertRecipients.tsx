import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MailCheck, Pause, Pencil, Play, Trash2, UserPlus } from 'lucide-react';
import { fmtDate, todayISO, type AlertRecipient } from '@mock';
import { usesApi } from '../data/source';
import { NOT_ON_LIST, myAlerts, useStore } from '../store';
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
/** As the API reads one (alert_recipients.py), already in lower case. */
const ADDRESS = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]([a-z0-9-]{0,61}[a-z0-9])$/;
const emailProblem = (email: string) => ADDRESS.test(email) && email.length <= 254 && email.indexOf('@') <= 64 ? '' : 'Enter a valid email address';

/** False once they've been removed here: then a late answer about them is no news. */
const stillListed = (id: string) => myAlerts(useStore.getState()).recipients.some(r => r.id === id);

/** Who a Partner's alerts go to (#70): themselves, and up to five people who confirm first. */
export function AlertRecipients() {
  const alerts = useStore(myAlerts);
  const { saveAlerts, removeRecipient, say } = useStore();
  const me = useStore(s => s.members.find(m => m.id === s.viewer));
  const [form, setForm] = useState<{ open: boolean; who: AlertRecipient | null; n: number }>({ open: false, who: null, n: 0 });
  const [removing, setRemoving] = useState<AlertRecipient | null>(null);
  const [failed, setFailed] = useState<Record<string, string>>({});
  const addButton = useRef<HTMLButtonElement>(null), opener = useRef<HTMLElement | null>(null);
  const full = alerts.recipients.length >= MOST;
  const nobody = alerts.enabled && !alerts.toSelf && !alerts.recipients.some(r => r.state === 'receiving');
  const from = () => { opener.current = document.activeElement as HTMLElement | null; };
  const show = (who: AlertRecipient | null) => { from(); setForm(f => ({ open: true, who, n: f.n + 1 })); };
  const fail = (id: string, text = '') => { if (text === NOT_ON_LIST) say(text); else setFailed(f => ({ ...f, [id]: text })); };
  // Once the dialog has closed: back to what opened it, or to adding if that's gone.
  const back = () => setTimeout(() => (opener.current?.isConnected ? opener.current : addButton.current)?.focus(), 0);
  // Whatever else is on its way: having said yes, they must not go on getting the emails.
  const remove = async (r: AlertRecipient) => {
    fail(r.id);
    try { await removeRecipient(r.id); say(`${r.name} removed`); } catch (e) { fail(r.id, (e as Error).message); }
    setTimeout(() => { if (document.activeElement === document.body) addButton.current?.focus(); }, 0);
  };
  return (
    <div className="stack s" data-testid="alert-recipients" style={{ marginTop: 6 }}>
      <div className="hstack" style={{ justifyContent: 'space-between' }}>
        <h3 className="h3" style={{ margin: 0 }}>Who gets them</h3>
        <button ref={addButton} type="button" className="btn sm" aria-disabled={full} onClick={() => { if (!full) show(null); }}><UserPlus size={15} /> Add someone</button>
      </div>
      {full && <span className="small mute">That's the most you can add. Remove someone to add another.</span>}
      <div className="rows">
        <Row testid="alert-recipient-you" name={me?.name ?? 'You'} email={alerts.email} chip={<Chip tone={alerts.toSelf ? 'sage' : ''}>{alerts.toSelf ? 'You' : 'You, paused'}</Chip>}>
          <PauseButton paused={!alerts.toSelf} who="you" onClick={() => saveAlerts({ toSelf: !alerts.toSelf }, alerts.toSelf ? 'Your own address is left out' : 'Alerts come to you again')} />
        </Row>
        {alerts.recipients.map(r => <Person key={r.id} r={r} available={alerts.available} error={failed[r.id]} fail={fail}
          onEdit={() => { fail(r.id); show(r); }} onRemove={() => { from(); fail(r.id); setRemoving(r); }} />)}
      </div>
      {nobody && <span role="status" className="small rose">Nobody gets your alerts right now.</span>}
      {!alerts.enabled && alerts.recipients.length > 0 && <span className="small mute">Your alerts are off, so nobody here gets any.</span>}
      <RecipientForm key={form.n} open={form.open} who={form.who} onClose={() => { setForm(f => ({ ...f, open: false })); back(); }} />
      <Confirm open={!!removing} title={`Remove ${removing?.name ?? ''}?`} text={`${removing?.email} gets no more of your alerts. If you add them again, they have to confirm again.`} yes="Remove"
        onYes={() => { if (removing) void remove(removing); }} onClose={() => { setRemoving(null); back(); }} />
    </div>
  );
}

/** Each has its own saving, so a slow email to one doesn't hold up the others. */
function Person({ r, available, error, fail, onEdit, onRemove }: { r: AlertRecipient; available: boolean; error?: string; fail: (id: string, text?: string) => void; onEdit: () => void; onRemove: () => void }) {
  const { changeRecipient, askRecipientAgain, say } = useStore();
  const [busy, run] = useSaving();
  const edit = useRef<HTMLButtonElement>(null);
  const attempt = (act: () => Promise<unknown>, said: string) => run(async () => {
    const pressed = document.activeElement;
    fail(r.id);
    try { await act(); if (stillListed(r.id)) say(said); } catch (e) { if (stillListed(r.id)) fail(r.id, (e as Error).message); }
    // The button pressed may have given way to another (they confirmed meanwhile, say).
    setTimeout(() => { if (!pressed?.isConnected && document.activeElement === document.body) edit.current?.focus(); }, 0);
  });
  const [label, tone] = STATE[r.state];
  return (
    <Row testid="alert-recipient" name={r.name} email={r.email} chip={<Chip tone={tone}>{label}</Chip>} detail={detail(r)} error={error}>
      {(r.state === 'waiting' || r.state === 'unsubscribed') && <button type="button" className="btn sm" disabled={!available} aria-disabled={busy} aria-label={`Ask ${r.name} again`}
        onClick={() => void attempt(() => askRecipientAgain(r.id), usesApi ? `We've emailed ${r.name} to confirm` : 'The demo sends no email')}><MailCheck size={14} /> {busy ? 'Sending…' : r.state === 'waiting' && !r.confirmBy ? 'Send it' : 'Ask again'}</button>}
      {(r.state === 'receiving' || r.state === 'paused') && <PauseButton paused={r.paused} who={r.name} busy={busy}
        onClick={() => void attempt(() => changeRecipient(r.id, { paused: !r.paused }), r.paused ? `${r.name} gets your alerts again` : `${r.name}'s alerts are paused`)} />}
      <button ref={edit} type="button" className="icon-btn sm bare" aria-label={`Edit ${r.name}`} onClick={onEdit}><Pencil size={15} /></button>
      <button type="button" className="icon-btn sm bare" aria-label={`Remove ${r.name}`} onClick={onRemove}><Trash2 size={15} /></button>
    </Row>
  );
}

/** `busy` rather than `disabled`, which would drop the keyboard's place in the list. */
function PauseButton({ paused, who, busy, onClick }: { paused: boolean; who: string; busy?: boolean; onClick: () => void }) {
  return <button type="button" className="btn sm" aria-disabled={busy} aria-label={`${paused ? 'Resume' : 'Pause'} alerts to ${who}`} onClick={onClick}>{paused ? <Play size={14} /> : <Pause size={14} />} {paused ? 'Resume' : 'Pause'}</button>;
}

function Row({ testid, name, email, chip, detail, error, children }: { testid: string; name: string; email: string; chip: ReactNode; detail?: string; error?: string; children: ReactNode }) {
  return (
    <div className="row alert-person" data-testid={testid}>
      <div className="who"><div className="hstack" style={{ gap: '2px 10px' }}><b>{name}</b>{chip}</div><div className="small mute">{email}</div>
        {detail && <div className="small mute">{detail}</div>}{error && <div role="alert" className="small rose">{error}</div>}</div>
      <div className="hstack" style={{ gap: 6 }}>{children}</div>
    </div>
  );
}

/** One opening of the dialog. It can be closed while it's saving (an email can take a while):
 * how that went is then said in a toast, and leaves whatever was opened since alone. */
function RecipientForm({ open, who, onClose }: { open: boolean; who: AlertRecipient | null; onClose: () => void }) {
  const { addRecipient, changeRecipient, say } = useStore();
  const [name, setName] = useState(who?.name ?? ''), [email, setEmail] = useState(who?.email ?? '');
  const [wrong, setWrong] = useState({ name: '', email: '', all: '' });
  const [busy, run] = useSaving();
  const form = useRef<HTMLFormElement>(null), closed = useRef(false);
  useEffect(() => { closed.current = false; return () => { closed.current = true; }; }, []);
  const close = () => { closed.current = true; onClose(); };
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
      if (!closed.current) close();
    } catch (x) {
      const why = (x as Error).message;
      if (closed.current && who && !stillListed(who.id)) return;
      if (closed.current) say(`${n} wasn't ${who ? 'saved' : 'added'}: ${why}`); else setWrong({ name: '', email: '', all: why });
    }
  });
  return (
    <Modal open={open} onClose={close} title={who ? `Edit ${who.name}` : 'Add someone'} foot={<>
      <button type="button" className="btn" onClick={close}>{busy ? 'Close' : 'Cancel'}</button>
      <button type="submit" form="alert-recipient-form" className="btn primary" data-testid="save-recipient" aria-disabled={busy}>{busy ? (who ? 'Saving…' : 'Adding…') : who ? 'Save' : 'Add'}</button></>}>
      <form ref={form} id="alert-recipient-form" className="stack l" noValidate onSubmit={x => { x.preventDefault(); void save(); }}>
        <p className="mute" style={{ margin: 0 }}>{who ? 'A new address gets no alerts until its owner confirms. We email them to ask.'
          : "We email them to ask, and send no alerts until they confirm. Then they get the same dates as you, including your private tasks, but never something you've hidden in Shopping."}</p>
        <Field label="Name, for the greeting" error={wrong.name}><input className="input" name="recipient-name" autoComplete="off" aria-label="Name" aria-invalid={!!wrong.name} placeholder="Amma" value={name} autoFocus readOnly={busy}
          onChange={x => { setName(x.target.value); setWrong(w => ({ ...w, name: '', all: '' })); }} /></Field>
        <Field label="Email" error={wrong.email}><input className="input" name="recipient-email" type="email" autoComplete="off" aria-label="Email" aria-invalid={!!wrong.email} maxLength={254} placeholder="name@example.com" value={email} readOnly={busy}
          onChange={x => { setEmail(x.target.value); setWrong(w => ({ ...w, email: '', all: '' })); }} /></Field>
        {wrong.all && <p role="alert" className="small rose" style={{ margin: 0 }}>{wrong.all}</p>}
      </form>
    </Modal>
  );
}
