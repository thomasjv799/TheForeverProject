import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import * as M from '@mock';
import { Home, CalendarDays, CheckCircle2, Wallet, Users, BedDouble, Store, FileText, ShoppingBag, Scale, Image as ImageIcon, Heart, Plane, Sprout, Flame, Sparkles, Target, BookOpen, Search, Send, Copy, Pencil, Settings, UserCog, Rocket, ChevronRight } from 'lucide-react';
import { Sheet, Segmented, Field, Avatar, toast, Group, Row, GroupTitle, Switch } from './ui';
import { useStore, live } from './store';
import { useUI, NAV } from './uistate';
import { aiChips } from './data/extra';
import type { ReactNode } from 'react';
import { TODAY } from './data/source';

export const ICONS: Record<string, ReactNode> = {
  home: <Home size={18} />, cal: <CalendarDays size={18} />, check: <CheckCircle2 size={18} />, wallet: <Wallet size={18} />, users: <Users size={18} />, bed: <BedDouble size={18} />, store: <Store size={18} />, file: <FileText size={18} />,
  bag: <ShoppingBag size={18} />, scale: <Scale size={18} />, image: <ImageIcon size={18} />, heart: <Heart size={18} />, plane: <Plane size={18} />, sprout: <Sprout size={18} />, flame: <Flame size={18} />, sparkles: <Sparkles size={18} />, target: <Target size={18} />, book: <BookOpen size={18} />,
};

