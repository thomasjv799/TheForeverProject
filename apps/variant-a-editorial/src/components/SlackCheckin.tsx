import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Copy, RefreshCw, Unplug } from 'lucide-react';
import type { SlackCode } from '@mock';
import { fmtDate } from '@mock';
import { ApiProblem } from '@api/client';
import { useStore } from '../store';
import { ScrollHeading, useSaving } from './ui';
import { Confirm } from './forms';

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;
/** Until 4 AM the bot asks about the day before (forever_api.checkins). */
const asksAboutYesterday = (h: number) => h < 4;
const clock = (iso: string) => new Date(iso).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

/** The server's own sentence when it gave one; otherwise what couldn't be done. */
const why = (e: unknown, failed: string) => e instanceof ApiProblem && e.problem?.title ? e.message : `${failed} Check your connection and try again.`;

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
  const [gone, setGone] = useState(false);
  const [busy, saving] = useSaving();
  const link = slack?.link;
  /** The hour picked, until it's saved. */
  const [picked, setPicked] = useState<number | null>(null);
  const wanted = useRef<number | null>(null);
  const hourSaved = useRef<Promise<void>>(Promise.resolve());
  const unlinkButton = useRef<HTMLButtonElement>(null);

  const view = !slack ? (failed ? 'failed' : 'loading') : link ? 'linked' : !slack.available ? 'off' : !code ? 'start' : expired ? 'expired' : 'code';
  /** Keyboard focus follows from one view to the next: the control that had it goes, and `target` is the next one's.
   * React reports no blur for an element it removes, so `inside` still holds then. */
  const inside = useRef(false);
  const target = useRef<HTMLElement | null>(null);
  const isTarget = useCallback((el: HTMLElement | null) => { target.current = el; }, []);
  useEffect(() => { if (inside.current) target.current?.focus(); }, [view, code]);

  const load = async () => {
    setFailed(false);
    const wasLinked = !!useStore.getState().slack?.link;
    try { await loadSlack(); } catch { setFailed(true); return false; }
    const linked = !!useStore.getState().slack?.link;
    if (wasLinked || linked) setGone(!linked); // "stop" in Slack
    return true;
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Run one action; a failure shows in the section and changes nothing. */
  const run = (act: () => Promise<void>, failure: string) => () => saving(async () => {
    setError('');
    try { await act(); } catch (e) { setError(why(e, failure)); }
  });
  const check = async () => {
    if (!await load()) return;
    const linked = !!useStore.getState().slack?.link;
    setNotYet(!linked);
    if (linked) { setCode(null); say('Slack linked'); }
  };
  const newCode = run(async () => { const made = await makeSlackCode(); setNotYet(false); setFailed(false); setGone(false); setExpired(false); setCode(made); }, "Couldn't make a code.");
  /** Each arrow key picks an hour, so the last one picked is the one that's kept. */
  const pickHour = (hour: number) => {
    setPicked(hour); setError('');
    const saving = wanted.current !== null;
    wanted.current = hour;
    if (!saving) hourSaved.current = saveHour();
  };
  const saveHour = async () => {
    try {
      let saved: number | null = null;
      while (wanted.current !== null && wanted.current !== saved) { saved = wanted.current; await setSlackHour(saved); }
      if (saved !== null) say(`It will ask at ${hourLabel(saved)}`);
    } catch (e) {
      if (e instanceof ApiProblem && e.status === 404) await load();
      else setError(why(e, "Couldn't save the hour."));
    } finally { wanted.current = null; setPicked(null); }
  };
  const unlink = run(async () => { await hourSaved.current; await unlinkSlack(); setCode(null); setGone(false); say('Slack unlinked'); }, "Couldn't unlink.");
  const closeAsking = () => { setAsking(false); unlinkButton.current?.focus(); };
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); say('Message copied'); }
    catch { say("Couldn't copy: select the message and copy it"); }
  };

  useEffect(() => {
    if (!code) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, new Date(code.expiresAt).getTime() - Date.now()));
    return () => clearTimeout(timer);
  }, [code]);
  // Back from Slack: see whether the code has arrived, or "stop" has unlinked it.
  useEffect(() => {
    if (!code && !link) return;
    const back = () => {
      if (wanted.current !== null) return;
      void loadSlack().then(() => {
        const linked = !!useStore.getState().slack?.link;
        setFailed(false);
        if (linked && code) { setCode(null); say('Slack linked'); }
        if (link) setGone(!linked);
      }, () => undefined);
    };
    window.addEventListener('focus', back);
    return () => window.removeEventListener('focus', back);
  }, [code, link]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section data-testid="slack-checkin" onFocus={() => { inside.current = true; }} onBlur={() => { inside.current = false; }}><ScrollHeading title="Slack check-in" />
      <div className="stack slack-checkin">
        {slack?.available && <><p className="small mute">A bot asks about your Forever Challenge once a day, in a direct message and never a channel. Answer in your own words and it logs your day, then tells you what it logged.</p>
        <p className="small mute">A language model (through OpenRouter) reads what you send the bot. It gets your message, the names of your rules, and the day's water and target, and nothing else from My space. Slack keeps the conversation, as it does any other.</p></>}
        {gone && !link && <p role="status" className="small">Your Slack account isn't linked any more, so the bot won't message you.</p>}
        {!slack ? (failed
            ? <div className="hstack"><span className="small mute">Couldn't load your Slack check-in.</span><button type="button" className="btn sm" ref={isTarget} onClick={() => void load()}>Try again</button></div>
            : <div className="small mute">Loading…</div>)
          : link ? <div className="rows">
              <div className="row"><div className="grow" ref={isTarget} tabIndex={-1}><b>Your Slack account is linked</b><div className="small mute">Since {fmtDate(link.linkedAt.slice(0, 10))}{slack.available ? '' : ". The Slack check-in is switched off for now, so you won't be asked."}</div></div>
                <button type="button" className="btn sm" ref={unlinkButton} aria-disabled={busy} onClick={() => setAsking(true)}><Unplug size={14} /> Unlink</button></div>
              <div className="row"><div className="grow"><b>Ask me at</b><div className="small mute">{asksAboutYesterday(picked ?? link.askHour) ? 'India time. This late, it asks about the day before.' : 'India time. Only on challenge days with something left to log.'}</div></div>
                <select className="select" aria-label="Hour to ask at" value={picked ?? link.askHour} onChange={e => pickHour(Number(e.target.value))}>
                  {HOURS.map(h => <option key={h} value={h}>{hourLabel(h)}</option>)}</select></div>
            </div>
          : !slack.available ? <p className="small mute" data-testid="slack-not-set-up" ref={isTarget} tabIndex={-1}>The Slack check-in isn't set up yet. Until it is, log your day on <Link to="/challenge">the challenge page</Link>.</p>
          : !code ? <div><button type="button" className="btn primary" ref={isTarget} aria-disabled={busy} onClick={newCode}>Link Slack</button></div>
          : expired ? <div className="hstack"><span className="small">That code has expired.</span><button type="button" className="btn sm" ref={isTarget} aria-disabled={busy} onClick={newCode}>Get a new code</button></div>
          : <div className="stack slack-send" data-testid="slack-code">
              <span className="eyebrow">Send this to the bot</span>
              <div className="slack-code">
                <input className="input num" ref={isTarget} readOnly aria-label="Message to send the bot" value={code.message} onFocus={e => e.currentTarget.select()} />
                <button type="button" className="btn" onClick={() => void copy(code.message)}><Copy size={14} /> Copy</button>
              </div>
              <span className="small mute">In Slack, open The Forever Project under Apps and send it as a message. It works once, until {clock(code.expiresAt)}.</span>
              <div className="hstack"><button type="button" className="btn primary" aria-disabled={busy} onClick={run(check, "Couldn't check just now.")}><RefreshCw size={14} /> I've sent it</button>
                <button type="button" className="btn" aria-disabled={busy} onClick={newCode}>Get a new code</button></div>
              {notYet && <span role="status" className="small">Not linked yet. Send the message to the bot and wait for its reply, then try again.</span>}
            </div>}
        {failed && slack && <p role="alert" className="small rose">Couldn't check just now. Try again.</p>}
        {error && <p role="alert" className="small rose">{error}</p>}
      </div>
      <Confirm open={asking} title="Unlink Slack?" text="The bot stops messaging you. What you've logged stays, and you can link again with a new code." yes="Unlink"
        onYes={() => void unlink()} onClose={closeAsking} />
    </section>
  );
}
