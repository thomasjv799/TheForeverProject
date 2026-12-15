import { useEffect, useState } from 'react';
import { Routes, Route, NavLink, useLocation, useNavigate, Navigate } from 'react-router-dom';
import { motion } from 'motion/react';
import { Home, CheckCircle2, Flame, CalendarDays, MoreHorizontal, Plus, Bell, Search, Sparkles, Moon, Sun, Settings } from 'lucide-react';
import * as M from '@mock';
import { useStore, onApiError } from './store';
import { useUI, NAV, isMyRoute } from './uistate';
import { useIsMobile, Segmented, Popover, Toaster, useSheetDepth, ActionsContext, Avatars, Avatar, cx, toast } from './ui';
import { AddTaskSheet, EventEditSheet, MoreSheet, GoToSheet, AISheet, ICONS } from './sheets';
import HomePage from './pages/HomePage';
import EventsPage from './pages/EventsPage';
import TasksPage from './pages/TasksPage';
import BudgetPage from './pages/BudgetPage';
import GuestsPage from './pages/GuestsPage';
import LogisticsPage from './pages/LogisticsPage';
import VendorsPage from './pages/VendorsPage';
import DocumentsPage from './pages/DocumentsPage';
import ChallengePage from './pages/ChallengePage';
import { GroomingPage, GoalsPage } from './pages/MySpacePages';
import { ShoppingPage, InspirationPage } from './pages/ShoppingPages';
import { JourneyPage, HoneymoonPage, DecisionsPage } from './pages/StoryPages';
import { MembersPage, LifePage } from './pages/SettingsPages';
import Onboarding from './pages/Onboarding';

function GlobalActions() {
  const [add, setAdd] = useState(false); const [bell, setBell] = useState(false);
  const { set } = useUI(); const nav = useNavigate(); const read = useStore(s => s.notifRead); const setS = useStore(s => s.set);
  const unread = M.notifications.filter(n => !n.read && !read[n.id]).length;
  return (
    <>
      <button className="iconbtn press hide-m" aria-label="Search" onClick={() => set({ goOpen: true })}><Search size={16} /></button>
      <div style={{ position: 'relative' }} className="hide-m">
        <button className="iconbtn press" aria-label="Notifications" onClick={() => setBell(!bell)}><Bell size={16} />{unread > 0 && <span className="dot" style={{ position: 'absolute', top: 4, right: 4, width: 9, height: 9, background: 'var(--rose)', border: '2px solid var(--surface2)' }} />}</button>
        <Popover open={bell} onClose={() => setBell(false)} testId="notif-pop" style={{ width: 300 }}>
          <div style={{ padding: '8px 12px', fontWeight: 600 }}>Notifications</div>
          {M.notifications.map(n => <button key={n.id} className="press-row" style={{ display: 'flex', gap: 10, padding: '8px 12px', width: '100%', textAlign: 'left', alignItems: 'flex-start' }} onClick={() => setS({ notifRead: { ...read, [n.id]: true } })}><Avatar id={n.by} size={26} /><span className="grow" style={{ fontSize: 13.5 }}>{n.text}<br /><span className="tiny">{n.ago}</span></span>{!n.read && !read[n.id] && <i className="dot" style={{ background: 'var(--rose)', marginTop: 6 }} />}</button>)}
        </Popover>
      </div>
      <div style={{ position: 'relative' }}>
        <button className="iconbtn press" style={{ background: 'var(--rose)', color: '#fff' }} aria-label="Quick add" data-testid="quick-add" onClick={() => setAdd(!add)}><Plus size={17} /></button>
        <Popover open={add} onClose={() => setAdd(false)} testId="quick-menu">
          <div className="menu">
            <button onClick={() => { setAdd(false); set({ taskSheet: true }); }}>New task</button>
            <button onClick={() => { setAdd(false); set({ eventSheet: 'new' }); }}>New event</button>
            <button onClick={() => { setAdd(false); nav('/guests'); }}>New guest</button>
            <button onClick={() => { setAdd(false); nav('/budget'); toast('Add an expense under a category'); }}>New expense</button>
            <button onClick={() => { setAdd(false); nav('/journey'); }}>New memory</button>
          </div>
        </Popover>
      </div>
      <button className="iconbtn press" aria-label="AI assistant" data-testid="ai-open" onClick={() => set({ aiOpen: true })}><Sparkles size={16} /></button>
    </>
  );
}

