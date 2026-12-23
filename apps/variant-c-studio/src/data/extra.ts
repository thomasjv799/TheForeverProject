// Extra mock data for Variant C (never edit shared/). Everything here is invented sample data.
import type { Guest, RSVP, Guest as G } from '@mock';

const R = (m: RSVP, w: RSVP, r: RSVP) => ({ madhuram: m, wedding: w, reception: r });
const local = { needed: false } as const;
const none = { needed: false } as const;

/** Extra guests so the table feels dense. Appended to the shared 12. */
export const extraGuests: Guest[] = [
  { id: 'x1', name: 'Kuriakose & Elsy Vadakkan', household: 'Vadakkan (Palakkad)', headcount: 3, side: 'bride', relation: 'Uncle', parish: 'St. Mary’s, Palakkad', city: 'Palakkad', tags: ['Elder'], diet: 'Non-veg', phone: '+91 90000 25xxx', rsvp: R('yes', 'yes', 'yes'), accommodation: { needed: true, hotelId: 'H2', room: '12', nights: '12–13 Feb' }, pickup: none },
  { id: 'x2', name: 'Renny Chirathara', household: 'Chirathara', headcount: 2, side: 'groom', relation: 'Family friend', city: 'Ernakulam', tags: [], diet: 'Non-veg', phone: '+91 90000 27xxx', rsvp: R('pending', 'yes', 'yes'), accommodation: local, pickup: none },
  { id: 'x3', name: 'Merin Illickal', household: 'Illickal (Kollam)', headcount: 1, side: 'friends', relation: 'College friend', city: 'Kollam', tags: [], diet: 'No pork', phone: '+91 90000 13xxx', rsvp: R('no', 'yes', 'yes'), accommodation: local, pickup: none },
  { id: 'x4', name: 'Ouseph Nedumala', household: 'Nedumala', headcount: 5, side: 'bride', relation: 'Great-uncle', parish: 'St. Eulalia, Mayilkara', city: 'Mayilkara', tags: ['Elder', 'Kids'], diet: 'Non-veg', phone: '+91 90000 28xxx', rsvp: R('yes', 'yes', 'yes'), accommodation: local, pickup: none },
  { id: 'x5', name: 'Farhan & Zoya Ali', household: 'Ali', headcount: 2, side: 'friends', relation: 'Office friends', city: 'Mumbai', tags: [], diet: 'Non-veg', phone: '+91 90000 29xxx', rsvp: R('pending', 'maybe', 'yes'), accommodation: { needed: true, hotelId: 'H1', room: '204', nights: '12–14 Feb' }, pickup: { needed: true, mode: 'flight', number: 'AI 681', date: '2027-02-12', time: '1:15 PM', at: 'Kochi airport (COK)' } },
  { id: 'x6', name: 'Sr. Clarissa Thekkumala', household: 'Convent', headcount: 2, side: 'groom', relation: 'Aunt (Sister)', city: 'Thrissur', tags: ['Clergy', 'Elder'], diet: 'Veg', phone: '+91 90000 30xxx', rsvp: R('yes', 'yes', 'yes'), accommodation: local, pickup: none },
  { id: 'x7', name: 'Deepa & Sunil Karott', household: 'Karott (Pune)', headcount: 3, side: 'bride', relation: 'Cousin', city: 'Pune', tags: ['Kids'], diet: 'Veg', phone: '+91 90000 31xxx', rsvp: R('maybe', 'yes', 'yes'), accommodation: { needed: true, hotelId: 'H1', room: '205', nights: '11–14 Feb' }, pickup: { needed: true, mode: 'train', number: 'Malabar Mail', date: '2027-02-11', time: '11:10 AM', at: 'Mayilkara station' } },
  { id: 'x8', name: 'Diya Illickal', household: 'Illickal', headcount: 1, side: 'friends', relation: "Tara's best friend", city: 'Kochi', tags: ['Witness'], diet: 'Non-veg', phone: '+91 90000 32xxx', rsvp: R('yes', 'yes', 'yes'), accommodation: local, pickup: none },
  { id: 'x9', name: 'Thankamma Poovathode', household: 'Poovathode', headcount: 2, side: 'bride', relation: 'Neighbour', parish: 'St. Eulalia, Mayilkara', city: 'Mayilkara', tags: [], diet: 'No beef', phone: '+91 90000 23xxx', rsvp: R('yes', 'yes', 'maybe'), accommodation: local, pickup: none },
  { id: 'x10', name: 'Tomy Pallam', household: 'Pallam (Chennai)', headcount: 1, side: 'groom', relation: 'Cousin', city: 'Chennai', tags: [], diet: 'Non-veg', phone: '+91 90000 33xxx', rsvp: R('pending', 'yes', 'yes'), accommodation: { needed: true }, pickup: { needed: true, mode: 'bus', number: 'KSRTC Chennai–Mayilkara', date: '2027-02-12', time: '7:00 AM', at: 'Mayilkara KSRTC stand' } },
];

