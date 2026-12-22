import { useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useStore } from './store';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import { EventsPage, EventDetail, Programme } from './pages/Events';
import TasksPage from './pages/Tasks';
import BudgetPage from './pages/Budget';
import GuestsPage from './pages/Guests';
import LogisticsPage, { CheckIn } from './pages/Logistics';
import VendorsPage, { VendorDetail } from './pages/Vendors';
import DocumentsPage from './pages/Documents';
import ChallengePage, { ChallengeSetup } from './pages/Challenge';
import { Grooming, Goals, Journal } from './pages/MySpace';
import { Shopping, Inspiration, Journey, Honeymoon, Decisions } from './pages/OurSpace';
import MembersPage, { Assistant, LifeAfter } from './pages/Members';
import Onboarding from './pages/Onboarding';
import SignIn, { InviteOnly } from './pages/SignIn';
import { useSession } from './session';
import ComingSoon from './pages/ComingSoon';
import { usesApi } from './data/source';

/** Signed out, any route shows the sign-in screen at its own address, so signing in returns there (#30). */
export default function App() {
  const status = useSession(s => s.status);
  const check = useSession(s => s.check);
  useEffect(() => { void check(); }, [check]);
  if (status === 'checking') return null;
  if (status === 'signedOut') return <SignIn />;
  if (status === 'inviteOnly') return <InviteOnly />;
  if (status === 'unreachable') return <Unreachable />;
  return <SignedIn />;
}

function Unreachable() {
  return (
    <main className="onb-main" style={{ margin: '0 auto', minHeight: '100vh', justifyContent: 'center' }}>
      <h1 className="display" style={{ fontSize: 40 }}>Can't reach The Forever Project</h1>
      <p className="mute">Check your connection and try again.</p>
      <div><button type="button" className="btn primary" onClick={() => window.location.reload()}>Try again</button></div>
    </main>
  );
}

function SignedIn() {
  // Mock mode keeps its seeded, saved tasks; api mode fetches them once here.
  const loadTasks = useStore(s => s.loadTasks);
  const loadCalendar = useStore(s => s.loadCalendar);
  const loadBudget = useStore(s => s.loadBudget);
  const loadGuests = useStore(s => s.loadGuests);
  const loadVendors = useStore(s => s.loadVendors);
  const loadDocuments = useStore(s => s.loadDocuments);
  const loadShopping = useStore(s => s.loadShopping);
  const loadMySpace = useStore(s => s.loadMySpace);
  const loadJourney = useStore(s => s.loadJourney);
  const loadTrip = useStore(s => s.loadTrip);
  const loadConnections = useStore(s => s.loadConnections);
  const loadMembers = useStore(s => s.loadMembers);
  // Tasks first: it learns the members the calendar's `who` lists, the trip's votes and the activity feed name.
  // Onboarding (#37, #39): whoever /me says is due it goes there first, whatever they opened.
  const onboardingDue = useSession(s => !!s.me?.onboarding);
  const { pathname } = useLocation();
  // Members before anything else: they name the viewer, and every slice keys members by their slug (#27).
  useEffect(() => {
    void loadMembers().then(() => {
      void loadTasks().then(() => { void loadCalendar(); void loadTrip(); void loadConnections(); });
      void loadBudget(); void loadGuests(); void loadVendors(); void loadDocuments(); void loadShopping(); void loadMySpace(); void loadJourney();
    });
  }, [loadMembers, loadTasks, loadCalendar, loadBudget, loadGuests, loadVendors, loadDocuments, loadShopping, loadMySpace, loadJourney, loadTrip, loadConnections]);
  if (usesApi && onboardingDue && pathname !== '/onboarding') return <Navigate to="/onboarding" replace />;
  return (
    <Routes>
      <Route path="/onboarding" element={<Onboarding />} />
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="events" element={<EventsPage />} />
        <Route path="events/:id" element={<EventDetail />} />
        <Route path="events/:id/programme" element={<Programme />} />
        <Route path="tasks" element={<TasksPage />} />
        <Route path="budget" element={<BudgetPage />} />
        <Route path="guests" element={<GuestsPage />} />
        <Route path="logistics" element={<LogisticsPage />} />
        <Route path="checkin" element={<CheckIn />} />
        <Route path="vendors" element={<VendorsPage />} />
        <Route path="vendors/:id" element={<VendorDetail />} />
        <Route path="documents" element={<DocumentsPage />} />
        <Route path="vault" element={<DocumentsPage vault />} />
        <Route path="challenge" element={<ChallengePage />} />
        <Route path="challenge/setup" element={<ChallengeSetup />} />
        <Route path="grooming" element={<Grooming />} />
        <Route path="goals" element={<Goals />} />
        <Route path="journal" element={<Journal />} />
        <Route path="shopping" element={<Shopping />} />
        <Route path="inspiration" element={usesApi ? <ComingSoon /> : <Inspiration />} />
        <Route path="journey" element={<Journey />} />
        <Route path="honeymoon" element={<Honeymoon />} />
        <Route path="decisions" element={usesApi ? <ComingSoon /> : <Decisions />} />
        <Route path="assistant" element={usesApi ? <Navigate to="/" replace /> : <Assistant />} />
        <Route path="members" element={<MembersPage />} />
        <Route path="settings" element={<MembersPage />} />
        <Route path="after" element={usesApi ? <ComingSoon /> : <LifeAfter />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
