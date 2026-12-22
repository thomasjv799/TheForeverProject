import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, Link } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Bell, Search, Plus, Moon, Sun, Wand2, Home, ListChecks, Flame, CalendarDays, Menu, Command, Send, Copy, Pencil, Check, Church, LogOut } from 'lucide-react';
import { ai, member, daysUntil, todayISO } from '@mock';
import { inDays } from '../dates';
import { useStore, uid, mayRead, mySides } from '../store';
import { need, useSlices } from '../loads';
import { Needs } from './Needs';
import { ourNav, myNav, footNav, offered, isMySpace, titleFor, showMockOnlyTools } from './nav';
import type { NavItem } from './nav';
import { Avatar, Avatars, Drawer, Modal, Field, EASE, Chip, Skel } from './ui';
import { useCouple, useIsPartner } from '../people';
import { useSession } from '../session';
import { usesApi } from '../data/source';
import { rupees, NOT_RUPEES } from '../lib';
import { showMemoryDate } from '@data/journeyApi';

/** Ends the session and shows the sign-in screen at /. */
function useSignOut() {
  const nav = useNavigate();
  const signOut = useSession(s => s.signOut);
  const say = useStore(s => s.say);
  return () => signOut().then(() => nav('/', { replace: true }), () => say("Couldn't sign out. Try again."));
}

/** A nav entry's icon and label, with a "Soon" tag on Coming-soon modules. */
function NavBody({ n }: { n: NavItem }) {
  return <><n.icon size={17} /><span className="nav-label">{n.label}</span>{n.soon && <span className="soon-tag" data-testid="soon-tag">Soon</span>}</>;
}

function Sidebar({ my }: { my: boolean }) {
  const items = offered(my ? myNav : ourNav);
  const nav = useNavigate();
  const openAI = useStore(s => s.set);
  const signOut = useSignOut();
  const { names, members } = useCouple();
  return (
    <aside className="sidebar" aria-label="Sidebar">
      <Link to="/" className="brand" aria-label="The Forever Project">
        <span className="brand-mark"><Church size={18} /></span>
        <span className="brand-text"><div className="brand-name">The Forever Project</div>{names && <div className="brand-tag">{names}</div>}</span>
      </Link>
      {mayRead('mySpace') && <div className="switcher" role="tablist" aria-label="Space">
        <NavLink to="/" role="tab" aria-selected={!my} className={!my ? 'on' : ''} data-testid="space-our"><span className="lbl">Our space</span></NavLink>
        <NavLink to="/challenge" role="tab" aria-selected={my} className={my ? 'on' : ''} data-testid="space-my"><span className="lbl">My space</span></NavLink>
      </div>}
      <nav className="nav" aria-label={my ? 'My space' : 'Our space'}>
        <div className="eyebrow nav-group">{my ? 'My space · private to you' : 'Our space · shared'}</div>
        {items.map(n => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => (isActive ? 'on' : '')} title={n.soon ? `${n.label} (coming soon)` : n.label} data-module={n.label}>
            <NavBody n={n} />
          </NavLink>
        ))}
      </nav>
      <div className="nav-foot">
        <nav className="nav" aria-label="More">
          {offered(footNav).map(n => n.to === '/assistant'
            ? <a key={n.to} href="#assistant" onClick={e => { e.preventDefault(); openAI({ aiOpen: true }); }} title={n.label}><n.icon size={17} /><span className="nav-label">{n.label}</span></a>
            : <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? 'on' : '')} title={n.soon ? `${n.label} (coming soon)` : n.label} data-module={n.label}><NavBody n={n} /></NavLink>)}
        </nav>
        {members.length > 0 && <div className="hstack txt" style={{ padding: '4px 8px' }} data-testid="member-count"><Avatars ids={members.map(m => m.id)} /><span className="small mute txt">{members.length} {members.length === 1 ? 'member' : 'members'}</span></div>}
        {!usesApi && <button type="button" className="btn ghost sm txt" onClick={() => nav('/onboarding')} style={{ justifyContent: 'flex-start' }}>Replay onboarding</button>}
        <button type="button" className="btn ghost sm txt" onClick={() => void signOut()} style={{ justifyContent: 'flex-start' }}><LogOut size={15} />Sign out</button>
      </div>
    </aside>
  );
}