export const dupSummary = { fresh: 58, dupes: 4, missingPhone: 2 };
export const csvDupes = [
  { incoming: 'Eliamma Karott', existing: 'Eliamma Karott · Karott (Grandma) · Mayilkara', why: 'Same name and phone' },
  { incoming: 'Vivek Manoor', existing: 'Vivek & Sherin Manoor · Dubai', why: 'Likely the same household' },
  { incoming: 'Lissy Pallam', existing: 'Lissy Pallam · Pallam · Chennai', why: 'Same name, different phone' },
  { incoming: 'Dr A. Perumbara', existing: 'Dr. Mathai Perumbara · Palakkad', why: 'Similar name' },
];
export const csvMissingPhone = ['Annamma Cherukara', 'Sunny Elavathil'];

const FIRST = ['Anu', 'Jose', 'Reena', 'Shibu', 'Sheeba', 'Vinod', 'Bindu', 'Saji', 'Neethu', 'Aby', 'Liji', 'Renji', 'Smitha', 'Tojo', 'Jiji', 'Cyril', 'Minu', 'Roy', 'Sini', 'Baby'];
const LAST = ['Perumbara', 'Maruthodi', 'Jacob', 'Antony', 'Illickal', 'Francis', 'Xavier', 'Vadakkan', 'Peter', 'Kadavan', 'Fernandez', 'Pereira'];
export function generateImported(n: number, startId: number): G[] {
  return Array.from({ length: n }, (_, i) => {
    const f = FIRST[i % FIRST.length], l = LAST[(i * 7 + 3) % LAST.length];
    return { id: 'imp' + (startId + i), name: `${f} ${l}`, household: l, headcount: 1 + (i % 3), side: (['bride', 'groom', 'friends'] as const)[i % 3], relation: 'Imported', city: ['Mayilkara', 'Kochi', 'Palakkad', 'Thrissur'][i % 4], tags: [], diet: 'Non-veg', phone: `+91 9${(700000000 + i * 137).toString().slice(0, 4)} xxxxx`, rsvp: R('pending', 'pending', 'pending'), accommodation: { needed: false }, pickup: { needed: false } } as G;
  });
}

/** Reception hall at Nila Auditorium: 12 round tables (x, z in scene units), head table and cake table are fixed furniture. */
export const TABLE_CAP = 10;
export const tables = Array.from({ length: 12 }, (_, i) => ({ id: 'T' + (i + 1), n: i + 1, x: (i % 4) * 3.4 - 5.1, z: Math.floor(i / 4) * 3.4 - 1.0, label: i < 2 ? 'Family' : i < 6 ? "Bride's side" : i < 10 ? "Groom's side" : 'Friends' }));
export const hall = { head: { x: 0, z: -4.2, w: 6.4, d: 1 }, cake: { x: 5.6, z: -4.1 }, stage: { x: 0, z: -6.1, w: 9, d: 1.8 } };
export const initialSeating: Record<string, string> = {
  // Seeded under each table's capacity; households sharing a surname are left for the user to seat.
  'Karott (Grandma)': 'T1', 'Manoor': 'T2', 'Nedumala': 'T4',
  'Parish': 'T6', 'Kadavan': 'T7', 'Maruthodi (Kochi)': 'T9', 'Shetty': 'T9',
};

/** Hotel rooms with capacity. */
export const roomCapacity = (code: string) => (/^H2/.test(code) ? 3 : 4);
export const cars = ['Innova · Ratheesh', 'Innova · Unni', 'Dzire · Prasad', 'Tempo Traveller · Pappu'];

