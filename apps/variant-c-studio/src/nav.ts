import { House, CalendarHeart, ListChecks, Wallet, Users, BedDouble, Store, Folder, ShoppingBag, Image, Scale, BookHeart, Plane, Flame, Sparkles, Target, NotebookPen, Settings, Bot, Home as HomeIcon, type LucideIcon } from 'lucide-react';

export interface NavItem { to: string; label: string; icon: LucideIcon; ct?: string; g?: string }
export const OUR: NavItem[] = [
  { to: '/', label: 'Home', icon: House, g: 'h' }, { to: '/events', label: 'Events', icon: CalendarHeart, ct: '6', g: 'e' },
  { to: '/tasks', label: 'Tasks', icon: ListChecks, ct: '18', g: 't' }, { to: '/budget', label: 'Budget', icon: Wallet, g: 'b' },
  { to: '/guests', label: 'Guests', icon: Users, ct: '600', g: 'g' }, { to: '/logistics', label: 'Guest logistics', icon: BedDouble, g: 'l' },
  { to: '/vendors', label: 'Vendors', icon: Store, ct: '10', g: 'v' }, { to: '/documents', label: 'Documents', icon: Folder, g: 'd' },
  { to: '/shopping', label: 'Shopping', icon: ShoppingBag, g: 's' }, { to: '/inspiration', label: 'Inspiration', icon: Image, g: 'i' },
  { to: '/decisions', label: 'Decisions', icon: Scale, g: 'n' }, { to: '/journey', label: 'Our Journey', icon: BookHeart, g: 'j' },
  { to: '/honeymoon', label: 'Honeymoon', icon: Plane, g: 'o' },
];
export const MY: NavItem[] = [
  { to: '/challenge', label: 'Forever Challenge', icon: Flame, ct: '18/60', g: 'c' }, { to: '/grooming', label: 'Grooming & prep', icon: Sparkles, g: 'r' },
  { to: '/goals', label: 'Goals & habits', icon: Target, g: 'p' }, { to: '/journal', label: 'Journal', icon: NotebookPen, g: 'y' },
];
export const EXTRA: NavItem[] = [
  { to: '/ai', label: 'Ask Forever', icon: Bot, g: 'a' }, { to: '/settings', label: 'Members & settings', icon: Settings, g: 'm' }, { to: '/home-space', label: 'Life after the wedding', icon: HomeIcon, g: 'f' },
];
export const MY_PATHS = new Set(MY.map(m => m.to));
export const ALL = [...OUR, ...MY, ...EXTRA];
export const titleFor = (path: string) => ALL.find(n => n.to === path)?.label ?? (path.startsWith('/events') ? 'Events' : path.startsWith('/vendors') ? 'Vendors' : 'The Forever Project');
