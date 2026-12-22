import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { MailWarning, Send } from 'lucide-react';
import type { AlertDays as DaysByKind, AlertKind, Alerts } from '@mock';
import { usesApi } from '../data/source';
import { useIsPartner } from '../people';
import { useStore } from '../store';
import { AlertDays, daysText } from './AlertDays';
import { Needs } from './Needs';
import { ScrollHeading, useSaving } from './ui';

/** What each kind is, for a Partner and for someone with a part of the wedding (docs/access.md). */
const KINDS: Record<AlertKind, [name: string, partner: string, other: string]> = {
  task: ['Tasks', 'Yours, and the ones nobody owns yet', 'The ones you own'],
  vendor_payment: ['Vendor payments', 'Instalments still to pay', ''],
  function: ['Functions', 'Every function with a date', 'The ones you can see'],
  shopping: ['Shopping', 'Trials, pickups and rental returns', ''],
};

/** The caller's own (#64): one email a day about what's coming up, and how many days ahead. */
export function EmailAlerts() {
  const ref = useRef<HTMLElement>(null);
  const { hash } = useLocation();
  // After the page has opened: opening one scrolls to the top, and what's above this fills in.
  useEffect(() => {
    if (hash !== '#email-alerts') return;
    const t = setTimeout(() => ref.current?.scrollIntoView(), 500);
    return () => clearTimeout(t);
  }, [hash]);
  return <section ref={ref} id="email-alerts" data-testid="email-alerts" style={{ scrollMarginTop: 80 }}><ScrollHeading title="Email alerts" /><Needs slices={['alerts']}><Settings /></Needs></section>;
}

const same = (a: { enabled: boolean; days: DaysByKind }, b: Alerts) => a.enabled === b.enabled && b.kinds.every(k => a.days[k].join() === b.days[k].join());

function Settings() {
  const alerts = useStore(s => s.alerts);
  const { saveAlerts, sendTestAlert, say } = useStore();
  const partner = useIsPartner();
  const [draft, setDraft] = useState<{ enabled: boolean; days: DaysByKind } | null>(null);  // null: as saved
  const [error, setError] = useState('');
  const [test, setTest] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, runSave] = useSaving();
  const [testing, runTest] = useSaving();
  const now = draft ?? alerts;
  const dirty = !!draft && !same(draft, alerts);
  const edit = (p: Partial<{ enabled: boolean; days: DaysByKind }>) => { setDraft({ enabled: now.enabled, days: now.days, ...p }); setError(''); };
  const save = () => runSave(async () => {
    const sent = { enabled: now.enabled, days: now.days };
    try {
      await saveAlerts(sent.enabled, sent.days);
      setDraft(d => d && d.enabled === sent.enabled && d.days === sent.days ? null : d);  // unless it changed meanwhile
      setError(''); say('Email alerts saved');
    } catch (e) { setError((e as Error).message || "Couldn't save. Try again."); }
  });
  const sendTest = () => runTest(async () => {
    setTest(null);
    try { await sendTestAlert(); setTest({ ok: true, text: usesApi ? `Sent to ${alerts.email}. It can take a minute; check spam too.` : 'The demo sends no email. In the real app this goes to your own address.' }); }
    catch (e) { setTest({ ok: false, text: (e as Error).message || "Couldn't send it. Try again." }); }
  });
  return (
    <div className="stack">
      <p className="small mute" style={{ margin: 0 }}>One email a day, at around 8 AM, when something is coming up. It goes only to you, at <span style={{ overflowWrap: 'anywhere' }}>{alerts.email}</span>, and never includes anything from My space.</p>
      {!alerts.available && <div className="banner" data-testid="alerts-not-set-up"><MailWarning size={18} style={{ flexShrink: 0 }} /><span>Email isn't set up for this app yet, so nothing is sent. You can still choose below, and alerts start once it is.</span></div>}
      <div><button type="button" role="switch" aria-checked={now.enabled} aria-label="Email me about dates coming up" className="alert-switch" onClick={() => edit({ enabled: !now.enabled })}><i aria-hidden="true" /> <span>Email me about dates coming up</span></button></div>
      <div className="rows">{alerts.kinds.map(k => {
        const [name, forPartner, forOther] = KINDS[k];
        return (
          <div key={k} className="row alert-kind" data-testid={`alert-kind-${k}`}>
            <div><b>{name}</b><div className="small mute">{partner ? forPartner : forOther}</div><div className="small" data-testid="alert-days-text">{daysText(now.days[k]) ?? 'No alerts'}</div></div>
            <AlertDays label={name} days={now.days[k]} onChange={d => edit({ days: { ...now.days, [k]: d } })} />
          </div>
        );
      })}</div>
      <div className="hstack">
        <button type="button" className="btn primary" disabled={!dirty || saving} onClick={() => void save()}>{saving ? 'Saving…' : 'Save alerts'}</button>
        <button type="button" className="btn" disabled={!alerts.available || testing} onClick={() => void sendTest()}><Send size={14} /> {testing ? 'Sending…' : 'Send me a test'}</button>
        {dirty && !saving && <span className="small mute">Not saved yet.</span>}
      </div>
      {error && <p role="alert" className="small rose" style={{ margin: 0 }}>{error}</p>}
      {test && <p role={test.ok ? 'status' : 'alert'} className={`small ${test.ok ? 'mute' : 'rose'}`} style={{ margin: 0, overflowWrap: 'anywhere' }}>{test.text}</p>}
    </div>
  );
}
