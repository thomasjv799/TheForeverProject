// Extra mock data for Variant C (never edit shared/). Everything here is invented sample data.
import type { Guest, RSVP, RunSheetItem, MemberId } from '@mock';

const R = (h: RSVP, m: RSVP, s: RSVP, w: RSVP, r: RSVP) => ({ haldi: h, mehendi: m, sangeet: s, wedding: w, reception: r });

/** Extra guests so the table feels dense. Appended to the shared 12. */
export const extraGuests: Guest[] = [
  { id: 'x1', name: 'Pooja Bhatia', household: 'Bhatia', headcount: 3, side: 'bride', relation: 'Mausi', city: 'Chandigarh', tags: ['Elder'], diet: 'Veg', outOfTown: true, phone: '+91 98760 11xxx', rsvp: R('yes', 'yes', 'yes', 'yes', 'maybe') },
  { id: 'x2', name: 'Sanjay Khanna', household: 'Khanna', headcount: 2, side: 'groom', relation: 'Family friend', city: 'Jaipur', tags: [], diet: 'Non-veg', outOfTown: false, phone: '+91 94140 71xxx', rsvp: R('pending', 'yes', 'yes', 'yes', 'yes') },
  { id: 'x3', name: 'Ishita Menon', household: 'Menon', headcount: 1, side: 'friends', relation: 'College friend', city: 'Kochi', tags: [], diet: 'Non-veg', outOfTown: true, phone: '+91 98470 22xxx', rsvp: R('no', 'yes', 'yes', 'yes', 'no') },
  { id: 'x4', name: 'Gopal Sharma', household: 'Sharma (Kota)', headcount: 5, side: 'bride', relation: 'Tau', city: 'Kota', tags: ['Elder', 'Kids'], diet: 'Veg', outOfTown: true, phone: '+91 94140 33xxx', rsvp: R('yes', 'yes', 'yes', 'yes', 'yes') },
  { id: 'x5', name: 'Farhan Ali', household: 'Ali', headcount: 2, side: 'friends', relation: 'Office friend', city: 'Mumbai', tags: [], diet: 'Non-veg', outOfTown: true, phone: '+91 98200 55xxx', rsvp: R('pending', 'maybe', 'yes', 'yes', 'pending') },
  { id: 'x6', name: 'Rekha Joshi', household: 'Joshi', headcount: 2, side: 'groom', relation: 'Bua', city: 'Udaipur', tags: ['Elder'], diet: 'Jain', outOfTown: true, phone: '+91 94140 65xxx', rsvp: R('yes', 'yes', 'yes', 'yes', 'yes') },
  { id: 'x7', name: 'Devika Rao', household: 'Rao (Pune)', headcount: 3, side: 'bride', relation: 'Cousin', city: 'Pune', tags: ['Kids'], diet: 'Veg', outOfTown: true, phone: '+91 98220 41xxx', rsvp: R('maybe', 'yes', 'yes', 'yes', 'pending') },
  { id: 'x8', name: 'Arjun Chopra', household: 'Chopra', headcount: 2, side: 'groom', relation: 'Colleague', city: 'Gurugram', tags: [], diet: 'Non-veg', outOfTown: true, phone: '+91 98110 90xxx', rsvp: R('no', 'pending', 'yes', 'yes', 'yes') },
  { id: 'x9', name: 'Savita Mathur', household: 'Mathur', headcount: 2, side: 'bride', relation: 'Neighbour', city: 'Jaipur', tags: [], diet: 'Veg', outOfTown: false, phone: '+91 94140 12xxx', rsvp: R('yes', 'yes', 'maybe', 'yes', 'yes') },
  { id: 'x10', name: 'Tarun Gill', household: 'Gill', headcount: 1, side: 'friends', relation: 'Roommate', city: 'Bengaluru', tags: [], diet: 'Non-veg', outOfTown: true, phone: '+91 99000 77xxx', rsvp: R('pending', 'yes', 'yes', 'yes', 'pending') },
  { id: 'x11', name: 'Manju Saxena', household: 'Saxena', headcount: 3, side: 'bride', relation: 'Mami', city: 'Lucknow', tags: ['Elder'], diet: 'Veg', outOfTown: true, phone: '+91 94150 33xxx', rsvp: R('yes', 'yes', 'yes', 'yes', 'maybe') },
  { id: 'x12', name: 'Dev Malhotra', household: 'Malhotra (Delhi)', headcount: 4, side: 'groom', relation: 'Chacha', city: 'Delhi', tags: ['Kids'], diet: 'Non-veg', outOfTown: true, phone: '+91 98110 11xxx', rsvp: R('yes', 'yes', 'yes', 'yes', 'yes') },
];