function Sidebar() {
  const loc = useLocation(); const nav = useNavigate(); const my = isMyRoute(loc.pathname); const { theme, set } = useStore(); const ui = useUI();
  const dark = document.documentElement.dataset.theme === 'dark';
  const items = my ? NAV.my : NAV.our;
  return (
    <aside className="sidebar glass hide-m" data-testid="sidebar">
      <div className="brand"><div className="logo">F</div><span className="lbl-t">Forever</span></div>
      <div style={{ padding: '0 4px 6px' }}><Segmented full testId="space-switch" value={my ? 'my' : 'our'} onChange={v => nav(v === 'my' ? '/challenge' : '/')} options={[{ value: 'our', label: 'Our space' }, { value: 'my', label: 'My space' }]} /></div>
      {my && <div className="tiny lbl-t" style={{ padding: '2px 10px 0' }}>Private to you. Helena sees status only.</div>}
      <div className="navgroup">{my ? 'My space' : 'Our space'}</div>
      {items.map(n => <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => cx('navitem press', isActive && 'active')} data-testid={'nav-' + n.to}>{ICONS[n.icon]}<span className="lbl-t">{n.label}</span></NavLink>)}
      <div style={{ flex: 1 }} />
      <button className="navitem press" onClick={() => ui.set({ aiOpen: true })}><Sparkles size={18} /><span className="lbl-t">AI assistant</span></button>
      <button className="navitem press" aria-label="Toggle dark mode" data-testid="dark-toggle" onClick={() => set({ theme: dark ? 'light' : 'dark' })}>{dark ? <Sun size={18} /> : <Moon size={18} />}<span className="lbl-t">{dark ? 'Light mode' : 'Dark mode'}</span></button>
      <NavLink to="/members" className={({ isActive }) => cx('navitem press', isActive && 'active')}><Settings size={18} /><span className="lbl-t">Members & settings</span></NavLink>
      <div className="hstack lbl-t" style={{ padding: '8px 10px' }}><Avatars ids={['thomas', 'helena', 'amma', 'jerin']} size={24} /><span className="tiny">4 members</span></div>
      {theme === 'system' && null}
    </aside>
  );
}

function TabBar() {
  const { set } = useUI();
  const tabs = [{ l: 'Home', to: '/', I: Home }, { l: 'Tasks', to: '/tasks', I: CheckCircle2 }, { l: 'Challenge', to: '/challenge', I: Flame }, { l: 'Events', to: '/events', I: CalendarDays }];
  return (
    <nav className="tabbar glass" data-testid="tabbar" aria-label="Tabs">
      {tabs.map(t => <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => cx('press', isActive && 'on')}><t.I size={23} />{t.l}</NavLink>)}
      <button className="press" data-testid="tab-more" onClick={() => set({ moreOpen: true })}><MoreHorizontal size={23} />More</button>
    </nav>
  );
}

function Shell() {
  const loc = useLocation(); const mobile = useIsMobile(); const depth = useSheetDepth(); const my = isMyRoute(loc.pathname);
  const seg = loc.pathname.split('/')[1] || 'home';
  return (
    <div className={cx('shell', mobile && 'mobile')} data-space={my ? 'my' : 'our'}>
      {!mobile && <Sidebar />}
      <motion.div className="stage" animate={mobile ? { scale: depth > 0 ? 0.94 : 1, borderRadius: depth > 0 ? 22 : 0, y: depth > 0 ? 8 : 0 } : undefined} transition={{ type: 'spring', duration: 0.45, bounce: 0 }}>
        <ActionsContext.Provider value={<GlobalActions />}>
          <motion.div key={seg} style={{ position: 'absolute', inset: 0 }} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', duration: 0.35, bounce: 0 }}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/more" element={<HomePage openMore />} />
              <Route path="/ai" element={<HomePage openAI />} />
              <Route path="/events/:id?" element={<EventsPage />} />
              <Route path="/tasks/:id?" element={<TasksPage />} />
              <Route path="/budget" element={<BudgetPage />} />
              <Route path="/guests/:id?" element={<GuestsPage />} />
              <Route path="/logistics" element={<LogisticsPage />} />
              <Route path="/vendors/:id?" element={<VendorsPage />} />
              <Route path="/documents" element={<DocumentsPage />} />
              <Route path="/shopping" element={<ShoppingPage />} />
              <Route path="/inspiration" element={<InspirationPage />} />
              <Route path="/journey" element={<JourneyPage />} />
              <Route path="/honeymoon" element={<HoneymoonPage />} />
              <Route path="/decisions" element={<DecisionsPage />} />
              <Route path="/members" element={<MembersPage />} />
              <Route path="/settings" element={<Navigate to="/members" replace />} />
              <Route path="/life" element={<LifePage />} />
              <Route path="/challenge" element={<ChallengePage />} />
              <Route path="/grooming" element={<GroomingPage />} />
              <Route path="/goals" element={<GoalsPage />} />
              <Route path="/journal" element={<GoalsPage journalFirst />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </motion.div>
        </ActionsContext.Provider>
      </motion.div>
      {mobile && <TabBar />}
      <AddTaskSheet /><EventEditSheet /><MoreSheet /><GoToSheet /><AISheet />
    </div>
  );
}

export default function App() {
  const theme = useStore(s => s.theme); const loc = useLocation();
  // Api mode: these read-only slices arrive after the first render; subscribing re-renders the pages that read them through `live`.
  useStore(s => s.functions); useStore(s => s.workspace); useStore(s => s.runSheets); useStore(s => s.contributions); useStore(s => s.chalStats);
  useEffect(() => { onApiError(toast); void useStore.getState().loadAll(); }, []);
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => { document.documentElement.dataset.theme = theme === 'system' ? (mq.matches ? 'dark' : 'light') : theme; };
    apply(); mq.addEventListener('change', apply); return () => mq.removeEventListener('change', apply);
  }, [theme]);
  useEffect(() => { const my = isMyRoute(loc.pathname); document.documentElement.dataset.space = my ? 'my' : 'our'; }, [loc.pathname]);
  return (
    <>
      <Routes>
        <Route path="/onboarding" element={<Onboarding />} />
        <Route path="*" element={<Shell />} />
      </Routes>
      <Toaster />
    </>
  );
}
