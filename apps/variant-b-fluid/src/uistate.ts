import { create } from 'zustand';
export const useUI = create<{ aiOpen: boolean; moreOpen: boolean; goOpen: boolean; taskSheet: boolean; eventSheet: string | null; set: (p: Partial<{ aiOpen: boolean; moreOpen: boolean; goOpen: boolean; taskSheet: boolean; eventSheet: string | null }>) => void }>(set => ({
  aiOpen: false, moreOpen: false, goOpen: false, taskSheet: false, eventSheet: null, set: p => set(p),
}));
export const NAV = {
  our: [
    { label: 'Home', to: '/', icon: 'home' }, { label: 'Events', to: '/events', icon: 'cal' }, { label: 'Tasks', to: '/tasks', icon: 'check' }, { label: 'Budget', to: '/budget', icon: 'wallet' },
    { label: 'Guests', to: '/guests', icon: 'users' }, { label: 'Guest logistics', to: '/logistics', icon: 'bed' }, { label: 'Vendors', to: '/vendors', icon: 'store' }, { label: 'Documents', to: '/documents', icon: 'file' },
    { label: 'Shopping', to: '/shopping', icon: 'bag' }, { label: 'Decisions', to: '/decisions', icon: 'scale' }, { label: 'Inspiration', to: '/inspiration', icon: 'image' }, { label: 'Our Journey', to: '/journey', icon: 'heart' },
    { label: 'Honeymoon', to: '/honeymoon', icon: 'plane' }, { label: 'Life after the wedding', to: '/life', icon: 'sprout' },
  ],
  my: [
    { label: 'Forever Challenge', to: '/challenge', icon: 'flame' }, { label: 'Grooming', to: '/grooming', icon: 'sparkles' }, { label: 'Goals & habits', to: '/goals', icon: 'target' }, { label: 'Journal', to: '/journal', icon: 'book' },
  ],
};
export const isMyRoute = (p: string) => ['/challenge', '/grooming', '/goals', '/journal'].some(r => p.startsWith(r));