function Notifications() {
  const notifs = useStore(s => s.notifs);
  const set = useStore(s => s.set);
  const [open, setOpen] = useState(false);
  const unread = notifs.filter(n => !n.read).length;
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return; const f = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); }; document.addEventListener('mousedown', f); return () => document.removeEventListener('mousedown', f); }, [open]);
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button type="button" className="icon-btn" aria-label="Notifications" onClick={() => setOpen(o => !o)}><Bell size={18} />{unread > 0 && <span className="dot" />}</button>
      {open && (
        <div className="popover" style={{ right: 0, top: 'calc(100% + 6px)', width: 320 }}>
          <div className="hstack" style={{ justifyContent: 'space-between', padding: '6px 8px' }}><b>Notifications</b><button className="btn ghost sm" onClick={() => set({ notifs: notifs.map(n => ({ ...n, read: true })) })}>Mark all read</button></div>
          {notifs.map(n => <div key={n.id} className="row" style={{ alignItems: 'flex-start', padding: '10px 8px' }}><Avatar id={n.by} size="sm" /><div className="grow"><div className="small">{member(n.by)?.short} {n.text}</div><div className="tiny mute">{n.ago}</div></div>{!n.read && <span className="dotc" style={{ background: 'var(--rose)', marginTop: 6 }} />}</div>)}
        </div>
      )}
    </div>
  );
}

/** What the viewer's role may add from anywhere: a Helper, nothing. */
export const quickKinds = () => [
  ['Task', useSession.getState().me?.member.role !== 'helper'], ['Expense', mayRead('budget')], ['Guest', mayRead('guests') && mySides().length > 0],
  ['Note', mayRead('mySpace')], ['Memory', mayRead('journey')],
].flatMap(([kind, may]) => may ? [kind as string] : []);

function QuickAdd({ children }: { children?: never }) {
  void children;
  const open = useStore(s => s.quickOpen);
  const set = useStore(s => s.set);
  const [menu, setMenu] = useState(false);
  return (
    <div style={{ position: 'relative' }}>
      <button type="button" className="btn primary" data-pop-trigger onClick={() => setMenu(m => !m)} aria-haspopup="menu" aria-label="Quick add"><Plus size={15} /><span className="hide-m">Add</span></button>
      {menu && !open && (
        <div className="popover" role="menu" style={{ right: 0, top: 'calc(100% + 6px)' }}>
          {quickKinds().map(k => <button key={k} role="menuitem" className="menu-item" onClick={() => { setMenu(false); useStore.setState({ quickOpen: true }); sessionStorage.setItem('quickKind', k); window.dispatchEvent(new Event('quickkind')); }}>{k}</button>)}
        </div>
      )}
    </div>
  );
}