export const vendorSchedule = (quote = 0, paid = 0) => {
  const a = Math.round(quote * 0.25), b = Math.round(quote * 0.35);
  const rest = quote - a - b;
  const mk = (name: string, amt: number, due: string, cum: number) => ({ name, amount: amt, due, paid: paid >= cum });
  return [mk('Booking advance', a, '2026-10-15', a), mk('2nd instalment', b, '2026-12-18', a + b), mk('Final balance', rest, '2027-02-08', quote)];
};

export const onboardingFunctions = ['Engagement', 'Pre-marriage course', 'Banns', 'Madhuram Vaikkal', 'Holy Matrimony', 'Reception'];
export const budgetRanges = ['₹5–10L', '₹10–20L', '₹20–40L', '₹40L+'];
export const regRoutes = [
  { id: 'church', name: 'Church wedding + civil registration', line: 'Wedding Mass first; register with the local body afterwards.' },
  { id: 'sma', name: 'Special Marriage Act', line: 'Any faith or inter-faith; 30-day public notice first.' },
  { id: 'other', name: 'Other', line: 'Personal laws or a foreign marriage.' },
  { id: 'unsure', name: 'Not sure', line: 'We will help you choose later.' },
];

export const shortcutGroups: { title: string; items: [string[], string][] }[] = [
  { title: 'Go to', items: [[['g', 'h'], 'Home'], [['g', 'e'], 'Events'], [['g', 't'], 'Tasks'], [['g', 'b'], 'Budget'], [['g', 'g'], 'Guests'], [['g', 'l'], 'Guest logistics'], [['g', 'v'], 'Vendors'], [['g', 'd'], 'Documents'], [['g', 's'], 'Shopping'], [['g', 'i'], 'Inspiration'], [['g', 'n'], 'Decisions'], [['g', 'j'], 'Our Journey'], [['g', 'o'], 'Honeymoon']] },
  { title: 'My space', items: [[['g', 'c'], 'Forever Challenge'], [['g', 'r'], 'Grooming & prep'], [['g', 'p'], 'Goals & habits'], [['g', 'y'], 'Journal'], [['g', 'a'], 'Ask Forever'], [['g', 'm'], 'Members & settings'], [['g', 'f'], 'Life after the wedding']] },
  { title: 'Create', items: [[['n', 't'], 'New task'], [['n', 'e'], 'New expense'], [['n', 'g'], 'New guest'], [['n', 'n'], 'New note'], [['n', 'm'], 'Add memory'], [['n', 'd'], 'New decision'], [['n', 'v'], 'New vendor'], [['n', 's'], 'Add shopping item'], [['n', 'r'], 'Add research item']] },
  { title: 'Budget sheet', items: [[['↑', '↓', '←', '→'], 'Move between cells'], [['Enter'], 'Edit / commit and move down'], [['Tab'], 'Commit and move right'], [['Esc'], 'Cancel edit'], [['type'], 'Start editing a cell'], [['⌘', 'C'], 'Copy cell'], [['⌘', 'V'], 'Paste into cell']] },
  { title: 'Everywhere', items: [[['⌘', 'K'], 'Command palette'], [['/'], 'Focus search on page'], [['['], 'Collapse sidebar'], [['?'], 'This cheat-sheet'], [['Esc'], 'Close overlay'], [['Space'], 'Pick up / drop a kanban card (then ← →)']] },
];

export const extraAI = [
  { prompt: "What's due this week?", answer: "Seven items this week: the church decor advance (overdue), baptism certificates (overdue), the parish priest meeting on the 10th, hymn choices, the choir booking, the minnu and rings order, and the caterer's tasting on Sat 19 Dec." },
  { prompt: 'Summarise budget risks', answer: 'Photos and film is fully allotted, with nothing paid yet. Catering has a ₹5,40,000 budget with no items yet. Photography quotes (₹92,000 and ₹1,15,000) sit at or above the ₹92,000 line, so that needs a decision by 20 Dec.' },
];

export const whoColor: Record<string, string> = { joel: 'var(--joel)', tara: 'var(--tara)', susan: '#8A6A2E', nevin: '#55654B' };