export function AddTaskSheet() {
  const { taskSheet, set } = useUI(); const addTask = useStore(s => s.addTask);
  const [title, setTitle] = useState(''); const [owner, setOwner] = useState('thomas'); const [due, setDue] = useState(TODAY); const [fn, setFn] = useState('');
  const close = () => set({ taskSheet: false });
  return (
    <Sheet open={taskSheet} onClose={close} title="New task" right={<button className="btn sm press" data-testid="task-add-save" disabled={!title.trim()} onClick={() => { addTask({ title: title.trim(), owners: owner === 'both' ? ['thomas', 'helena'] : [owner as M.MemberId], due, functionId: fn || undefined }); toast('Task added'); setTitle(''); close(); }}>Add</button>}>
      <Field label="Title"><input className="field" autoFocus placeholder="What needs doing?" value={title} onChange={e => setTitle(e.target.value)} data-testid="task-title" /></Field>
      <Field label="Owner"><Segmented full value={owner} onChange={setOwner} options={[{ value: 'thomas', label: 'Thomas' }, { value: 'helena', label: 'Helena' }, { value: 'both', label: 'Both' }]} /></Field>
      <Field label="Due"><input className="field" type="date" value={due} onChange={e => setDue(e.target.value)} /></Field>
      <Field label="Event"><select className="field" value={fn} onChange={e => setFn(e.target.value)}><option value="">None</option>{live.functions.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Field>
    </Sheet>
  );
}

export function EventEditSheet() {
  const { eventSheet, set } = useUI(); const { events, set: setS } = useStore();
  const ev = events.find(e => e.id === eventSheet); const isNew = eventSheet === 'new';
  const [f, setF] = useState<M.CalendarEvent>({ id: '', title: '', date: TODAY, who: ['thomas'] });
  useEffect(() => { if (isNew) setF({ id: 'ev' + Date.now(), title: '', date: TODAY, time: '', place: '', who: ['thomas'] }); else if (ev) setF(ev); }, [eventSheet]); // eslint-disable-line
  const close = () => set({ eventSheet: null });
  const save = () => { if (!f.title.trim()) return; setS({ events: isNew ? [...events, f] : events.map(e => (e.id === f.id ? f : e)) }); toast(isNew ? 'Event added' : 'Event updated'); close(); };
  const toggleWho = (id: M.MemberId) => setF({ ...f, who: f.who.includes(id) ? f.who.filter(w => w !== id) : [...f.who, id] });
  return (
    <Sheet open={!!eventSheet} onClose={close} title={isNew ? 'New event' : 'Edit event'} testId="edit-sheet" left={<button className="link press" onClick={close}>Cancel</button>} right={<button className="btn sm press" data-testid="event-save" onClick={save}>Save</button>}>
      <Field label="Title"><input className="field" data-testid="event-title" value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></Field>
      <div className="hstack"><div className="grow"><Field label="Date"><input className="field" type="date" value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></Field></div><div className="grow"><Field label="Time"><input className="field" value={f.time ?? ''} placeholder="4:00 PM" onChange={e => setF({ ...f, time: e.target.value })} /></Field></div></div>
      <Field label="Place"><input className="field" value={f.place ?? ''} onChange={e => setF({ ...f, place: e.target.value })} /></Field>
      <Field label="Who"><div className="hstack wrap">{M.members.map(m => <button key={m.id} className="chip press" onClick={() => toggleWho(m.id)} style={f.who.includes(m.id) ? { background: m.color, color: '#fff' } : undefined}><Avatar id={m.id} size={18} />{m.short}</button>)}</div></Field>
      {!isNew && !f.functionId && <button className="btn red lg press" style={{ marginTop: 8 }} onClick={() => { setS({ events: events.filter(e => e.id !== f.id) }); toast('Event deleted'); close(); }}>Delete event</button>}
    </Sheet>
  );
}

export function MoreSheet() {
  const { moreOpen, set } = useUI(); const nav = useNavigate();
  const go = (to: string) => { set({ moreOpen: false }); setTimeout(() => nav(to), 60); };
  const theme = useStore(s => s.theme);
  return (
    <Sheet open={moreOpen} onClose={() => set({ moreOpen: false })} title="More" testId="more-sheet">
      <GroupTitle>Our space</GroupTitle>
      <Group>{NAV.our.map(n => <Row key={n.to} onClick={() => go(n.to)}><span style={{ color: 'var(--rose)', display: 'grid' }}>{ICONS[n.icon]}</span><span className="grow">{n.label}</span><ChevronRight size={16} color="var(--ink3)" /></Row>)}</Group>
      <GroupTitle>My space · private</GroupTitle>
      <Group>{NAV.my.map(n => <Row key={n.to} onClick={() => go(n.to)}><span style={{ color: 'var(--thomas)', display: 'grid' }}>{ICONS[n.icon]}</span><span className="grow">{n.label}</span><ChevronRight size={16} color="var(--ink3)" /></Row>)}</Group>
      <GroupTitle>App</GroupTitle>
      <Group>
        <Row onClick={() => go('/members')}><UserCog size={18} color="var(--ink2)" /><span className="grow">Members & settings</span><ChevronRight size={16} color="var(--ink3)" /></Row>
        <Row onClick={() => go('/onboarding')}><Rocket size={18} color="var(--ink2)" /><span className="grow">Setup flow</span><ChevronRight size={16} color="var(--ink3)" /></Row>
        <Row onClick={() => { set({ moreOpen: false, aiOpen: true }); }}><Sparkles size={18} color="var(--ink2)" /><span className="grow">AI assistant</span></Row>
        <Row><Settings size={18} color="var(--ink2)" /><span className="grow">Dark mode</span><Switch label="Dark mode" on={theme === 'dark'} onChange={v => useStore.getState().set({ theme: v ? 'dark' : 'light' })} /></Row>
      </Group>
    </Sheet>
  );
}

export function GoToSheet() {
  const { goOpen, set } = useUI(); const nav = useNavigate(); const [q, setQ] = useState('');
  const all = [...NAV.our, ...NAV.my, { label: 'Members & settings', to: '/members', icon: 'users' }];
  const hits = all.filter(n => n.label.toLowerCase().includes(q.toLowerCase()));
  return (
    <Sheet open={goOpen} onClose={() => set({ goOpen: false })} title="Go to" testId="goto-sheet">
      <div style={{ position: 'relative', marginBottom: 12 }}><Search size={16} style={{ position: 'absolute', left: 11, top: 12, color: 'var(--ink3)' }} /><input className="field" autoFocus style={{ paddingLeft: 34 }} placeholder="Search screens" value={q} onChange={e => setQ(e.target.value)} /></div>
      <Group>{hits.map(n => <Row key={n.to} onClick={() => { set({ goOpen: false }); setQ(''); nav(n.to); }}><span style={{ display: 'grid', color: 'var(--rose)' }}>{ICONS[n.icon]}</span><span className="grow">{n.label}</span></Row>)}</Group>
    </Sheet>
  );
}

interface Msg { who: 'me' | 'ai'; text: string; ai?: M.AISuggestion }
export function AISheet() {
  const { aiOpen, set } = useUI(); const addTask = useStore(s => s.addTask);
  const [msgs, setMsgs] = useState<Msg[]>([]); const [thinking, setThinking] = useState(false); const [input, setInput] = useState(''); const [made, setMade] = useState<Record<number, boolean>>({});
  const [draft, setDraft] = useState(''); const [editing, setEditing] = useState(false); const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, thinking]);
  const ask = (prompt: string) => {
    const hit = M.ai.find(a => a.prompt === prompt);
    setMsgs(m => [...m, { who: 'me', text: prompt }]); setThinking(true);
    setTimeout(() => { setThinking(false); const ans: M.AISuggestion = hit ?? { prompt, answer: "I can help with that. Try one of the suggestions above, or ask about tasks, guests or budget." }; if (ans.draft) setDraft(ans.draft.body); setMsgs(m => [...m, { who: 'ai', text: ans.answer, ai: ans }]); }, 700);
  };
  return (
    <Sheet open={aiOpen} onClose={() => set({ aiOpen: false })} title="Assistant" size="side" testId="ai-sheet">
      <div style={{ minHeight: '56vh', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {msgs.length === 0 && <div className="sub" style={{ padding: '8px 4px' }}>Ask about your plan. I can see tasks, guests, vendors and budget, never your partner's private items.</div>}
        {msgs.map((m, i) => m.who === 'me' ? (
          <div key={i} style={{ alignSelf: 'flex-end', background: 'var(--rose)', color: '#fff', padding: '8px 14px', borderRadius: '18px 18px 4px 18px', maxWidth: '85%' }}>{m.text}</div>
        ) : (
          <div key={i} data-testid="ai-answer" style={{ alignSelf: 'flex-start', maxWidth: '95%', display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ background: 'var(--fill)', padding: '10px 14px', borderRadius: '18px 18px 18px 4px' }}>{m.text}</div>
            {m.ai?.tasks && <Group><div className="gtitle" style={{ margin: '10px 16px 0' }}>Suggested tasks</div>{m.ai.tasks.map((t, j) => <Row key={j}><div className="grow"><div className="t">{t.title}</div><div className="s">{M.fmtShort(t.due)}</div></div><Avatar id={t.owner} size={24} /></Row>)}
              <div style={{ padding: 12 }}><button className="btn lg press" style={{ height: 42 }} disabled={!!made[i]} onClick={() => { m.ai!.tasks!.forEach(t => addTask({ title: t.title, owners: [t.owner], due: t.due, module: 'Planning' })); setMade({ ...made, [i]: true }); toast('3 tasks created'); }}>{made[i] ? 'Tasks created' : 'Create these tasks'}</button></div></Group>}
            {m.ai?.draft && <Group><div className="gtitle" style={{ margin: '10px 16px 0' }}>Draft · {m.ai.draft.channel} to {m.ai.draft.to}</div><div style={{ padding: '4px 16px 8px' }}>{editing ? <textarea className="field" value={draft} onChange={e => setDraft(e.target.value)} /> : <p>{draft}</p>}</div>
              <div className="hstack" style={{ padding: '4px 12px 12px' }}><button className="btn sm gray press" onClick={() => { navigator.clipboard?.writeText(draft).catch(() => {}); toast('Copied'); }}><Copy size={14} />Copy</button><button className="btn sm gray press" onClick={() => setEditing(!editing)}><Pencil size={14} />{editing ? 'Done' : 'Edit'}</button></div></Group>}
          </div>
        ))}
        {thinking && <div className="sub" data-testid="ai-thinking">Thinking…</div>}
        <div ref={end} />
      </div>
      <div className="hstack wrap" style={{ marginBottom: 10 }}>{aiChips.map(c => <button key={c} className="chip rose press" style={{ padding: '6px 12px', fontSize: 13 }} onClick={() => ask(c)}>{c}</button>)}</div>
      <form className="hstack" onSubmit={e => { e.preventDefault(); if (input.trim()) { ask(input.trim()); setInput(''); } }}><input className="field" placeholder="Ask anything" value={input} onChange={e => setInput(e.target.value)} /><button className="iconbtn press" style={{ background: 'var(--rose)', color: '#fff' }} aria-label="Send"><Send size={16} /></button></form>
    </Sheet>
  );
}
export const useLoc = useLocation;