export function QuickModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { addTask, addItem, saveGuest, addEntry, categories, say } = useStore();
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [kind, setKind] = useState(sessionStorage.getItem('quickKind') ?? 'Task');
  useEffect(() => { const f = () => setKind(sessionStorage.getItem('quickKind') ?? 'Task'); window.addEventListener('quickkind', f); return () => window.removeEventListener('quickkind', f); }, []);
  const [title, setTitle] = useState(''); const [amount, setAmount] = useState(''); const [cat, setCat] = useState(categories[0]?.id ?? ''); const [due, setDue] = useState(() => inDays(7));
  const save = () => {
    if (busy) return;
    setError(''); setBusy(true);
    add().then(() => { say(`${kind} added`); setTitle(''); setAmount(''); onClose(); }, e => setError((e as Error).message || "Couldn't save it. Try again."))
      .finally(() => setBusy(false));
  };
  // The budget may load after this mounts, or the category be deleted since it was picked.
  const category = categories.some(c => c.id === cat) ? cat : '';
  const budgetReady = useSlices(open && kind === 'Expense' ? ['budget'] : []).ready;
  const noCategory = kind === 'Expense' && (!budgetReady || !categories.length);
  useEffect(() => setError(''), [kind, open]);
  /** Resolves once it's saved. Throws if it isn't, so the form stays open with what was typed. */
  async function add() {
    const { startBudgetSave, saveMemory } = useStore.getState();
    const failed = () => new Error(`The ${kind.toLowerCase()} wasn't saved. Try again.`);
    if (kind === 'Task') {
      if (!await addTask({ title: title || 'Untitled task', due })) throw failed();
    } else if (kind === 'Expense') {
      const cost = rupees(amount);
      if (!category) throw new Error('Choose a category.');
      if (Number.isNaN(cost)) throw new Error(NOT_RUPEES);
      const saved = startBudgetSave();
      addItem(category, { name: title || 'New expense', amount: cost ?? 0 });
      if (!await saved()) throw failed();
    } else if (kind === 'Guest') {
      await need('functions');
      const rsvp = Object.fromEntries(useStore.getState().functions.filter(f => f.guestEvent && f.status === 'upcoming').map(f => [f.id, 'pending' as const]));
      await saveGuest({ id: uid('g'), name: title || 'New guest', household: title || 'New', headcount: 1, side: mySides().includes('friends') ? 'friends' : mySides()[0], relation: 'Friend', city: '', tags: [], diet: 'Non-veg', phone: '', rsvp, accommodation: { needed: false }, pickup: { needed: false } }, true);
    } else if (kind === 'Note') {
      await addEntry(title || 'A note');
    } else if (kind === 'Memory') {
      await saveMemory({ id: uid('mm'), date: showMemoryDate(todayISO()), place: '', title: title || 'A new memory', story: '', tint: '#EFE4D8' }, true);
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={`Quick add · ${kind}`} foot={<><button className="btn" onClick={onClose}>Cancel</button><button className="btn primary" disabled={busy || noCategory} onClick={save}>Add {kind.toLowerCase()}</button></>}>
      <div className="seg" role="tablist">{quickKinds().map(k => <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{k}</button>)}</div>
      <Field label={kind === 'Note' || kind === 'Memory' ? 'Write it down' : 'Title'}><input className="input" autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder={kind === 'Guest' ? 'Guest name' : kind === 'Expense' ? 'What was it for?' : 'e.g. Confirm tent colours'} /></Field>
      {kind === 'Task' && <Field label="Due"><input className="input" type="date" value={due} onChange={e => setDue(e.target.value)} /></Field>}
      {open && noCategory && <Needs slices={['budget']}><p className="small mute">An expense goes under a budget category, and there are none yet. <Link to="/budget?view=sheet" onClick={onClose} style={{ textDecoration: 'underline' }}>Add one in Budget</Link></p></Needs>}
      {kind === 'Expense' && !noCategory && <div className="grid2" style={{ gap: 12 }}><Field label="Amount (₹)"><input className="input" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} /></Field><Field label="Category"><select className="select" value={category} onChange={e => { setCat(e.target.value); setError(''); }}>{!category && <option value="">Choose a category</option>}{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field></div>}
      {error && <p role="alert" className="small rose">{error}</p>}
    </Modal>
  );
}

function SearchPalette() {
  const open = useStore(s => s.searchOpen); const set = useStore(s => s.set);
  const tasks = useStore(s => s.tasks); const guests = useStore(s => s.guests); const vendors = useStore(s => s.vendors); const events = useStore(s => s.events);
  const [q, setQ] = useState(''); const nav = useNavigate();
  const index = useMemo(() => [
    ...[...ourNav, ...myNav].map(n => ({ k: 'Module', t: n.label, to: n.to })),
    ...tasks.map(t => ({ k: 'Task', t: t.title, to: '/tasks' })),
    ...guests.map(g => ({ k: 'Guest', t: g.name, to: '/guests' })),
    ...vendors.map(v => ({ k: 'Vendor', t: `${v.name} · ${v.category}`, to: `/vendors/${v.id}` })),
    ...events.map(e => ({ k: 'Event', t: e.title, to: '/events' })),
  ], [tasks, guests, vendors, events]);
  const hits = (q ? index.filter(i => i.t.toLowerCase().includes(q.toLowerCase())) : index.filter(i => i.k === 'Module')).slice(0, 8);
  const close = () => { set({ searchOpen: false }); setQ(''); };
  return (
    <Modal open={open} onClose={close} title="Search">
      <input className="input" autoFocus placeholder="Search modules, guests, tasks, vendors, events" aria-label="Search everything" value={q} onChange={e => setQ(e.target.value)} />
      <div className="rows">{hits.map((h, i) => <button key={i} className="menu-item" onClick={() => { close(); nav(h.to); }}><Chip>{h.k}</Chip><span>{h.t}</span></button>)}{hits.length === 0 && <div className="mute small">Nothing found.</div>}</div>
    </Modal>
  );
}

