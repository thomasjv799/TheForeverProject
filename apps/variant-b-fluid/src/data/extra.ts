// Extra mock data for Variant B (never edit shared/).
import type { RunSheetItem, MemberId } from '@mock';

export const FUNCTION_ICON_COLORS = { fitness: '#B5584A', outdoor: '#C9A15B', diet: '#7A8B6F', alcohol: '#7B4B7A', read: '#2F6F73', photo: '#8A6A2E', water: '#3D8FD1' } as const;

export const extraRunSheets: Record<string, RunSheetItem[]> = {
  haldi: [
    { time: '10:00 AM', segment: 'Family arrives, tilak', note: 'Courtyard seating for 60', owner: 'kabir', status: 'confirmed' },
    { time: '10:30 AM', segment: 'Haldi ceremony: bride', note: 'Marigold petals, brass thaals', owner: 'meera', status: 'confirmed' },
    { time: '11:30 AM', segment: 'Haldi ceremony: groom', note: 'Same courtyard, separate round', owner: 'aarav', status: 'draft' },
    { time: '1:00 PM', segment: 'Lunch', note: 'Light Rajasthani thali', owner: 'Shahi Rasoi', status: 'pending' },
  ],
  mehendi: [
    { time: '4:00 PM', segment: 'Artists set up', note: '6 artists, 60 hands', owner: 'meera', status: 'confirmed' },
    { time: '5:00 PM', segment: 'Bride mehendi', note: 'Swing and floor cushions', owner: 'meera', status: 'draft' },
    { time: '7:30 PM', segment: 'Music and snacks', note: 'Folk trio', owner: 'kabir', status: 'pending' },
  ],
  wedding: [
    { time: '5:30 PM', segment: 'Baraat assembles', note: 'Dhol players on lawn', owner: 'kabir', status: 'pending' },
    { time: '7:00 PM', segment: 'Varmala', note: 'Stage with rose arch', owner: 'aarav', status: 'confirmed' },
    { time: '8:30 PM', segment: 'Pheras', note: 'Pandit timings to confirm', owner: 'aarav', status: 'draft' },
    { time: '10:30 PM', segment: 'Dinner', note: 'Counters open at 9', owner: 'Shahi Rasoi', status: 'confirmed' },
  ],
  reception: [
    { time: '8:00 PM', segment: 'Couple entry', note: 'Walk-in track', owner: 'aarav', status: 'draft' },
    { time: '8:30 PM', segment: 'Speeches', note: 'Four speakers, 3 min each', owner: 'meera', status: 'pending' },
    { time: '9:30 PM', segment: 'Dinner and DJ', note: '', owner: 'DJ Nikhil', status: 'pending' },
  ],
};

export const onboardingFunctions = ['Roka', 'Engagement', 'Haldi', 'Mehendi', 'Sangeet', 'Cocktail', 'Wedding', 'Reception'];
export const budgetRanges = ['₹10 to 25L', '₹25 to 50L', '₹50L to 1Cr', '₹1Cr+'];
export const regRoutes = [
  { id: 'hma', name: 'Hindu Marriage Act', line: 'For two Hindus; registered after the ceremony.' },
  { id: 'sma', name: 'Special Marriage Act', line: 'Any faiths; 30-day public notice before registration.' },
  { id: 'other', name: 'Other', line: 'Personal law, civil union abroad, or something else.' },
  { id: 'unsure', name: 'Not sure yet', line: 'We will flag this as a decision for you.' },
];
export const prepAreas = ['Fitness', 'Skin', 'Hair', 'Mindfulness', 'Other'];

export const aiChips = ["What's left before the Sangeet?", "Who hasn't RSVP'd for the Reception?", 'Split remaining tasks fairly'];

export const permissionModules = ['Events', 'Tasks', 'Budget', 'Guests', 'Vendors', 'Documents', 'Shopping', 'Inspiration'];
export const defaultPermissions: Record<MemberId, Record<string, boolean>> = {
  aarav: Object.fromEntries(permissionModules.map(m => [m, true])),
  meera: Object.fromEntries(permissionModules.map(m => [m, true])),
  sushma: { Events: true, Tasks: false, Budget: false, Guests: true, Vendors: false, Documents: false, Shopping: false, Inspiration: false },
  kabir: { Events: true, Tasks: true, Budget: false, Guests: false, Vendors: false, Documents: false, Shopping: false, Inspiration: false },
};
export const activityLog = [
  'Sushma confirmed 12 guests on the bride\'s side',
  'Meera added a quote from Studio Lumière',
  'Kabir completed "Book dhol players"',
  'Aarav changed Kabir\'s role to Helper (Sangeet)',
  'Meera shared the Mehendi decor board',
  'Aarav logged ₹10,200 for November PT',
];

export const csvSample = `Name,Household,Headcount,Side,City
Rohan Mehta,Mehta,4,bride,Mumbai
Sunita Verma,Verma,2,groom,Lucknow
Ananya Rao,Rao,1,friends,Bengaluru
Dev Khanna,Khanna,3,groom,Chandigarh
Priya Nair,Nair,1,friends,Bengaluru`;

export const challengePresets = [
  { id: 'std', label: 'Forever standard', rules: ['Workout', 'Outdoor workout', 'Diet plan followed', 'No alcohol', 'Read 10 pages', 'Progress photo', 'Water 3.5 L'] },
  { id: 'gentle', label: 'Gentle', rules: ['Walk 30 min', 'Stretch 10 min', 'Water 2.5 L', 'Sleep by 11 PM'] },
  { id: 'custom', label: 'Custom', rules: [] },
];
export const stays = [
  { place: 'Ubud', name: 'Hanging Gardens', nights: 3 },
  { place: 'Nusa Penida', name: 'Day trip', nights: 0 },
  { place: 'Uluwatu', name: 'Alila Uluwatu', nights: 4 },
];
export const challengeTips = ['Water first, coffee second.', 'Photo in the same light every day.', 'Rest days still count: walk.'];
export const moreItems = {
  our: ['Events', 'Tasks', 'Budget', 'Guests', 'Guest logistics', 'Vendors', 'Documents', 'Shopping', 'Decisions', 'Inspiration', 'Our Journey', 'Honeymoon'],
  my: ['Forever Challenge', 'Grooming', 'Goals & habits', 'Journal'],
};