export const dupSummary = { fresh: 58, dupes: 4, missingPhone: 2 };
export const csvDupes = [
  { incoming: 'Rohan Mehta', existing: 'Rohan Mehta · Mehta · Mumbai', why: 'Same name and phone' },
  { incoming: 'Neha Iyer', existing: 'Neha Iyer · Iyer · Pune', why: 'Same name, different phone' },
  { incoming: 'Kapoor Rohit', existing: 'Rohit & Tanvi Kapoor · Delhi', why: 'Likely the same household' },
  { incoming: 'Dr A. Kapoor', existing: 'Dr. Ashok Kapoor · Jaipur', why: 'Similar name' },
];
export const csvMissingPhone = ['Anita Deshmukh', 'Balwant Rathore'];

const FIRST = ['Aditi', 'Rahul', 'Kavya', 'Nikhil', 'Sunita', 'Vivek', 'Ritu', 'Manish', 'Shreya', 'Alok', 'Namrata', 'Pankaj', 'Swati', 'Yash', 'Anjali', 'Kunal', 'Meghna', 'Ravi', 'Seema', 'Dhruv'];
const LAST = ['Verma', 'Gupta', 'Jain', 'Bansal', 'Tiwari', 'Pandey', 'Shekhawat', 'Chauhan', 'Goyal', 'Kulkarni', 'Pillai', 'Dutta'];
export function generateImported(n: number, startId: number): Guest[] {
  return Array.from({ length: n }, (_, i) => {
    const f = FIRST[i % FIRST.length], l = LAST[(i * 7 + 3) % LAST.length];
    return { id: 'imp' + (startId + i), name: `${f} ${l}`, household: l, headcount: 1 + (i % 3), side: (['bride', 'groom', 'friends'] as const)[i % 3], relation: 'Imported', city: ['Jaipur', 'Delhi', 'Mumbai', 'Bengaluru'][i % 4], tags: [], diet: 'Veg', outOfTown: i % 2 === 0, phone: `+91 9${(700000000 + i * 137).toString().slice(0, 4)} xxxxx`, rsvp: R('pending', 'pending', 'pending', 'pending', 'pending') } as Guest;
  });
}

