import { Suspense, useEffect } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Toaster, toast } from 'sonner';
import { PanelLeft, Search, Sun, Moon, Plus, Sparkles, Lock, LayoutGrid, House, ListChecks, Flame, CalendarHeart, SquareCheck, Receipt, UserPlus, StickyNote, Heart, ChevronsUpDown, Keyboard, Scale, Store, ShoppingBag, Plane } from 'lucide-react';
import { presence, member } from '@mock';
import { workspace, useLive } from '../data/live';
import { daysUntil } from '../data/source';
import { useStore, onApiError, type QuickKind } from '../store';
import { OUR, MY, EXTRA, MY_PATHS, titleFor } from '../nav';
import { useIsMobile } from '../hooks';
import { Avatar, Kbd, Popover, Sheet, MemberAvatars } from './ui';
import { CommandPalette } from './CommandPalette';
import { Shortcuts } from './Shortcuts';
import { Hotkeys } from './Hotkeys';
import { Notifications } from './Notifications';
import { AIPanel } from './AIPanel';
import { QuickAdd } from './QuickAdd';

const quickItems: { k: Exclude<QuickKind, null>; label: string; icon: typeof SquareCheck; key: string }[] = [
  { k: 'task', label: 'Task', icon: SquareCheck, key: 'n t' }, { k: 'expense', label: 'Expense', icon: Receipt, key: 'n e' }, { k: 'guest', label: 'Guest', icon: UserPlus, key: 'n g' },
  { k: 'note', label: 'Note', icon: StickyNote, key: 'n n' }, { k: 'memory', label: 'Memory', icon: Heart, key: 'n m' }, { k: 'decision', label: 'Decision', icon: Scale, key: 'n d' },
  { k: 'vendor', label: 'Vendor', icon: Store, key: 'n v' }, { k: 'shopping', label: 'Shopping item', icon: ShoppingBag, key: 'n s' }, { k: 'research', label: 'Research item', icon: Plane, key: 'n r' },
];

function moduleOf(path: string) { return path === '/' ? 'Home' : titleFor('/' + path.split('/')[1]); }