export function AIPanel() {
  const open = useStore(s => s.aiOpen); const set = useStore(s => s.set); const addTask = useStore(s => s.addTask); const say = useStore(s => s.say);
  const [thread, setThread] = useState<{ p: string; a: (typeof ai)[number] | null }[]>([]);
  const [text, setText] = useState(''); const [created, setCreated] = useState<Record<number, boolean>>({}); const [draft, setDraft] = useState<Record<number, string>>({}); const [editing, setEditing] = useState<number | null>(null);
  const ask = (p: string) => {
    const hit = ai.find(a => a.prompt === p) ?? ai.find(a => p.toLowerCase().includes('mass')) ?? ai[1];
    setThread(t => [...t, { p, a: null }]);
    setTimeout(() => setThread(t => t.map((m, i) => i === t.length - 1 && m.a === null ? { ...m, a: hit } : m)), 700);
    setText('');
  };
  return (
    <Drawer open={open} onClose={() => set({ aiOpen: false })} title="AI planning assistant" wide label="AI assistant"
      foot={<form style={{ display: 'flex', gap: 8, width: '100%' }} onSubmit={e => { e.preventDefault(); if (text.trim()) ask(text); }}><input className="input" aria-label="Ask the assistant" placeholder="Ask about your plan" value={text} onChange={e => setText(e.target.value)} /><button className="btn primary" type="submit" aria-label="Send"><Send size={14} /></button></form>}>
      <div className="small mute">Reads Our space only. Private items and journal entries are never sent to the assistant.</div>
      <div className="hstack">{ai.map(a => <Chip key={a.prompt} onClick={() => ask(a.prompt)} tone="solid">{a.prompt}</Chip>)}</div>
      {thread.length === 0 && <div className="mute">Pick a prompt or ask your own question. I can summarise what is left, draft messages and create tasks.</div>}
      {thread.map((m, i) => (
        <div className="chat-msg" key={i}>
          <div className="chat-user">{m.p}</div>
          {m.a === null ? <div className="stack s"><Skel w="90%" /><Skel w="70%" /><Skel w="40%" /></div> : (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="stack">
              <p>{m.a.answer}</p>
              {m.a.tasks && (
                <div className="stack s" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
                  <div className="eyebrow">Suggested tasks</div>
                  {m.a.tasks.map(t => <div key={t.title} className="row" style={{ minHeight: 40 }}><Avatar id={t.owner} size="sm" /><span className="grow">{t.title}</span><span className="small mute">{t.due}</span></div>)}
                  <button className="btn primary" disabled={created[i]} onClick={() => { m.a!.tasks!.forEach(t => addTask({ title: t.title, owners: [t.owner], due: t.due, functionId: 'wedding' })); setCreated(c => ({ ...c, [i]: true })); say('3 tasks created'); }}>{created[i] ? <><Check size={14} /> Tasks created</> : 'Create these tasks'}</button>
                </div>
              )}
              {m.a.draft && (
                <div className="stack s" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
                  <div className="eyebrow">Draft to {m.a.draft.to} · {m.a.draft.channel}</div>
                  {editing === i ? <textarea className="textarea" value={draft[i] ?? m.a.draft.body} onChange={e => setDraft(d => ({ ...d, [i]: e.target.value }))} /> : <p style={{ background: 'var(--soft)', padding: 12, borderRadius: 12 }}>{draft[i] ?? m.a.draft.body}</p>}
                  <div className="hstack"><button className="btn sm" onClick={() => { navigator.clipboard?.writeText(draft[i] ?? m.a!.draft!.body).catch(() => undefined); say('Copied'); }}><Copy size={13} /> Copy</button><button className="btn sm" onClick={() => setEditing(editing === i ? null : i)}><Pencil size={13} /> {editing === i ? 'Done' : 'Edit'}</button></div>
                </div>
              )}
            </motion.div>
          )}
        </div>
      ))}
    </Drawer>
  );
}

function MoreSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const all = offered([...ourNav, ...myNav, ...footNav.filter(f => f.to !== '/assistant')]);
  const signOut = useSignOut();
  return (
    <Drawer open={open} onClose={onClose} title="More">
      <div className="rows">{all.map(n => <button key={n.to} className="menu-item" data-module={n.label} onClick={() => { onClose(); nav(n.to); }}><n.icon size={17} />{n.label}{n.soon && <span className="soon-tag" data-testid="soon-tag">Soon</span>}</button>)}
        {showMockOnlyTools && <button className="menu-item" onClick={() => { onClose(); useStore.setState({ aiOpen: true }); }}><Wand2 size={17} />AI assistant</button>}
        <button className="menu-item" onClick={() => { onClose(); void signOut(); }}><LogOut size={17} />Sign out</button></div>
    </Drawer>
  );
}

/** Days to The wedding; a prompt while it is unmarked or undated. In API mode it counts on the real clock, as the
 * dashboard's countdown does; mock mode counts from the mock's fixed today, so its screenshots stay the same. */