/** Sangeet seating: households (a household sits together). */
export interface Household { id: string; name: string; heads: number; side: 'bride' | 'groom' | 'friends'; vip?: boolean }
export const households: Household[] = [
  { id: 'h-g1', name: 'Sharma (Nani)', heads: 3, side: 'bride', vip: true }, { id: 'h-g2', name: 'Mehta', heads: 4, side: 'bride' },
  { id: 'h-g3', name: 'Singh', heads: 2, side: 'groom' }, { id: 'h-g4', name: 'Rao', heads: 1, side: 'friends' },
  { id: 'h-g5', name: 'Agarwal', heads: 2, side: 'bride' }, { id: 'h-g6', name: 'Malhotra', heads: 1, side: 'groom' },
  { id: 'h-g7', name: 'Kapoor', heads: 2, side: 'bride', vip: true }, { id: 'h-g8', name: 'Iyer', heads: 2, side: 'friends' },
  { id: 'h-g9', name: 'Kapoor (Delhi)', heads: 2, side: 'groom' }, { id: 'h-g10', name: 'Bose', heads: 3, side: 'groom' },
  { id: 'h-g11', name: 'Nair', heads: 1, side: 'friends' }, { id: 'h-g12', name: 'Mehta (Jaipur)', heads: 4, side: 'groom' },
  { id: 'h-x1', name: 'Bhatia', heads: 3, side: 'bride' }, { id: 'h-x2', name: 'Khanna', heads: 2, side: 'groom' },
  { id: 'h-x4', name: 'Sharma (Kota)', heads: 5, side: 'bride' }, { id: 'h-x5', name: 'Ali', heads: 2, side: 'friends' },
  { id: 'h-x6', name: 'Joshi', heads: 2, side: 'groom' }, { id: 'h-x7', name: 'Rao (Pune)', heads: 3, side: 'bride' },
  { id: 'h-x8', name: 'Chopra', heads: 2, side: 'groom' }, { id: 'h-x9', name: 'Mathur', heads: 2, side: 'bride' },
  { id: 'h-x11', name: 'Saxena', heads: 3, side: 'bride' }, { id: 'h-x12', name: 'Malhotra (Delhi)', heads: 4, side: 'groom' },
  { id: 'h-y1', name: 'Gill & friends', heads: 6, side: 'friends' }, { id: 'h-y2', name: 'Verma', heads: 4, side: 'groom' },
  { id: 'h-y3', name: 'Gupta', heads: 5, side: 'bride' }, { id: 'h-y4', name: 'Jain', heads: 3, side: 'groom' },
  { id: 'h-y5', name: 'Tiwari', heads: 4, side: 'bride' }, { id: 'h-y6', name: 'Shekhawat', heads: 6, side: 'groom', vip: true },
];
export const TABLE_CAP = 10;
/** 12 round tables on the Sangeet lawns, laid out in a 4x3 grid (x, z in scene units). */
export const tables = Array.from({ length: 12 }, (_, i) => ({ id: 'T' + (i + 1), n: i + 1, x: (i % 4) * 3.4 - 5.1, z: Math.floor(i / 4) * 3.4 - 1.2, label: i < 2 ? 'Family' : i < 6 ? "Bride's side" : i < 10 ? "Groom's side" : 'Friends' }));
export const initialSeating: Record<string, string> = {
  'h-g1': 'T1', 'h-g7': 'T1', 'h-g2': 'T2', 'h-g5': 'T2', 'h-g3': 'T3', 'h-g12': 'T3', 'h-x4': 'T4', 'h-x1': 'T5', 'h-x9': 'T5',
  'h-g9': 'T6', 'h-g10': 'T6', 'h-x2': 'T7', 'h-x6': 'T7', 'h-g4': 'T9', 'h-g8': 'T9', 'h-g11': 'T9', 'h-x5': 'T10', 'h-y1': 'T11',
};

/** Hotel rooms with capacity. */
export const roomCapacity = (code: string) => (/^RB/.test(code) ? 3 : 4);

export const arrivalsByDay = [
  { date: '2027-02-07', label: 'Sun 7 Feb' }, { date: '2027-02-08', label: 'Mon 8 Feb' },
];
export const cars = ['Innova · Ramesh', 'Innova · Suresh', 'Dzire · Mohan', 'Tempo Traveller · Pappu'];

export const runSheetFor = (fid: string): RunSheetItem[] => ({
  haldi: [
    { time: '10:00 AM', segment: 'Arrival & haldi bowls', note: 'Marigold at the gate', owner: 'meera', status: 'confirmed' },
    { time: '10:45 AM', segment: 'Haldi ceremony', note: 'Family in batches of 12', owner: 'sushma', status: 'confirmed' },
    { time: '12:30 PM', segment: 'Lunch', note: 'Kachori and chaat counters', owner: 'Shahi Rasoi', status: 'draft' },
    { time: '2:00 PM', segment: 'Wrap', note: 'Clean-up crew', owner: 'kabir', status: 'pending' },
  ],
  mehendi: [
    { time: '4:00 PM', segment: 'Artists arrive & setup', note: '60 hands booked', owner: 'meera', status: 'draft' },
    { time: '5:30 PM', segment: 'Bride mehendi', note: 'Rukhsar and team', owner: 'meera', status: 'pending' },
    { time: '7:30 PM', segment: 'Dinner & live ghazal', note: 'Garden seating', owner: 'Shahi Rasoi', status: 'confirmed' },
  ],
  wedding: [
    { time: '5:00 PM', segment: 'Baraat assembly', note: 'Dhol players to confirm', owner: 'kabir', status: 'pending' },
    { time: '7:00 PM', segment: 'Milni & jaimala', note: 'Rambagh main lawn', owner: 'aarav', status: 'draft' },
    { time: '9:30 PM', segment: 'Pheras', note: 'Pandit timings to confirm', owner: 'aarav', status: 'pending' },
    { time: '11:30 PM', segment: 'Vidaai', note: 'Rose-petal car', owner: 'sushma', status: 'draft' },
  ],
  reception: [
    { time: '8:00 PM', segment: 'Doors open', note: 'Pastels & black tie', owner: 'kabir', status: 'draft' },
    { time: '9:00 PM', segment: 'Couple entry & cake', note: '', owner: 'aarav', status: 'pending' },
    { time: '10:00 PM', segment: 'Dinner', note: '400 covers', owner: 'Shahi Rasoi', status: 'confirmed' },
  ],
  roka: [{ time: '12:00 PM', segment: 'Roka ceremony', note: 'Done', owner: 'aarav', status: 'confirmed' }],
} as Record<string, RunSheetItem[]>)[fid] ?? [];