export function Layout() {
  const mobile = useIsMobile();
  useLive();  // render again when the API's wedding data lands
  // Api mode: read everything from the server once (mock mode: nothing to do).
  useEffect(() => { onApiError(m => toast.error(m)); void useStore.getState().loadAll(); }, []);
  const loc = useLocation(); const nav = useNavigate();
  const { theme, setTheme, collapsed, toggleCollapsed, setUI, newMenu, more } = useStore();
  const isMy = MY_PATHS.has(loc.pathname);
  useEffect(() => { document.documentElement.dataset.theme = theme; document.documentElement.dataset.space = isMy ? 'my' : 'our'; }, [theme, isMy]);
  useEffect(() => { document.querySelector('.main')?.scrollTo(0, 0); setUI({ more: false, bell: false, newMenu: false }); }, [loc.pathname, setUI]);

  const shared = <><Hotkeys /><CommandPalette /><Shortcuts /><AIPanel /><QuickAdd /><Toaster position={mobile ? 'top-center' : 'bottom-right'} theme={theme} toastOptions={{ style: { fontFamily: 'var(--ui)' } }} /></>;
  const themeBtn = <button className="icon-btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme" title="Toggle theme">{theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}</button>;
  const content = <Suspense fallback={<div className="page muted">Loading…</div>}><Outlet /></Suspense>;

  if (mobile) {
    const tabs = [{ to: '/', label: 'Home', icon: House }, { to: '/tasks', label: 'Tasks', icon: ListChecks }, { to: '/challenge', label: 'Challenge', icon: Flame }, { to: '/events', label: 'Events', icon: CalendarHeart }];
    return (
      <div className="app" style={{ flexDirection: 'column' }}>
        <div className="mheader">
          <div className="grow" style={{ minWidth: 0 }}>
            <button className="space-pill" aria-label="Switch space" onClick={() => nav(isMy ? '/' : '/challenge')}>{isMy ? <Lock size={11} /> : <span>◯◯</span>}{isMy ? 'My space' : 'Our space'}<ChevronsUpDown size={11} /></button>
            <div className="disp ell" style={{ fontSize: 26, lineHeight: 1.1, marginTop: 3 }}>{titleFor(loc.pathname === '/' ? '/' : '/' + loc.pathname.split('/')[1])}</div>
          </div>
          <button className="icon-btn" style={{ borderRadius: '50%', width: 38, height: 38 }} onClick={() => setUI({ cmdk: true })} aria-label="Search"><Search size={16} /></button>
          <button className="icon-btn" style={{ borderRadius: '50%', width: 38, height: 38, color: 'var(--rose)' }} onClick={() => setUI({ ai: true })} aria-label="Ask Forever"><Sparkles size={16} /></button>
          <button className="icon-btn" style={{ borderRadius: '50%', width: 38, height: 38 }} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle theme">{theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}</button>
        </div>
        <main className="main">{content}</main>
        <button className="fab" aria-label="Quick add" onClick={() => setUI({ newMenu: true })}><Plus size={24} /></button>
        <nav className="tabbar" aria-label="Primary">
          {tabs.map(t => <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => (isActive ? 'on' : '')}><t.icon size={21} />{t.label}</NavLink>)}
          <button className={more ? 'on' : ''} onClick={() => setUI({ more: true })} aria-label="More"><LayoutGrid size={21} />More</button>
        </nav>
        <Sheet open={newMenu} onClose={() => setUI({ newMenu: false })} title="Quick add">
          <div className="more-grid" style={{ gridTemplateColumns: 'repeat(3,1fr)' }}>{quickItems.map(q => <a key={q.k} href="#" onClick={e => { e.preventDefault(); setUI({ newMenu: false, quick: q.k }); }}><q.icon size={20} />{q.label}</a>)}</div>
        </Sheet>
        <Sheet open={more} onClose={() => setUI({ more: false })} title="Everything">
          <div className="eyebrow mb8">Our space · Planning together</div>
          <div className="more-grid">{OUR.map(n => <NavLink key={n.to} to={n.to}><n.icon size={20} />{n.label}</NavLink>)}</div>
          <div className="eyebrow mb8 mt16">My space · Private to you, Thomas</div>
          <div className="more-grid">{MY.map(n => <NavLink key={n.to} to={n.to}><n.icon size={20} />{n.label}</NavLink>)}</div>
          <div className="eyebrow mb8 mt16">More</div>
          <div className="more-grid">{EXTRA.map(n => <NavLink key={n.to} to={n.to}><n.icon size={20} />{n.label}</NavLink>)}</div>
        </Sheet>
        {shared}
      </div>
    );
  }

  const items = isMy ? MY : OUR;
  return (
    <div className="app">
      <aside className={'sidebar' + (collapsed ? ' collapsed' : '')} aria-label="Sidebar">
        <div className="logo">
          <span className="logo-mark"><i /><i /></span>
          <div className="grow brand-wrap"><div className="brand">The Forever Project</div><div className="tiny muted" style={{ marginTop: 3 }}>Thomas &amp; Helena · 30 Jan 2027</div></div>
          <button className="btn ghost icon" onClick={toggleCollapsed} title="Collapse sidebar ( [ )" aria-label="Collapse sidebar"><PanelLeft size={16} /></button>
        </div>
        <div className="space-switch">
          <button className={!isMy ? 'on' : ''} onClick={() => nav('/')} title="Our space"><span style={{ display: 'inline-flex' }}><span style={{ width: 9, height: 9, borderRadius: '50%', border: '1.5px solid currentColor' }} /><span style={{ width: 9, height: 9, borderRadius: '50%', border: '1.5px solid currentColor', marginLeft: -3 }} /></span>{!collapsed && 'Our space'}</button>
          <button className={isMy ? 'on' : ''} onClick={() => nav('/challenge')} title="My space"><Lock size={12} />{!collapsed && 'My space'}</button>
        </div>
        <nav className="nav" aria-label="Modules">
          <div className="nav-h">{isMy ? 'Private to you, Thomas' : 'Planning together'}</div>
          {items.map(n => <NavLink key={n.to} to={n.to} end={n.to === '/'} title={`${n.label}${n.g ? '  ·  g ' + n.g : ''}`} className={({ isActive }) => (isActive ? 'active' : '')}><n.icon size={16} /><span>{n.label}</span>{n.ct && !collapsed && <span className="ct">{n.ct}</span>}</NavLink>)}
          <div className="nav-h" style={{ paddingTop: 18 }}>More</div>
          {EXTRA.map(n => <NavLink key={n.to} to={n.to} title={n.label} className={({ isActive }) => (isActive ? 'active' : '')}><n.icon size={16} /><span>{n.label}</span></NavLink>)}
        </nav>
        <div className="side-foot">
          <button className="btn" onClick={() => setUI({ ai: true })} title="Ask Forever" style={{ justifyContent: collapsed ? 'center' : 'flex-start', width: '100%' }}><Sparkles size={16} color="var(--rose)" /><span className="lbl grow" style={{ textAlign: 'left' }}>Ask Forever</span></button>
          <div className="flex ai-c g8" style={{ padding: '2px 4px', justifyContent: 'space-between' }}>
            <button className="btn ghost icon" onClick={() => setUI({ help: true })} title="Keyboard shortcuts ( ? )" aria-label="Keyboard shortcuts"><Keyboard size={16} /></button>
            {!collapsed && <MemberAvatars />}
          </div>
        </div>
      </aside>
      <div className="main-col">
        <header className="topbar">
          <button className="search-btn" onClick={() => setUI({ cmdk: true })} aria-label="Search or jump to"><Search size={15} /><span className="grow">Search or jump to…</span><Kbd keys={['⌘', 'K']} /></button>
          <div className="grow" />
          <div className="flex ai-c g8 small muted" title="Live presence"><span className="live-dot" />{member(presence.member)?.short} is in {presence.module}</div>
          <span className="stack"><Avatar id="thomas" size={28} /><Avatar id="helena" size={28} live /></span>
          {themeBtn}
          <Notifications />
          <div style={{ position: 'relative' }}>
            <button data-pop-trigger className="btn primary" onClick={() => setUI({ newMenu: !newMenu, bell: false })} aria-haspopup="menu" title="Create new"><Plus size={15} />New</button>
            <Popover open={newMenu} onClose={() => setUI({ newMenu: false })} width={230}>
              <div style={{ padding: 6 }}>{quickItems.map(q => <button key={q.k} className="menu-i" onClick={() => setUI({ newMenu: false, quick: q.k })}><q.icon size={15} /><span className="grow">{q.label}</span><Kbd keys={q.key.split(' ')} /></button>)}</div>
            </Popover>
          </div>
        </header>
        <main className="main" data-module={moduleOf(loc.pathname)}>{content}</main>
      </div>
      {shared}
    </div>
  );
}
void workspace; void daysUntil;
