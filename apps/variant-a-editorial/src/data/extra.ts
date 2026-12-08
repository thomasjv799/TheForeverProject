// Extra mock data for Variant A only (never edit shared/).
import type { MemberId, RunSheetItem } from '@mock';

export const runSheetsExtra: Record<string, RunSheetItem[]> = {
  haldi: [
    { time: '10:00 AM', segment: 'Arrival and tilak', note: 'Marigold garlands at the courtyard gate', owner: 'kabir', status: 'confirmed' },
    { time: '10:30 AM', segment: 'Haldi ceremony: groom', note: 'Family turns, 25 min', owner: 'aarav', status: 'confirmed' },
    { time: '11:15 AM', segment: 'Haldi ceremony: bride', note: 'Women of the family first', owner: 'meera', status: 'draft' },
    { time: '12:30 PM', segment: 'Brunch and music', note: 'Dholak trio, chaat counters', owner: 'Shahi Rasoi', status: 'pending' },
  ],
  mehendi: [
    { time: '4:00 PM', segment: 'Guest arrival, chai and chaat', note: 'Garden seating, floor cushions', owner: 'kabir', status: 'confirmed' },
    { time: '4:30 PM', segment: 'Mehendi artists begin', note: '60 hands, six artists', owner: 'meera', status: 'draft' },
    { time: '6:30 PM', segment: 'Folk music and puppets', note: 'Kathputli performance', owner: 'Event team', status: 'pending' },
    { time: '8:00 PM', segment: 'Dinner', note: 'Jain counter separate', owner: 'Shahi Rasoi', status: 'confirmed' },
  ],
  wedding: [
    { time: '5:30 PM', segment: 'Baraat assembles', note: 'Dhol players, horse, 40 min route', owner: 'kabir', status: 'draft' },
    { time: '7:00 PM', segment: 'Milni and jaimala', note: 'Both families, 20 min', owner: 'aarav', status: 'confirmed' },
    { time: '8:30 PM', segment: 'Dinner service', note: 'Six counters, Rajasthani thali', owner: 'Shahi Rasoi', status: 'confirmed' },
    { time: '10:30 PM', segment: 'Pheras', note: 'Pandit timings to be confirmed', owner: 'aarav', status: 'pending' },
    { time: '1:00 AM', segment: 'Vidaai', note: 'Rose-petal walkway', owner: 'Meera\'s cousins', status: 'pending' },
  ],
  reception: [
    { time: '8:00 PM', segment: 'Doors and cocktails', note: 'Pastels and black tie', owner: 'Event team', status: 'draft' },
    { time: '8:45 PM', segment: 'Couple entry', note: 'Spotlight, 3 min', owner: 'DJ Nikhil', status: 'draft' },
    { time: '9:30 PM', segment: 'Toasts', note: 'Four speakers, 3 min each', owner: 'aarav', status: 'pending' },
    { time: '10:00 PM', segment: 'Dinner and dance floor', note: 'Live counters', owner: 'Shahi Rasoi', status: 'pending' },
  ],
  roka: [{ time: '12:00 PM', segment: 'Roka ceremony', note: 'Done: both families, one long lunch', owner: 'aarav', status: 'confirmed' }],
};

export const starterChecklist: { bucket: string; items: string[] }[] = [
  { bucket: '6+ months', items: ['Fix the wedding date with both families', 'Shortlist and book venue', 'Set the overall budget', 'Draft the first guest list'] },
  { bucket: '3-6 months', items: ['Book photographer and caterer', 'Choose registration route', 'Start outfit shopping', 'Book honeymoon flights'] },
  { bucket: '1-3 months', items: ['Send invitations', 'Block hotel rooms for out-of-town guests', 'Finalise menus after tastings', 'Schedule fittings'] },
  { bucket: 'Final month', items: ['Confirm all vendor timings', 'Brief check-in volunteers', 'Collect RSVPs', 'Pack the emergency kit'] },
  { bucket: 'Wedding week', items: ['Hand over cash envelopes', 'Rehearse the run-sheet', 'Relax: facial, sleep, water'] },
];