function HeaderCountdown() {
  const at = useStore(s => s.workspace.weddingDateTime);
  const date = useStore(s => s.workspace.weddingDate);
  const mine = useIsPartner();
  if (!at) return mine ? <Link to="/events" className="small mute hide-m" data-testid="header-countdown">Set your wedding date</Link> : null;
  const diff = usesApi ? Date.parse(at) - Date.now() : daysUntil(date);
  const days = usesApi ? Math.floor(Math.abs(diff) / 864e5) : Math.abs(diff);
  return <span className="small mute hide-m" title="Wedding countdown" data-testid="header-countdown">{diff > 0 ? `${days} days to go` : `Married · ${days} ${days === 1 ? 'day' : 'days'} ago`}</span>;
}

function CoupleAvatars() {
  const { me, partner } = useCouple();
  const ids = [me, partner].flatMap(m => m ? [m.id] : []);
  return ids.length ? <span className="hide-m"><Avatars ids={ids} /></span> : null;
}

export default function Layout() {
  useSlices(['members']); // the names and avatars around every page
  const loc = useLocation();
  const my = isMySpace(loc.pathname);
  const theme = useStore(s => s.theme); const setS = useStore(s => s.set);
  const toast = useStore(s => s.toast);
  const quickOpen = useStore(s => s.quickOpen);
  const reduce = useReducedMotion();
  const [more, setMore] = useState(false);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  useEffect(() => { document.body.dataset.space = my ? 'my' : 'our'; }, [my]);
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  useEffect(() => { if (!showMockOnlyTools) return; const f = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setS({ searchOpen: true }); } }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [setS]);
  return (
    <div className="app">
      <Sidebar my={my} />
      <div className="main">
        <header className="topbar" role="banner">
          <span className="crumb">{titleFor(loc.pathname)}</span>
          {my && <Chip tone="plum"><span><span className="hide-m">My space · </span>private</span></Chip>}
          {showMockOnlyTools && <button type="button" className="search" onClick={() => setS({ searchOpen: true })} aria-label="Open search" style={{ cursor: 'text', textAlign: 'left' }}><Search size={15} /><span className="grow">Search</span><span className="kbd"><Command size={10} style={{ verticalAlign: -1 }} /> K</span></button>}
          <span className="spacer" />
          <HeaderCountdown />
          {quickKinds().length > 0 && <QuickAdd />}
          {showMockOnlyTools && <button type="button" className="icon-btn hide-m" aria-label="Open AI assistant" onClick={() => setS({ aiOpen: true })}><Wand2 size={18} /></button>}
          <button type="button" className="icon-btn" aria-label="Toggle theme" onClick={() => setS({ theme: theme === 'dark' ? 'light' : 'dark' })}>{theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}</button>
          {showMockOnlyTools && <Notifications />}
          <CoupleAvatars />
        </header>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={loc.pathname} initial={{ opacity: 0, x: reduce ? 0 : 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: reduce ? 0 : -14 }} transition={{ duration: reduce ? 0 : 0.2, ease: EASE }}>
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </div>
      <nav className="tabbar" aria-label="Primary" style={mayRead('mySpace') ? undefined : { gridTemplateColumns: 'repeat(4, 1fr)' }}>
        <NavLink to="/" end className={({ isActive }) => (isActive ? 'on' : '')}><Home size={20} />Home</NavLink>
        <NavLink to="/tasks" className={({ isActive }) => (isActive ? 'on' : '')}><ListChecks size={20} />Tasks</NavLink>
        {mayRead('mySpace') && <NavLink to="/challenge" className={({ isActive }) => (isActive ? 'on' : '')}><Flame size={20} />Challenge</NavLink>}
        <NavLink to="/events" className={({ isActive }) => (isActive ? 'on' : '')}><CalendarDays size={20} />Events</NavLink>
        <button type="button" onClick={() => setMore(true)} aria-label="More"><Menu size={20} />More</button>
      </nav>
      {quickKinds().length > 0 && <button type="button" className="fab" aria-label="Floating quick add" onClick={() => { sessionStorage.setItem('quickKind', 'Task'); window.dispatchEvent(new Event('quickkind')); setS({ quickOpen: true }); }}><Plus size={22} /></button>}
      <MoreSheet open={more} onClose={() => setMore(false)} />
      {showMockOnlyTools && <><AIPanel /><SearchPalette /></>}
      <QuickModal open={quickOpen} onClose={() => setS({ quickOpen: false })} />
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}
