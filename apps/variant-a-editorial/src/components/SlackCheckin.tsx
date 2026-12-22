import { useEffect, useState } from 'react';
import { Copy, RefreshCw, Unplug } from 'lucide-react';
import type { SlackCode } from '@mock';
import { fmtDate } from '@mock';
import { useStore } from '../store';
import { ScrollHeading, useSaving } from './ui';
import { Confirm } from './forms';

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
/** Until 4 AM the bot asks about the day before (forever_api.checkins). */
const asksAboutYesterday = (h: number) => h < 4;
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

/** The Slack check-in (#64), Partners only: link your own Slack account with a
 * one-time code, choose the hour, unlink. The code shows once, when it's made. */
export function SlackCheckinSection() {
  const { slack, loadSlack, makeSlackCode, setSlackHour, unlinkSlack, say } = useStore();
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState('');
  const [code, setCode] = useState<SlackCode | null>(null);
  const [expired, setExpired] = useState(false);
  const [notYet, setNotYet] = useState(false);
  const [asking, setAsking] = useState(false);
  const [busy, saving] = useSaving();
  const link = slack?.link;

  const load = async () => {
    setFailed(false);
    try { await loadSlack(); return true; } catch { setFailed(true); return false; }
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Run one action; a failure shows in the section and changes nothing. */
  const run = (act: () => Promise<void>) => () => saving(async () => {
    setError('');
    try { await act(); } catch (e) { setError((e as Error).message || 'Something went wrong. Try again.'); }
  });
  const check = async () => {
    if (!await load()) return;
    const linked = !!useStore.getState().slack?.link;
    setNotYet(!linked);
    if (linked) { setCode(null); say('Slack linked'); }
  };
  const newCode = run(async () => { setNotYet(false); setExpired(false); setCode(await makeSlackCode()); });
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); say('Message copied'); }
    catch { say("Couldn't copy: select the message and copy it"); }
  };

  useEffect(() => {
    if (!code) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, new Date(code.expiresAt).getTime() - Date.now()));
    // Back from Slack: see whether the code has arrived.
    const back = () => { void loadSlack().then(() => { if (useStore.getState().slack?.link) { setCode(null); say('Slack linked'); } }, () => undefined); };
    window.addEventListener('focus', back);
    return () => { clearTimeout(timer); window.removeEventListener('focus', back); };
  }, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section data-testid="slack-checkin"><ScrollHeading title="Slack check-in" />
      <div className="stack slack-checkin">
        <p className="small mute">A bot asks about your Forever Challenge once a day, in a direct message and never a channel. Answer in your own words and it logs your day, then tells you what it logged.</p>
        <p className="small mute">A language model (through OpenRouter) reads what you send the bot. It gets your message, the names of your rules, and the day's water and target, and nothing else from My space. Slack keeps the conversation, as it does any other.</p>
        {!slack ? (failed
            ? <div className="hstack"><span className="small mute">Couldn't load your Slack check-in.</span><button type="button" className="btn sm" onClick={() => void load()}>Try again</button></div>
            : <div className="small mute">Loading…</div>)
          : link ? <div className="rows">
              <div className="row"><div className="grow"><b>Your Slack account is linked</b><div className="small mute">Since {fmtDate(link.linkedAt.slice(0, 10))}{slack.available ? '' : ". The Slack app isn't set up on this server any more, so you won't be asked."}</div></div>
                <button type="button" className="btn sm" disabled={busy} onClick={() => setAsking(true)}><Unplug size={14} /> Unlink</button></div>
              <div className="row"><div className="grow"><b>Ask me at</b><div className="small mute">{asksAboutYesterday(link.askHour) ? 'India time. This late, it asks about the day before.' : 'India time. Only on challenge days with something left to log.'}</div></div>
                <select className="select" aria-label="Hour to ask at" value={link.askHour} disabled={busy} onChange={e => void run(async () => { await setSlackHour(Number(e.target.value)); say(`It will ask at ${hourLabel(Number(e.target.value))}`); })()}>
                  {HOURS.map(h => <option key={h} value={h}>{hourLabel(h)}</option>)}</select></div>
            </div>
          : !slack.available ? <p className="small" data-testid="slack-not-set-up"><b>Not set up yet.</b> This server has no Slack app, so nobody can link one. The steps are in docs/slack-check-in.md; you can still log your day on the challenge page.</p>
          : !code ? <div><button type="button" className="btn primary" disabled={busy} onClick={newCode}>Link Slack</button></div>
          : expired ? <div className="hstack"><span className="small">That code has expired.</span><button type="button" className="btn sm" disabled={busy} onClick={newCode}>Get a new code</button></div>
          : <div className="stack slack-send" data-testid="slack-code">
              <span className="eyebrow">Send this to the bot</span>
              <div className="slack-code">
                <input className="input num" readOnly aria-label="Message to send the bot" value={code.message} onFocus={e => e.currentTarget.select()} />
                <button type="button" className="btn" onClick={() => void copy(code.message)}><Copy size={14} /> Copy</button>
              </div>
              <span className="small mute">In Slack, open The Forever Project under Apps and send it as a message. It works once, until {clock(code.expiresAt)}.</span>
              <div className="hstack"><button type="button" className="btn primary" disabled={busy} onClick={run(check)}><RefreshCw size={14} /> I've sent it</button>
                <button type="button" className="btn" disabled={busy} onClick={newCode}>Get a new code</button></div>
              {notYet && <span role="status" className="small">Not linked yet. Send the message to the bot and wait for its reply, then try again.</span>}
            </div>}
        {failed && slack && <p role="alert" className="small rose">Couldn't check just now. Try again.</p>}
        {error && <p role="alert" className="small rose">{error}</p>}
      </div>
      <Confirm open={asking} title="Unlink Slack?" text="The bot stops messaging you. What you've logged stays, and you can link again with a new code." yes="Unlink"
        onYes={() => void run(async () => { await unlinkSlack(); setCode(null); say('Slack unlinked'); })()} onClose={() => setAsking(false)} />
    </section>
  );
}