export const onboardingFunctions = ['Roka', 'Engagement', 'Haldi', 'Mehendi', 'Sangeet', 'Cocktail', 'Wedding', 'Reception'];
export const budgetRanges = ['₹10–25L', '₹25–50L', '₹50L–1Cr', '₹1Cr+'];
export const regRoutes = [
  { id: 'hma', name: 'Hindu Marriage Act', line: 'For two Hindus; registered after the ceremony, quickest paperwork.' },
  { id: 'sma', name: 'Special Marriage Act', line: 'Any faith or inter-faith; a 30-day public notice period applies.' },
  { id: 'other', name: 'Other', line: 'Personal law or a community-specific route.' },
  { id: 'unsure', name: 'Not sure', line: 'We will mark it as a to-decide task in your plan.' },
];
export const focusAreas = ['Fitness', 'Skin', 'Hair', 'Mindfulness', 'Other'];

export const csvImport = {
  fileName: 'cousins-and-friends.csv',
  incoming: [
    { name: 'Rohan Mehta', phone: '+91 98201 33xxx', city: 'Mumbai', match: 'g2' },
    { name: 'Ananya Rao', phone: '+91 99000 12xxx', city: 'Bengaluru', match: 'g4' },
    { name: 'Tara Bhatia', phone: '+91 98765 11xxx', city: 'Jodhpur', match: null },
    { name: 'Dev Khanna', phone: '', city: 'Delhi', match: null },
    { name: 'Isha Jain', phone: '+91 94140 70xxx', city: 'Jaipur', match: null },
  ],
};

export const challengePresets = [
  { id: 'hard', name: '75 Hard style', mode: 'Hard', rules: ['Two 45-minute workouts', 'Diet plan', 'No alcohol', '3.5 L water', 'Read 10 pages', 'Progress photo'] },
  { id: 'steady', name: 'Steady', mode: 'Steady', rules: ['One workout', 'Diet plan', '3 L water', 'Read 10 pages'] },
  { id: 'gentle', name: 'Gentle', mode: 'Steady', rules: ['30-minute walk', '2.5 L water', 'Sleep by 11 PM'] },
];

export const permissionModules = ['Events', 'Tasks', 'Budget', 'Guests', 'Vendors', 'Documents', 'Shopping', 'Inspiration'];
export const defaultPermissions: Record<MemberId, Record<string, boolean>> = {
  aarav: Object.fromEntries(permissionModules.map(m => [m, true])),
  meera: Object.fromEntries(permissionModules.map(m => [m, true])),
  sushma: { Events: true, Tasks: false, Budget: false, Guests: true, Vendors: false, Documents: false, Shopping: false, Inspiration: false },
  kabir: { Events: true, Tasks: true, Budget: false, Guests: false, Vendors: false, Documents: false, Shopping: false, Inspiration: false },
};
export const activityLog = [
  { by: 'sushma' as MemberId, text: "confirmed 12 guests on the bride's side", ago: '2 h ago' },
  { by: 'meera' as MemberId, text: 'added a quote from Studio Lumière (₹4,80,000)', ago: '5 h ago' },
  { by: 'kabir' as MemberId, text: "completed 'Book dhol players shortlist'", ago: 'Yesterday' },
  { by: 'aarav' as MemberId, text: 'logged ₹10,200 for November PT', ago: 'Yesterday' },
  { by: 'meera' as MemberId, text: 'changed Sangeet readiness to 54%', ago: '2 days ago' },
  { by: 'aarav' as MemberId, text: 'invited Kabir as Helper (Sangeet tasks)', ago: '4 days ago' },
];

export const vendorSchedule = (quote: number, paid: number) => {
  const third = Math.round(quote / 3);
  return [
    { label: 'Booking advance', amount: third, done: paid >= third },
    { label: 'Second instalment', amount: third, done: paid >= 2 * third },
    { label: 'Final settlement', amount: quote - 2 * third, done: paid >= quote },
  ];
};

export const afterAnniversaries = [{ title: 'First anniversary', date: '14 Feb 2028' }];

export const quickActions = ['Task', 'Expense', 'Guest', 'Note', 'Memory'];

export const journeyPhotoTints = ['#EFE4D8', '#E6EBE1', '#F3E7CC', '#EDE3EC', '#E1ECEB'];
