import { Home, CalendarDays, ListChecks, Wallet, Users, Bus, Store, FolderOpen, ShoppingBag, Scale, Sparkles, Heart, Plane, Flame, Scissors, Target, BookOpen, Vault, Settings, Sunrise, Wand2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { usesApi } from '../data/source';
import { mayRead, mayManageSources } from '../store';

export interface NavItem { to: string; label: string; icon: LucideIcon; end?: boolean; soon?: boolean;
  /** The access area (Me.can) a member needs for it to be offered. */
  area: string }

/** The entries the viewer's role may open. */
export const offered = (items: NavItem[]) => items.map(asSeen).filter(n => mayRead(n.area));
/** A Coordinator's /budget is only what their side contributes, never the budget (docs/access.md), so it is named for that. */
const asSeen = (n: NavItem): NavItem => n.to === '/budget' && !mayRead('budget') && mayManageSources() ? { ...n, area: 'contributions', label: 'Contributions' } : n;

/**
 * Coming-soon modules: in API mode these modules have no API behind them yet, so they show a "Soon" tag and a
 * placeholder page (ComingSoon) instead of the mock couple's data. Mock mode keeps their full designs.
 */
export const comingSoon: Record<string, string> = {
  '/inspiration': 'Mood boards for each function: save images, caption them and react to each other\'s picks, so you can agree on a look.',
  '/decisions': 'A record of the big choices you make together: the options, what you chose, who decided and why.',
  '/after': 'A home space for after the wedding: household bills, savings goals, dates to remember and setting up your home.',
};
const soon = (n: NavItem): NavItem => (usesApi && n.to in comingSoon ? { ...n, soon: true } : n);
/** The AI assistant, notifications and search have no API yet: in API mode they aren't offered at all. */
export const showMockOnlyTools = !usesApi;
export const ourNav: NavItem[] = ([
  { to: '/', area: 'workspace', label: 'Home', icon: Home, end: true },
  { to: '/events', area: 'functions', label: 'Events', icon: CalendarDays },
  { to: '/tasks', area: 'tasks', label: 'Tasks', icon: ListChecks },
  { to: '/budget', area: 'budget', label: 'Budget', icon: Wallet },
  { to: '/guests', area: 'guests', label: 'Guests', icon: Users },
  { to: '/logistics', area: 'logistics', label: 'Guest logistics', icon: Bus },
  { to: '/vendors', area: 'vendors', label: 'Vendors', icon: Store },
  { to: '/documents', area: 'documents', label: 'Documents', icon: FolderOpen },
  { to: '/shopping', area: 'shopping', label: 'Shopping', icon: ShoppingBag },
  { to: '/inspiration', area: 'journey', label: 'Inspiration', icon: Sparkles },
  { to: '/decisions', area: 'journey', label: 'Decisions', icon: Scale },
  { to: '/journey', area: 'journey', label: 'Our Journey', icon: Heart },
  { to: '/honeymoon', area: 'honeymoon', label: 'Honeymoon', icon: Plane },
] as NavItem[]).map(soon);
export const myNav: NavItem[] = [
  { to: '/challenge', area: 'mySpace', label: 'Forever Challenge', icon: Flame },
  { to: '/grooming', area: 'mySpace', label: 'Grooming', icon: Scissors },
  { to: '/goals', area: 'mySpace', label: 'Goals & habits', icon: Target, end: true },
  { to: '/journal', area: 'mySpace', label: 'Private journal', icon: BookOpen },
  { to: '/vault', area: 'mySpace', label: 'Private vault', icon: Vault },
];
export const footNav: NavItem[] = ([
  { to: '/members', area: 'members', label: 'Members & settings', icon: Settings },
  { to: '/after', area: 'journey', label: 'Life after the wedding', icon: Sunrise },
  { to: '/assistant', area: 'workspace', label: 'AI assistant', icon: Wand2 },
] as NavItem[]).filter(n => showMockOnlyTools || n.to !== '/assistant').map(soon);
export const mySpacePrefixes = ['/challenge', '/grooming', '/goals', '/journal', '/vault'];
export const isMySpace = (path: string) => mySpacePrefixes.some(p => path.startsWith(p));
export const titleFor = (path: string) => {
  const all = [...ourNav, ...myNav, ...footNav].map(asSeen);
  const hit = all.filter(n => n.to !== '/' && path.startsWith(n.to)).sort((a, b) => b.to.length - a.to.length)[0];
  return path === '/' ? 'Home' : hit?.label ?? (path.startsWith('/checkin') ? 'Check-in' : 'The Forever Project');
};
