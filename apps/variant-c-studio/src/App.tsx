import { lazy } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/Layout';

const L = (f: () => Promise<Record<string, unknown>>, name: string) => lazy(async () => ({ default: (await f())[name] as React.ComponentType }));
const Dashboard = L(() => import('./screens/Dashboard'), 'Dashboard');
const Onboarding = L(() => import('./screens/Onboarding'), 'Onboarding');
const Events = L(() => import('./screens/Events'), 'Events');
const EventDetail = L(() => import('./screens/Events'), 'EventDetail');
const EventCalendar = L(() => import('./screens/Events'), 'EventCalendar');
const Tasks = L(() => import('./screens/Tasks'), 'Tasks');
const Budget = L(() => import('./screens/Budget'), 'Budget');
const Guests = L(() => import('./screens/Guests'), 'Guests');
const Logistics = L(() => import('./screens/Logistics'), 'Logistics');
const Vendors = L(() => import('./screens/Vendors'), 'Vendors');
const VendorDetail = L(() => import('./screens/Vendors'), 'VendorDetail');
const Documents = L(() => import('./screens/Documents'), 'Documents');
const Challenge = L(() => import('./screens/Challenge'), 'Challenge');
const Grooming = L(() => import('./screens/Personal'), 'Grooming');
const Goals = L(() => import('./screens/Personal'), 'Goals');
const Journal = L(() => import('./screens/Personal'), 'Journal');
const Shopping = L(() => import('./screens/Collections'), 'Shopping');
const Inspiration = L(() => import('./screens/Collections'), 'Inspiration');
const Decisions = L(() => import('./screens/Collections'), 'Decisions');
const Journey = L(() => import('./screens/Stories'), 'Journey');
const Honeymoon = L(() => import('./screens/Stories'), 'Honeymoon');
const AIPage = L(() => import('./screens/Misc'), 'AIPage');
const Settings = L(() => import('./screens/Misc'), 'Settings');
const HomeSpace = L(() => import('./screens/Misc'), 'HomeSpace');

export function App() {
  return (
    <Routes>
      <Route path="/onboarding" element={<Onboarding />} />
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="events" element={<Events />} />
        <Route path="events/calendar" element={<EventCalendar />} />
        <Route path="events/:id" element={<EventDetail />} />
        <Route path="tasks" element={<Tasks />} />
        <Route path="budget" element={<Budget />} />
        <Route path="guests" element={<Guests />} />
        <Route path="logistics" element={<Logistics />} />
        <Route path="vendors" element={<Vendors />} />
        <Route path="vendors/:id" element={<VendorDetail />} />
        <Route path="documents" element={<Documents />} />
        <Route path="shopping" element={<Shopping />} />
        <Route path="inspiration" element={<Inspiration />} />
        <Route path="decisions" element={<Decisions />} />
        <Route path="journey" element={<Journey />} />
        <Route path="honeymoon" element={<Honeymoon />} />
        <Route path="challenge" element={<Challenge />} />
        <Route path="grooming" element={<Grooming />} />
        <Route path="goals" element={<Goals />} />
        <Route path="journal" element={<Journal />} />
        <Route path="ai" element={<AIPage />} />
        <Route path="settings" element={<Settings />} />
        <Route path="home-space" element={<HomeSpace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
