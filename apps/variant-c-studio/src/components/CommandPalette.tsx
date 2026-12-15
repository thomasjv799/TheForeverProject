import { Command } from 'cmdk';
import { useNavigate } from 'react-router-dom';
import { Search, Receipt, UserPlus, SquareCheck, StickyNote, Heart, Sparkles, Moon, Keyboard, User, Store as StoreI, CalendarDays, ListChecks, ArrowRight, Scale, ShoppingBag, Plane, Users } from 'lucide-react';
import { members, fmtShort, fmtDate } from '@mock';
import { functions } from '../data/live';
import { useStore } from '../store';
import { ALL } from '../nav';

// Ranked matching instead of cmdk's loose fuzzy match ("Rohan" should not surface "Forever Challenge").
const paletteFilter = (value: string, search: string, keywords?: string[]) => {
  const q = search.trim().toLowerCase();
  if (!q) return 1;
  const v = (value + ' ' + (keywords ?? []).join(' ')).toLowerCase();
  if (v.startsWith(q)) return 1;
  if (v.split(/[\s·,()/&-]+/).some(w => w.startsWith(q))) return 0.9;
  return v.includes(q) ? 0.6 : 0;
};

export function CommandPalette() {
  const open = useStore(s => s.cmdk); const setUI = useStore(s => s.setUI);
  const { guests, tasks, vendors, decisions, theme, setTheme } = useStore();
  const nav = useNavigate();
  const run = (f: () => void) => () => { setUI({ cmdk: false }); setTimeout(f, 0); };
  const go = (to: string) => run(() => nav(to));
  return (
    <Command.Dialog open={open} onOpenChange={o => setUI({ cmdk: o })} label="Command palette" loop filter={paletteFilter}>
      <Command.Input placeholder="Search guests, tasks, vendors, events, or run an action…" aria-label="Command palette search" />
      <Command.List>
        <Command.Empty>No matches. Try “Helena”, “Mariamma” or “budget”.</Command.Empty>
        <Command.Group heading="Jump to">
          {ALL.map(n => <Command.Item key={n.to} value={'go ' + n.label} onSelect={go(n.to)}><n.icon size={15} />{n.label}{n.g && <span className="cmd-meta">g {n.g}</span>}</Command.Item>)}
        </Command.Group>
        <Command.Group heading="Actions">
          <Command.Item value="action add expense" onSelect={run(() => setUI({ quick: 'expense' }))}><Receipt size={15} />Add expense<span className="cmd-meta">n e</span></Command.Item>
          <Command.Item value="action add guest" onSelect={run(() => setUI({ quick: 'guest' }))}><UserPlus size={15} />Add guest<span className="cmd-meta">n g</span></Command.Item>
          <Command.Item value="action add task" onSelect={run(() => setUI({ quick: 'task' }))}><SquareCheck size={15} />Add task<span className="cmd-meta">n t</span></Command.Item>
          <Command.Item value="action add note" onSelect={run(() => setUI({ quick: 'note' }))}><StickyNote size={15} />Add note<span className="cmd-meta">n n</span></Command.Item>
          <Command.Item value="action add memory" onSelect={run(() => setUI({ quick: 'memory' }))}><Heart size={15} />Add memory<span className="cmd-meta">n m</span></Command.Item>
          <Command.Item value="action new decision" onSelect={run(() => setUI({ quick: 'decision' }))}><Scale size={15} />New decision<span className="cmd-meta">n d</span></Command.Item>
          <Command.Item value="action new vendor" onSelect={run(() => setUI({ quick: 'vendor' }))}><StoreI size={15} />New vendor<span className="cmd-meta">n v</span></Command.Item>
          <Command.Item value="action add shopping item" onSelect={run(() => setUI({ quick: 'shopping' }))}><ShoppingBag size={15} />Add shopping item<span className="cmd-meta">n s</span></Command.Item>
          <Command.Item value="action add research item honeymoon" onSelect={run(() => setUI({ quick: 'research' }))}><Plane size={15} />Add research item<span className="cmd-meta">n r</span></Command.Item>
          <Command.Item value="action ask forever ai" onSelect={run(() => setUI({ ai: true }))}><Sparkles size={15} />Ask Forever</Command.Item>
          <Command.Item value="action toggle theme dark light" onSelect={run(() => setTheme(theme === 'dark' ? 'light' : 'dark'))}><Moon size={15} />Toggle theme<span className="cmd-meta">{theme === 'dark' ? 'to light' : 'to dark'}</span></Command.Item>
          <Command.Item value="action keyboard shortcuts help" onSelect={run(() => setUI({ help: true }))}><Keyboard size={15} />Keyboard shortcuts<span className="cmd-meta">?</span></Command.Item>
          <Command.Item value="action replay onboarding" onSelect={go('/onboarding')}><ArrowRight size={15} />Replay onboarding</Command.Item>
        </Command.Group>
        <Command.Group heading="Events">
          {functions.map(f => <Command.Item key={f.id} value={`event ${f.name} ${f.venue}`} onSelect={go('/events/' + f.id)}><CalendarDays size={15} />{f.name}<span className="cmd-meta">{fmtDate(f.date)} · {f.venue}</span></Command.Item>)}
        </Command.Group>
        <Command.Group heading="People">
          {members.map(m => <Command.Item key={m.id} value={`person ${m.name} ${m.short} ${m.role}`} onSelect={go('/settings')}><Users size={15} />{m.name}<span className="cmd-meta">{m.scope}</span></Command.Item>)}
        </Command.Group>
        <Command.Group heading="Guests">
          {guests.slice(0, 80).map(g => <Command.Item key={g.id} value={`guest ${g.name} ${g.household} ${g.city} ${g.relation}`} onSelect={go('/guests?q=' + encodeURIComponent(g.name))}><User size={15} />{g.name}<span className="cmd-meta">{g.side} · {g.city}</span></Command.Item>)}
        </Command.Group>
        <Command.Group heading="Tasks">
          {tasks.map(t => <Command.Item key={t.id} value={`task ${t.title}`} onSelect={go('/tasks?open=' + t.id)}><ListChecks size={15} />{t.title}<span className="cmd-meta">due {fmtShort(t.due)}</span></Command.Item>)}
        </Command.Group>
        <Command.Group heading="Decisions">
          {decisions.map(d => <Command.Item key={d.id} value={`decision ${d.question}`} onSelect={go('/decisions')}><Scale size={15} />{d.question}</Command.Item>)}
        </Command.Group>
        <Command.Group heading="Vendors">
          {vendors.map(v => <Command.Item key={v.id} value={`vendor ${v.name} ${v.category}`} onSelect={go('/vendors/' + v.id)}><StoreI size={15} />{v.name}<span className="cmd-meta">{v.category} · {v.status}</span></Command.Item>)}
        </Command.Group>
      </Command.List>
      <div className="flex g12 small muted" style={{ padding: '8px 14px', borderTop: '1px solid var(--line)' }}><span><span className="kbd">↑↓</span> navigate</span><span><span className="kbd">↵</span> select</span><span><span className="kbd">esc</span> close</span><Search size={13} style={{ marginLeft: 'auto' }} /></div>
    </Command.Dialog>
  );
}
