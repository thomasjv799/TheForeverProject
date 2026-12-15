import { useState, useRef, useEffect } from 'react';
import { Sparkles, Copy, Send, ListPlus, Lock } from 'lucide-react';
import { ai, fmtShort, member, type AISuggestion } from '@mock';
import { extraAI } from '../data/extra';
import { useStore } from '../store';
import { copyText, done } from '../hooks';
import { Avatar } from './ui';
import { functionId } from '../data/live';

const all: AISuggestion[] = [...ai, ...extraAI];
type Msg = { who: 'me' | 'ai'; text: string; s?: AISuggestion; created?: boolean };

export function AIChat({ compact }: { compact?: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>([{ who: 'ai', text: 'Hi Thomas. I can see everything in Our space: tasks, budget, guests and vendors. I cannot see your private notes, journal or challenge details.' }]);
  const [q, setQ] = useState('');
  const end = useRef<HTMLDivElement>(null);
  const addTask = useStore(s => s.addTask); const removeItem = useStore(s => s.remove);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs]);

  const ask = (prompt: string) => {
    const s = all.find(a => a.prompt === prompt);
    setMsgs(m => [...m, { who: 'me', text: prompt }, s ? { who: 'ai', text: s.answer, s } : { who: 'ai', text: `I looked across Our space for "${prompt}". Nothing is blocked right now; the closest open item is the church decor advance (overdue). Want me to draft a task?` }]);
    setQ('');
  };
  const create = (i: number, s: AISuggestion) => {
    const ids = s.tasks!.map(t => addTask({ title: t.title, owners: [t.owner], due: t.due, functionId: functionId(/wedding/i, 'wedding'), bucket: 'Final month', module: 'Planning' }).id);
    setMsgs(m => m.map((x, j) => j === i ? { ...x, created: true } : x));
    done(`${s.tasks!.length} tasks added to Holy Matrimony`, () => ids.forEach(id => removeItem('tasks', id, undefined, true)));
  };
  return (
    <div className="flex col" style={{ height: '100%', minHeight: 0 }}>
      <div className="flex col g12 grow" style={{ overflow: 'auto', paddingBottom: 8 }} aria-live="polite">
        {msgs.map((m, i) => (
          <div key={i} className="flex col g8" style={{ alignItems: m.who === 'me' ? 'flex-end' : 'flex-start' }}>
            <div className="flex g8 ai-s" style={{ maxWidth: '92%', flexDirection: m.who === 'me' ? 'row-reverse' : 'row' }}>
              {m.who === 'me' ? <Avatar id="thomas" size={24} /> : <span className="avatar" style={{ width: 24, height: 24, background: 'var(--rose)' }}><Sparkles size={12} /></span>}
              <div style={{ background: m.who === 'me' ? 'var(--ink)' : 'var(--sunk)', color: m.who === 'me' ? 'var(--bg)' : 'var(--ink)', padding: '9px 13px', borderRadius: 14, fontSize: 13.5 }}>{m.text}</div>
            </div>
            {m.s?.tasks && (
              <div className="card" style={{ marginLeft: 32, padding: 12, width: 'calc(100% - 32px)' }}>
                <div className="eyebrow mb8">Suggested tasks</div>
                {m.s.tasks.map(t => <div key={t.title} className="row-line small"><span className="grow">{t.title}</span><Avatar id={t.owner} size={20} /><span className="muted nowrap">{fmtShort(t.due)}</span></div>)}
                <button className="btn primary sm mt8" disabled={m.created} onClick={() => create(i, m.s!)}><ListPlus size={14} />{m.created ? 'Created' : 'Create these tasks'}</button>
              </div>
            )}
            {m.s?.draft && (
              <div className="card" style={{ marginLeft: 32, padding: 12, width: 'calc(100% - 32px)' }}>
                <div className="eyebrow mb8">Draft · {m.s.draft.channel} to {m.s.draft.to}</div>
                <div className="small ink2">{m.s.draft.body}</div>
                <button className="btn sm mt8" onClick={async () => { await copyText(m.s!.draft!.body); done('Draft copied'); }}><Copy size={13} />Copy</button>
              </div>
            )}
          </div>
        ))}
        <div ref={end} />
      </div>
      <div className="flex wrap g6 mb8">{all.map(a => <button key={a.prompt} className="chip" onClick={() => ask(a.prompt)}>{a.prompt}</button>)}</div>
      <form className="flex g8" onSubmit={e => { e.preventDefault(); if (q.trim()) ask(q.trim()); }}>
        <input className="input" aria-label="Ask Forever" placeholder="Ask about tasks, guests, budget…" value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn primary icon" aria-label="Send"><Send size={14} /></button>
      </form>
      {!compact && <div className="tiny muted mt8 flex ai-c g4"><Lock size={11} />Private notes, journal and challenge details are never sent to the AI.</div>}
    </div>
  );
}
void member;
