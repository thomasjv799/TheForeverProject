// Extra mock data for Variant A only (never edit shared/).
import { budgetCategories, partner, type MemberId } from '@mock';

export const starterChecklist: { bucket: string; items: string[] }[] = [
  { bucket: '6+ months', items: ['Fix the date with both parishes', 'Book the church and the auditorium', 'Set the overall budget', 'Draft the first guest list'] },
  { bucket: '3-6 months', items: ['Book photographer and caterer', 'Book the pre-marriage course', 'Start outfit shopping', 'Shortlist honeymoon destinations'] },
  { bucket: '1-3 months', items: ['Get baptism certificates', 'Block hotel rooms for out-of-town guests', 'Finalise the menu after tastings', 'Choose hymns and readings'] },
  { bucket: 'Final month', items: ['Banns on three Sundays', 'Confirm all vendor timings', 'Brief ushers and check-in volunteers', 'Collect RSVPs'] },
  { bucket: 'Wedding week', items: ['Hand over envelopes for choir and altar servers', 'Rehearse the run-sheet', 'Rest: sleep, water, a quiet evening'] },
];

/** Onboarding step 1 (#37): the Functions offered as presets. The API stores only names, so this list lives in the UI. */
export const functionPresets = ['Church wedding', 'Hindu wedding', 'Nikah', 'Registered marriage', 'Reception', 'Party', 'Engagement', 'Sangeet', 'Mehendi', 'Haldi'];
/** Onboarding's personal prep (#39): the picks offered; each becomes a Visible goal in My space. */
export const prepPresets = ['Fitness', 'Skin', 'Hair', 'Mindfulness'];
/** Onboarding step 3 (#38): the Sheets template's budget lines (docs/PLAN.md), the same list that seeds the sample
 * sheet, with its planned amounts as suggestions. The template has one personal line, offered as the viewer's own whichever
 * Partner they are, so the sample's line for the other Partner is left out. */
export const templateCategories = budgetCategories.filter(c => c.ownerId !== partner).map(c => ({ name: c.name, budget: c.budget, personal: !!c.ownerId }));

export const csvImport = {
  fileName: 'cousins-and-friends.csv',
  incoming: [
    { name: 'Vivek Manoor', phone: '+971 50 12xxx', city: 'Dubai', match: 'g2' },
    { name: 'Meghna Shetty', phone: '+91 90000 14xxx', city: 'Bengaluru', match: 'g4' },
    { name: 'Tessa Kuriakose', phone: '+91 90000 25xxx', city: 'Palakkad', match: null },
    { name: 'Binu Vadakkan', phone: '', city: 'Thrissur', match: null },
    { name: 'Sr. Mary Jose', phone: '+91 90000 26xxx', city: 'Mayilkara', match: null },
  ],
};

export const challengePresets = [
  { id: 'gentle', name: 'Gentle', mode: 'Flexible', rules: ['Workout 3x a week', 'Read 10 pages'] },
  { id: 'steady', name: 'Steady', mode: 'Steady', rules: ['Workout 45 min', 'Diet plan', 'Read 10 pages'] },
  { id: 'hard', name: 'Hard', mode: 'Hard', rules: ['Two workouts', 'Diet plan', 'No alcohol', 'Read 10 pages'] },
];

export const permissionModules = ['Events', 'Tasks', 'Budget', 'Guests', 'Vendors', 'Documents', 'Shopping', 'Inspiration'];
export const defaultPermissions: Record<MemberId, Record<string, boolean>> = {
  joel: Object.fromEntries(permissionModules.map(m => [m, true])),
  tara: Object.fromEntries(permissionModules.map(m => [m, true])),
  susan: { Events: true, Tasks: false, Budget: false, Guests: true, Vendors: false, Documents: false, Shopping: false, Inspiration: false },
  nevin: { Events: true, Tasks: true, Budget: false, Guests: false, Vendors: false, Documents: false, Shopping: false, Inspiration: false },
};
export const activityLog = [
  { by: 'susan' as MemberId, text: "confirmed 12 guests on the bride's side", ago: '2 h ago' },
  { by: 'tara' as MemberId, text: 'added a quote from Manjadi Studio (₹92,000)', ago: '5 h ago' },
  { by: 'nevin' as MemberId, text: "completed 'Shortlist the brass band'", ago: 'Yesterday' },
  { by: 'joel' as MemberId, text: "added 'Confirm the choir for the Nuptial Mass'", ago: 'Yesterday', via: 'Claude Desktop' },
  { by: 'joel' as MemberId, text: 'logged ₹8,000 for the suit fitting', ago: 'Yesterday' },
  { by: 'tara' as MemberId, text: 'changed the Holy Matrimony readiness to 52%', ago: '2 days ago' },
  { by: 'joel' as MemberId, text: 'invited Nevin as Helper (reception tasks)', ago: '4 days ago' },
];

export const vendorSchedule = (quote: number, paid: number) => {
  const third = Math.round(quote / 3);
  return [
    { label: 'Booking advance', amount: third, done: paid >= third },
    { label: 'Second instalment', amount: third, done: paid >= 2 * third },
    { label: 'Final settlement', amount: quote - 2 * third, done: paid >= quote },
  ];
};

export const afterAnniversaries = [{ title: 'First anniversary', date: '13 Feb 2028' }];
export const quickActions = ['Task', 'Expense', 'Guest', 'Note', 'Memory'];
export const journeyPhotoTints = ['#EFE4D8', '#E6EBE1', '#F3E7CC', '#EDE3EC', '#E1ECEB'];