export const vendorSchedule = (quote = 0, paid = 0) => {
  const a = Math.round(quote * 0.25), b = Math.round(quote * 0.35);
  const rest = quote - a - b;
  const mk = (name: string, amt: number, due: string, cum: number) => ({ name, amount: amt, due, paid: paid >= cum });
  return [mk('Booking advance', a, '2026-08-15', a), mk('2nd instalment', b, '2026-12-18', a + b), mk('Final balance', rest, '2027-02-01', quote)];
};

export const onboardingFunctions = ['Roka', 'Engagement', 'Haldi', 'Mehendi', 'Sangeet', 'Cocktail', 'Wedding', 'Reception'];
export const budgetRanges = ['₹10–25L', '₹25–50L', '₹50L–1Cr', '₹1Cr+'];
export const regRoutes = [
  { id: 'hma', name: 'Hindu Marriage Act', line: 'For two Hindus; registration follows the ceremony.' },
  { id: 'sma', name: 'Special Marriage Act', line: 'Any faith or inter-faith; 30-day public notice first.' },
  { id: 'other', name: 'Other', line: 'Personal laws or a foreign marriage.' },
  { id: 'unsure', name: 'Not sure', line: 'We will help you choose later.' },
];

export const shortcutGroups: { title: string; items: [string[], string][] }[] = [
  { title: 'Go to', items: [[['g', 'h'], 'Home'], [['g', 'e'], 'Events'], [['g', 't'], 'Tasks'], [['g', 'b'], 'Budget'], [['g', 'g'], 'Guests'], [['g', 'l'], 'Guest logistics'], [['g', 'v'], 'Vendors'], [['g', 'd'], 'Documents'], [['g', 's'], 'Shopping'], [['g', 'i'], 'Inspiration'], [['g', 'n'], 'Decisions'], [['g', 'j'], 'Our Journey'], [['g', 'o'], 'Honeymoon']] },
  { title: 'My space', items: [[['g', 'c'], 'Forever Challenge'], [['g', 'r'], 'Grooming & prep'], [['g', 'p'], 'Goals & habits'], [['g', 'y'], 'Journal'], [['g', 'a'], 'Ask Forever'], [['g', 'm'], 'Members & settings'], [['g', 'f'], 'Life after the wedding']] },
  { title: 'Create', items: [[['n', 't'], 'New task'], [['n', 'e'], 'New expense'], [['n', 'g'], 'New guest'], [['n', 'n'], 'New note'], [['n', 'm'], 'New memory']] },
  { title: 'Everywhere', items: [[['⌘', 'K'], 'Command palette'], [['/'], 'Focus search on page'], [['['], 'Collapse sidebar'], [['?'], 'This cheat-sheet'], [['Esc'], 'Close overlay']] },
];

export const extraAI = [
  { prompt: "What's due this week?", answer: "Five items this week: the caterer tasting (Sat), the decorator's 2nd instalment of ₹1,20,000 (overdue), the Studio Lumière quote decision, Kabir's sound check list and airport pickups for the elders." },
  { prompt: 'Summarise budget risks', answer: 'Body & Grooming is fully allotted and 56% spent. Marriage Food has a ₹4,50,000 budget with no items yet. Photography quotes (₹3.6L to ₹5.5L) are well above the ₹70,000 line, so that category needs a decision soon.' },
];

export const presets = [
  { name: 'Classic 75', len: 75, mode: 'Hard', rules: 'Workout x2, diet, no alcohol, water, read, photo' },
  { name: 'Steady 60', len: 60, mode: 'Steady', rules: 'Workout, diet, water, read, 3 grace days' },
  { name: 'Wedding sprint', len: 45, mode: 'Steady', rules: 'Workout, skincare, water, sleep by 11' },
];

export const whoColor: Record<string, string> = { aarav: 'var(--aarav)', meera: 'var(--meera)', sushma: '#8A6A2E', kabir: '#55654B' };
export const memberIds: MemberId[] = ['aarav', 'meera', 'sushma', 'kabir'];
