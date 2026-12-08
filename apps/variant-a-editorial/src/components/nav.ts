import { Home, CalendarDays, ListChecks, Wallet, Users, Bus, Store, FolderOpen, ShoppingBag, Scale, Sparkles, Heart, Plane, Flame, Scissors, Target, BookOpen, Vault, Settings, Sunrise, Wand2 } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export interface NavItem { to: string; label: string; icon: LucideIcon; end?: boolean }
export const ourNav: NavItem[] = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/events', label: 'Events', icon: CalendarDays },
  { to: '/tasks', label: 'Tasks', icon: ListChecks },
  { to: '/budget', label: 'Budget', icon: Wallet },
  { to: '/guests', label: 'Guests', icon: Users },
  { to: '/logistics', label: 'Guest logistics', icon: Bus },
  { to: '/vendors', label: 'Vendors', icon: Store },
  { to: '/documents', label: 'Documents', icon: FolderOpen },
  { to: '/shopping', label: 'Shopping', icon: ShoppingBag },
  { to: '/inspiration', label: 'Inspiration', icon: Sparkles },
  { to: '/decisions', label: 'Decisions', icon: Scale },
  { to: '/journey', label: 'Our Journey', icon: Heart },
  { to: '/honeymoon', label: 'Honeymoon', icon: Plane },
];
export const myNav: NavItem[] = [
  { to: '/challenge', label: 'Forever Challenge', icon: Flame },
  { to: '/grooming', label: 'Grooming', icon: Scissors },
  { to: '/goals', label: 'Goals & habits', icon: Target, end: true },
  { to: '/journal', label: 'Private journal', icon: BookOpen },
  { to: '/vault', label: 'Private vault', icon: Vault },
];
export const footNav: NavItem[] = [
  { to: '/members', label: 'Members & settings', icon: Settings },
  { to: '/after', label: 'Life after the wedding', icon: Sunrise },
  { to: '/assistant', label: 'AI assistant', icon: Wand2 },
];
export const mySpacePrefixes = ['/challenge', '/grooming', '/goals', '/journal', '/vault'];
export const isMySpace = (path: string) => mySpacePrefixes.some(p => path.startsWith(p));
export const titleFor = (path: string) => {
  const all = [...ourNav, ...myNav, ...footNav];
  const hit = all.filter(n => n.to !== '/' && path.startsWith(n.to)).sort((a, b) => b.to.length - a.to.length)[0];
  return path === '/' ? 'Home' : hit?.label ?? (path.startsWith('/checkin') ? 'Check-in' : 'The Forever Project');
};
