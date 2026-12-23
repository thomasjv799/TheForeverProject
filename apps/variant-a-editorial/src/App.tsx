import { useEffect, type ReactElement } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import { Needs } from './components/Needs';
import type { Slice } from './loads';
import Dashboard from './pages/Dashboard';
import { EventsPage, EventDetail, Programme } from './pages/Events';
import TasksPage from './pages/Tasks';
import BudgetPage, { ContributionsPage } from './pages/Budget';
import GuestsPage from './pages/Guests';
import LogisticsPage, { CheckIn } from './pages/Logistics';
import VendorsPage, { VendorDetail } from './pages/Vendors';
import DocumentsPage from './pages/Documents';
import ChallengePage, { ChallengeSetup } from './pages/Challenge';
import { Grooming, Goals, Journal } from './pages/MySpace';
import { Shopping, Inspiration, Journey, Honeymoon } from './pages/OurSpace';
import Decisions from './pages/Decisions';
import MembersPage, { Assistant, LifeAfter } from './pages/Members';
import Onboarding from './pages/Onboarding';
import SignIn, { InviteOnly } from './pages/SignIn';
import { useSession } from './session';
import ComingSoon from './pages/ComingSoon';
import { usesApi } from './data/source';
import { mayRead, mayManageSources } from './store';

/** Signed out, any route shows the sign-in screen at its own address, so signing in returns there (#30). */
export default function App() {
  const status = useSession(s => s.status);
  const check = useSession(s => s.check);
  useEffect(() => { void check(); }, [check]);
  if (status === 'checking') return <main className="onb-main" style={{ margin: '0 auto', minHeight: '100vh', justifyContent: 'center' }}><p className="mute" role="status">Loading The Forever Project…</p></main>;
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

/** A page, once what it shows has arrived (#56). */
const page = (el: ReactElement, ...slices: Slice[]) => <Needs page slices={slices}>{el}</Needs>;

function SignedIn() {
  // Onboarding (#37, #39): whoever /me says is due it goes there first, whatever they opened.
  const onboardingDue = useSession(s => !!s.me?.onboarding);
  const { pathname } = useLocation();
  if (usesApi && onboardingDue && pathname !== '/onboarding') return <Navigate to="/onboarding" replace />;
  return (
    <Routes>
      <Route path="/onboarding" element={<Onboarding />} />
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="events" element={page(<EventsPage />, 'functions', 'events')} />
        <Route path="events/:id" element={page(<EventDetail />, 'functions')} />
        <Route path="events/:id/programme" element={page(<Programme />, 'functions')} />
        <Route path="tasks" element={page(<TasksPage />, 'tasks', 'functions')} />
        <Route path="budget" element={!mayRead('budget') && mayManageSources() ? page(<ContributionsPage />, 'sources') : page(<BudgetPage />, 'budget', 'vendors', 'members')} />
        <Route path="guests" element={page(<GuestsPage />, 'guests', 'guestSummary', 'functions', 'hotels')} />
        <Route path="logistics" element={page(<LogisticsPage />, 'guests', 'hotels', 'pickups')} />
        <Route path="checkin" element={page(<CheckIn />, 'functions')} />
        <Route path="vendors" element={page(<VendorsPage />, 'vendors', 'vendorSummary', 'functions')} />
        <Route path="vendors/:id" element={page(<VendorDetail />, 'vendors', 'functions')} />
        <Route path="documents" element={page(<DocumentsPage />, 'documents')} />
        <Route path="vault" element={page(<DocumentsPage vault />, 'documents')} />
        <Route path="challenge" element={page(<ChallengePage />, 'challenge', 'partnerStatus')} />
        <Route path="challenge/setup" element={page(<ChallengeSetup />, 'challenge')} />
        <Route path="grooming" element={page(<Grooming />, 'grooming', 'partnerStatus', 'partnerGrooming')} />
        <Route path="goals" element={page(<Goals />, 'goals', 'habits', 'partnerStatus', 'partnerGoals')} />
        <Route path="journal" element={page(<Journal />, 'journal')} />
        <Route path="shopping" element={page(<Shopping />, 'shopping', 'functions')} />
        <Route path="inspiration" element={usesApi ? <ComingSoon /> : <Inspiration />} />
        <Route path="journey" element={page(<Journey />, 'memories', 'functions')} />
        <Route path="honeymoon" element={page(<Honeymoon />, 'trip')} />
        <Route path="decisions" element={page(<Decisions />, 'decisions', 'members')} />
        <Route path="assistant" element={usesApi ? <Navigate to="/" replace /> : <Assistant />} />
        <Route path="members" element={page(<MembersPage />, 'members', 'functions', 'connections', 'activity')} />
        <Route path="settings" element={page(<MembersPage />, 'members', 'functions', 'connections', 'activity')} />
        <Route path="after" element={usesApi ? <ComingSoon /> : <LifeAfter />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
