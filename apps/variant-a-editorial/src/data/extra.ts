// Extra mock data for Variant A only (never edit shared/).
import type { MemberId } from '@mock';

export const starterChecklist: { bucket: string; items: string[] }[] = [
  { bucket: '6+ months', items: ['Fix the date with both parishes', 'Book the church and the auditorium', 'Set the overall budget', 'Draft the first guest list'] },
  { bucket: '3-6 months', items: ['Book photographer and caterer', 'Book the pre-marriage course', 'Start outfit shopping', 'Shortlist honeymoon destinations'] },
  { bucket: '1-3 months', items: ['Get baptism certificates', 'Block hotel rooms for out-of-town guests', 'Finalise the menu after tastings', 'Choose hymns and readings'] },
  { bucket: 'Final month', items: ['Banns on three Sundays', 'Confirm all vendor timings', 'Brief ushers and check-in volunteers', 'Collect RSVPs'] },
  { bucket: 'Wedding week', items: ['Hand over envelopes for choir and altar servers', 'Rehearse the run-sheet', 'Rest: sleep, water, a quiet evening'] },
];

export const onboardingFunctions = ['Engagement (Manasammatham)', 'Pre-marriage course', 'Marriage banns', 'Madhuram Vaikkal', 'Holy Matrimony (Wedding Mass)', 'Reception'];
export const budgetRanges = ['Under ₹5L', '₹5–10L', '₹10–20L', '₹20L+'];
export const regRoutes = [
  { id: 'church-local', name: 'Church register, then the local body', line: 'Sign the parish marriage register on the day, then register with the municipality or panchayat.' },
  { id: 'sma', name: 'Special Marriage Act', line: 'Any faith or inter-faith; a 30-day public notice period applies.' },
  { id: 'other', name: 'Other', line: 'Another denomination or a community-specific route.' },
  { id: 'unsure', name: 'Not sure', line: 'We will mark it as a to-decide task in your plan.' },
];
export const focusAreas = ['Fitness', 'Skin', 'Hair', 'Mindfulness', 'Other'];

export const csvImport = {
  fileName: 'cousins-and-friends.csv',
  incoming: [
    { name: 'Rohan George', phone: '+971 50 33xxx', city: 'Dubai', match: 'g2' },
    { name: 'Ananya Rao', phone: '+91 99000 12xxx', city: 'Bengaluru', match: 'g4' },
    { name: 'Tessa Kuriakose', phone: '+91 94470 55xxx', city: 'Kottayam', match: null },
    { name: 'Binu Thomas', phone: '', city: 'Thrissur', match: null },
    { name: 'Sr. Mary Jose', phone: '+91 94960 70xxx', city: 'Alappuzha', match: null },
  ],
};

export const challengePresets = [
  { id: 'gentle', name: 'Gentle', mode: 'Flexible', rules: ['Workout 3x a week', 'Read 10 pages'] },
  { id: 'steady', name: 'Steady', mode: 'Steady', rules: ['Workout 45 min', 'Diet plan', 'Read 10 pages'] },
  { id: 'hard', name: 'Hard', mode: 'Hard', rules: ['Two workouts', 'Diet plan', 'No alcohol', 'Read 10 pages'] },
];

export const permissionModules = ['Events', 'Tasks', 'Budget', 'Guests', 'Vendors', 'Documents', 'Shopping', 'Inspiration'];
export const defaultPermissions: Record<MemberId, Record<string, boolean>> = {
  thomas: Object.fromEntries(permissionModules.map(m => [m, true])),
  helena: Object.fromEntries(permissionModules.map(m => [m, true])),
  amma: { Events: true, Tasks: false, Budget: false, Guests: true, Vendors: false, Documents: false, Shopping: false, Inspiration: false },
  jerin: { Events: true, Tasks: true, Budget: false, Guests: false, Vendors: false, Documents: false, Shopping: false, Inspiration: false },
};
export const activityLog = [
  { by: 'amma' as MemberId, text: "confirmed 12 guests on the bride's side", ago: '2 h ago' },
  { by: 'helena' as MemberId, text: 'added a quote from Lumière Studio (₹70,000)', ago: '5 h ago' },
  { by: 'jerin' as MemberId, text: "completed 'Shortlist the brass band'", ago: 'Yesterday' },
  { by: 'thomas' as MemberId, text: "added 'Confirm the choir for the Nuptial Mass'", ago: 'Yesterday', via: 'Claude Desktop' },
  { by: 'thomas' as MemberId, text: 'logged ₹10,200 for November PT', ago: 'Yesterday' },
  { by: 'helena' as MemberId, text: 'changed the Holy Matrimony readiness to 52%', ago: '2 days ago' },
  { by: 'thomas' as MemberId, text: 'invited Jerin as Helper (reception tasks)', ago: '4 days ago' },
];

export const vendorSchedule = (quote: number, paid: number) => {
  const third = Math.round(quote / 3);
  return [
    { label: 'Booking advance', amount: third, done: paid >= third },
    { label: 'Second instalment', amount: third, done: paid >= 2 * third },
    { label: 'Final settlement', amount: quote - 2 * third, done: paid >= quote },
  ];
};

export const afterAnniversaries = [{ title: 'First anniversary', date: '30 Jan 2028' }];
export const quickActions = ['Task', 'Expense', 'Guest', 'Note', 'Memory'];
export const journeyPhotoTints = ['#EFE4D8', '#E6EBE1', '#F3E7CC', '#EDE3EC', '#E1ECEB'];
