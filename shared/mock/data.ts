// Mock data shared by every UI variant. Same shapes the real API will return (see docs/API.md).
// Thomas & Helena: a Kerala Christian (Latin Catholic) wedding at Poonthoppu, Alappuzha.
// Viewer is Thomas unless a screen says otherwise. "Today" is fixed so date maths match the designs;
// live countdowns should use workspace.weddingDateTime against the real clock.
// Family member names other than the couple are placeholders.
import type * as T from './types';

export const workspace: T.Workspace = {
  couple: ['thomas', 'helena'],
  weddingDate: '2027-01-30',
  weddingTime: '11:00',
  weddingDateTime: '2027-01-30T11:00:00+05:30',
  weddingFunctionId: 'wedding',
  place: 'Poonthoppu, Alappuzha',
  today: '2026-12-08',
  tagline: 'Everything before forever.',
  tradition: 'Kerala Christian (Latin Catholic)',
};

export const me: T.MemberId = 'thomas';
export const partner: T.MemberId = 'helena';

export const members: T.Member[] = [
  { id: 'thomas', name: 'Thomas Varghese', short: 'Thomas', initials: 'T', color: '#2F6F73', role: 'owner', scope: 'Everything in Our space', weddingSide: 'groom' },
  { id: 'helena', name: 'Helena', short: 'Helena', initials: 'H', color: '#7B4B7A', role: 'owner', scope: 'Everything in Our space', weddingSide: 'bride' },
  { id: 'amma', name: "Helena's mother", short: 'Amma', initials: 'A', color: '#8A6A2E', role: 'family_coordinator', scope: "Bride's side guests and contribution" },
  { id: 'jerin', name: 'Jerin', short: 'Jerin', initials: 'J', color: '#55654B', role: 'helper', scope: "Thomas's cousin · Reception tasks only" },
];

export const palette = {
  ivory: '#FBF8F3', ink: '#1F1D1A', rose: '#B5584A', sage: '#7A8B6F', gold: '#C9A15B', kasavu: '#B08D57',
  thomas: '#2F6F73', helena: '#7B4B7A', charcoal: '#171513',
};

export const functions: T.WeddingFunction[] = [
  { id: 'engagement', name: 'Engagement', subtitle: 'Manasammatham', date: '2026-08-16', time: '10:30 AM', venue: 'St. Francis Assisi Church, Poonthoppu', color: '#C9A15B', dressCode: 'Festive', swatches: ['#C9A15B', '#FBF8F3', '#7A8B6F'], invited: 150, confirmed: 150, readiness: 100, status: 'done', guestEvent: true },
  { id: 'course', name: 'Pre-marriage course', subtitle: 'Parish marriage preparation', date: '2026-12-12', time: '9:00 AM', venue: 'Diocesan pastoral centre, Alappuzha', color: '#7A8B6F', dressCode: '—', swatches: ['#7A8B6F', '#E7EFE1', '#FBF8F3'], invited: 2, confirmed: 2, readiness: 60, status: 'upcoming', guestEvent: false },
  { id: 'banns', name: 'Marriage banns', subtitle: 'Read on three Sundays · 10, 17, 24 Jan', date: '2027-01-10', time: 'Sunday Mass', venue: 'Both parishes', color: '#8C7B6B', dressCode: '—', swatches: ['#8C7B6B', '#EDE6DC', '#FBF8F3'], invited: 0, confirmed: 0, readiness: 40, status: 'upcoming', guestEvent: false },
  { id: 'madhuram', name: 'Madhuram Vaikkal', subtitle: 'Sweet-giving, the evening before', date: '2027-01-29', time: '6:30 PM', venue: "Bride's home, Poonthoppu", color: '#C77B5A', dressCode: 'Cream & gold', swatches: ['#F3E6C8', '#C9A15B', '#C77B5A'], invited: 120, confirmed: 82, readiness: 35, status: 'upcoming', guestEvent: true },
  { id: 'wedding', name: 'Holy Matrimony', subtitle: 'Wedding Mass', date: '2027-01-30', time: '11:00 AM', venue: 'St. Francis Assisi Church, Poonthoppu', color: '#B08D57', dressCode: 'White, ivory & kasavu gold', swatches: ['#FFFFFF', '#F3E6C8', '#B08D57'], invited: 600, confirmed: 384, readiness: 52, status: 'upcoming', guestEvent: true },
  { id: 'reception', name: 'Reception', subtitle: 'Lunch at Assisi Auditorium', date: '2027-01-30', time: '1:00 PM', venue: 'Assisi Auditorium, Poonthoppu', color: '#2F6F73', dressCode: 'Pastels & suits', swatches: ['#C7D8E8', '#E8C7D2', '#2F6F73'], invited: 600, confirmed: 370, readiness: 38, status: 'upcoming', guestEvent: true },
];

export const calendar: T.CalendarEvent[] = [
  { id: 'e1', title: 'Meet the parish priest', date: '2026-12-10', time: '5:30 PM', place: 'Parish office, Poonthoppu', who: ['thomas', 'helena'] },
  { id: 'e2', title: 'Pre-marriage course (day 1)', date: '2026-12-12', time: '9:00 AM', place: 'Diocesan pastoral centre', who: ['thomas', 'helena'], functionId: 'course' },
  { id: 'e3', title: 'Pre-marriage course (day 2)', date: '2026-12-13', time: '9:00 AM', place: 'Diocesan pastoral centre', who: ['thomas', 'helena'], functionId: 'course' },
  { id: 'e4', title: 'Wedding gown first trial', date: '2026-12-15', time: '11:00 AM', place: 'Bridal studio, MG Road, Kochi', who: ['helena'] },
  { id: 'e5', title: 'Caterer tasting', date: '2026-12-19', time: '12:30 PM', place: 'Grace Caterers, Alappuzha', who: ['thomas', 'helena'] },
  { id: 'e6', title: 'Choir rehearsal: hymn list', date: '2026-12-27', time: '4:00 PM', place: 'St. Francis Assisi Church', who: ['helena'] },
  { id: 'e7', title: 'Suit fitting', date: '2027-01-06', time: '5:00 PM', place: 'Tailor, Broadway, Kochi', who: ['thomas'] },
  { id: 'e8', title: 'Banns · 1st reading', date: '2027-01-10', time: 'Sunday Mass', place: 'Both parishes', who: ['thomas', 'helena'], functionId: 'banns' },
  { id: 'e9', title: 'Banns · 2nd reading', date: '2027-01-17', time: 'Sunday Mass', place: 'Both parishes', who: ['thomas', 'helena'], functionId: 'banns' },
  { id: 'e10', title: 'Banns · 3rd reading', date: '2027-01-24', time: 'Sunday Mass', place: 'Both parishes', who: ['thomas', 'helena'], functionId: 'banns' },
  { id: 'e11', title: 'Makeup trial', date: '2027-01-16', time: '10:00 AM', place: 'Studio, Alappuzha', who: ['helena'] },
  { id: 'fn-madhuram', title: 'Madhuram Vaikkal', date: '2027-01-29', time: '6:30 PM', place: "Bride's home", who: ['thomas', 'helena'], functionId: 'madhuram' },
  { id: 'fn-wedding', title: 'Holy Matrimony', date: '2027-01-30', time: '11:00 AM', place: 'St. Francis Assisi Church', who: ['thomas', 'helena'], functionId: 'wedding' },
  { id: 'fn-reception', title: 'Reception', date: '2027-01-30', time: '1:00 PM', place: 'Assisi Auditorium', who: ['thomas', 'helena'], functionId: 'reception' },
];

const slots = (fn: string, list: Omit<T.RunSheetItem, 'id' | 'position'>[]): T.RunSheetItem[] => list.map((x, i) => ({ id: `rs-${fn}-${i + 1}`, position: 0, ...x }));
export const runSheets: Record<string, T.RunSheetItem[]> = {
  wedding: slots('wedding', [
    { time: '10:15 AM', segment: 'Guests seated', note: 'Ushers at both aisles; elders in the front pews', owner: 'jerin', status: 'confirmed' },
    { time: '10:50 AM', segment: 'Bridal entrance', note: 'Bride with her father; flower girls first', owner: 'Helena’s family', status: 'draft' },
    { time: '11:00 AM', segment: 'Holy Mass begins', note: 'Entrance hymn by the parish choir', owner: 'Parish priest', status: 'confirmed' },
    { time: '11:35 AM', segment: 'Exchange of vows and rings', note: 'Ring bearer: cousin Aleena', owner: 'thomas', status: 'confirmed' },
    { time: '11:40 AM', segment: 'Minnu kettu and manthrakodi', note: 'Minnu tied by the groom; manthrakodi placed over the bride', owner: 'Both families', status: 'confirmed' },
    { time: '12:10 PM', segment: 'Signing the marriage register', note: 'Witnesses: Jerin and Rhea', owner: 'Parish office', status: 'pending' },
    { time: '12:20 PM', segment: 'Family photos at the altar', note: 'Photographer has the family list', owner: 'Lumière Studio', status: 'draft' },
  ]),
  reception: slots('reception', [
    { time: '1:00 PM', segment: 'Couple arrives at Assisi Auditorium', note: 'Band plays the entry', owner: 'jerin', status: 'confirmed' },
    { time: '1:15 PM', segment: 'Cake cutting and toast', note: 'Three-tier cake; wine toast by Helena’s uncle', owner: 'Bakers Delight', status: 'confirmed' },
    { time: '1:30 PM', segment: 'Wedding lunch (sadya-style + biryani)', note: '600 covers; veg counter for 80', owner: 'Grace Caterers', status: 'confirmed' },
    { time: '2:30 PM', segment: 'Stage photos with families', note: 'Groups called by side', owner: 'Lumière Studio', status: 'draft' },
    { time: '3:30 PM', segment: 'Send-off', note: 'Cars to the bride’s home', owner: 'Transport desk', status: 'pending' },
  ]),
};

const t = (id: string, title: string, owners: T.MemberId[], due: string, status: T.Task['status'], priority: T.Task['priority'], bucket: T.Task['bucket'], functionId?: string, module = 'Planning', extra: Partial<T.Task> = {}): T.Task => ({
  id, title, owners, due, status, priority, bucket, functionId, module, subtasks: [], comments: [], activity: [], visibility: 'shared', ...extra,
});

export const tasks: T.Task[] = [
  t('t1', 'Finalise reception lunch menu', ['thomas', 'helena'], '2026-12-19', 'doing', 'high', '1-3 months', 'reception', 'Vendors', {
    description: 'Agree the final menu with Grace Caterers after the tasting on the 19th. Confirm the veg counter (80) and no-beef counts from the guest list.',
    subtasks: [{ title: 'Shortlist starters', done: true }, { title: 'Share dietary counts (80 veg, 34 no beef)', done: true }, { title: 'Choose dessert (payasam or pudding)', done: false }, { title: 'Get revised quote in writing', done: false }],
    comments: [{ by: 'helena', text: '@Thomas can we keep the palada payasam? Ammachi asked twice.', ago: '2h' }, { by: 'thomas', text: 'Yes, swapping it for the caramel pudding.', ago: '1h' }],
    activity: ['Helena moved this to Doing', 'Jerin was added as a watcher'],
  }),
  t('t2', 'Get baptism certificates from both parishes', ['thomas', 'helena'], '2026-12-05', 'todo', 'high', '1-3 months', 'banns', 'Documents'),
  t('t3', 'Book the parish choir and organist', ['helena'], '2026-12-10', 'doing', 'high', '1-3 months', 'wedding', 'Vendors'),
  t('t4', 'Order the minnu and wedding rings', ['thomas'], '2026-12-18', 'todo', 'high', '1-3 months', 'wedding', 'Shopping'),
  t('t5', "Finalise bride's side guest list v2", ['amma'], '2026-12-05', 'done', 'medium', '1-3 months', 'wedding', 'Guests', { completedAt: '2026-12-04T18:20:00+05:30' }),
  t('t6', 'Pay church decor advance', ['thomas', 'helena'], '2026-12-07', 'todo', 'high', '1-3 months', 'wedding', 'Budget'),
  t('t7', 'Choose hymns and readings for the Mass', ['helena'], '2026-12-27', 'todo', 'medium', '1-3 months', 'wedding'),
  t('t8', 'Buy manthrakodi saree', ['thomas'], '2026-12-20', 'todo', 'high', '1-3 months', 'wedding', 'Shopping'),
  t('t9', 'Choose invitation card design', ['thomas', 'helena'], '2026-12-13', 'todo', 'medium', '1-3 months', undefined, 'Planning'),
  t('t10', 'Shortlist honeymoon options', ['thomas'], '2026-12-14', 'todo', 'low', '1-3 months', undefined, 'Honeymoon'),
  t('t11', 'Order Madhuram Vaikkal sweets', ['helena'], '2027-01-15', 'todo', 'low', 'Final month', 'madhuram', 'Shopping'),
  t('t12', 'Reception suit trial', ['thomas'], '2027-01-06', 'todo', 'low', '1-3 months', 'reception', 'Shopping'),
  t('t13', 'Brief ushers and the check-in desk', ['jerin'], '2027-01-25', 'todo', 'medium', 'Final month', 'reception', 'Logistics'),
  t('t14', 'Confirm Mass timings with the parish priest', ['thomas'], '2026-12-10', 'todo', 'high', '1-3 months', 'wedding'),
  t('t15', 'Pack the wedding-day kit for church', ['helena'], '2027-01-29', 'todo', 'low', 'Wedding week', 'wedding'),
  t('t16', 'Hand over envelopes for the choir and altar servers', ['thomas'], '2027-01-29', 'todo', 'medium', 'Wedding week', 'wedding', 'Budget'),
  t('t17', 'Book the church and auditorium', ['thomas', 'helena'], '2026-06-01', 'done', 'high', '6+ months', 'wedding', 'Vendors', { completedAt: '2026-05-28T11:00:00+05:30' }),
  t('t18', 'Fix photographer shortlist', ['helena'], '2026-09-15', 'done', 'medium', '3-6 months', undefined, 'Vendors', { completedAt: '2026-09-12T20:45:00+05:30' }),
];

// Budget: the user's Sheets template and sample values.
let pid = 0;
const pay = (spent: number, note = '', sourceId: string | null = null): T.Payment => ({ id: 'p' + (++pid), spent, note, sourceId, custom: {} });
export const budgetCategories: T.BudgetCategory[] = [
  { id: 'c1', name: 'Fixation', budget: 75000, note: 'Rounded to ₹63,000', items: [
    { id: 'i1', name: 'Hotel advance', amount: 2000, payments: [pay(2000, 'Per plate ₹750 agreed', 's-salary')] },
    { id: 'i2', name: 'Approx food total', amount: 52000, payments: [pay(0, 'For 75 people')] },
    { id: 'i3', name: 'Dress', amount: 4498, payments: [pay(0, 'Shirt and pants')] },
    { id: 'i4', name: 'Family visit food', amount: 2000, payments: [] },
    { id: 'i5', name: 'Grooming', amount: 2300, payments: [] },
  ] },
  { id: 'c2', name: 'Marriage Food', budget: 450000, items: [] },
  { id: 'c3', name: 'Auditorium and Decor', budget: 300000, items: [
    { id: 'i6', name: 'Poonthoppu Auditorium', amount: 45000, payments: [pay(10000, '₹10K advance given (Chachan)')] },
    { id: 'i7', name: 'Decoration', amount: 250000, payments: [] },
  ] },
  { id: 'c4', name: 'Photography', budget: 70000, items: [{ id: 'i8', name: 'Photographer', amount: 70000, payments: [] }] },
  { id: 'c5', name: 'Body & Grooming', budget: 100000, ownerId: 'thomas', items: [
    { id: 'i9', name: 'Gym PT', amount: 60000, payments: [pay(10200, 'September PT', 's-salary'), pay(10200, 'October PT', 's-salary'), pay(10200, 'November PT', 's-salary')] },
    { id: 'i10', name: 'Boxburn', amount: 16000, payments: [pay(16000, 'Valid till 11 January', 's-salary')] },
    { id: 'i11', name: 'GroomToBe', amount: 12000, payments: [pay(5000, '₹5K paid as of 1 Sept, on hold since 12 Sept', 's-salary')] },
    { id: 'i12', name: 'Haircut, colour, skincare', amount: 12000, payments: [pay(1688, 'Tata 1mg', 's-salary'), pay(1500, 'Till October', 's-salary'), pay(833, 'Tata 1mg', 's-salary')] },
  ] },
];
/** Targets (#35): ₹12L for the wedding; Thomas plans his own grooming line against ₹1.2L. */
export const budgetTargets: T.BudgetTargets = { combined: 1200000, personal: { thomas: 120000, helena: 250000 } };
export const budgetColumns: T.BudgetColumn[] = [
  { key: 'amount', label: 'Amount', visible: true, custom: false },
  { key: 'spent', label: 'Amount spent', visible: true, custom: false },
  { key: 'total', label: 'Total', visible: true, custom: false },
  { key: 'note', label: 'Notes', visible: true, custom: false },
  { key: 'source', label: 'Source', visible: true, custom: false },
];
export const sources: T.Source[] = [
  { id: 's-couple', name: 'Couple', side: null }, { id: 's-bride', name: "Bride's family", side: 'bride' },
  { id: 's-groom', name: "Groom's family", side: 'groom' }, { id: 's-salary', name: 'Salary', side: null },
];
export const contributions: T.Contribution[] = [
  { id: 'k1', sourceId: 's-couple', amount: 600000 }, { id: 'k2', sourceId: 's-bride', amount: 250000 }, { id: 'k3', sourceId: 's-groom', amount: 145000 },
];
export const upcomingPayments: T.UpcomingPayment[] = [
  { id: 'u1', vendor: 'Lily & Lace Church Decor', instalment: 'Advance', amount: 50000, due: '2026-12-07' },
  { id: 'u2', vendor: 'Grace Caterers', instalment: 'Advance 1 of 2', amount: 100000, due: '2026-12-19' },
  { id: 'u3', vendor: 'Lumière Studio', instalment: 'Booking amount', amount: 20000, due: '2026-12-22' },
  { id: 'u4', vendor: 'Assisi Auditorium', instalment: 'Balance', amount: 35000, due: '2027-01-15' },
];

const R = (m: T.RSVP, w: T.RSVP, r: T.RSVP) => ({ madhuram: m, wedding: w, reception: r });
const local = { needed: false } as const;
const noPickup = { needed: false } as const;
export const guests: T.Guest[] = [
  { id: 'g1', name: 'Mariamma Joseph', household: 'Joseph (Ammachi)', headcount: 3, side: 'bride', relation: 'Grandmother', parish: 'St. Francis Assisi, Poonthoppu', city: 'Alappuzha', tags: ['VIP', 'Elder'], diet: 'Non-veg', phone: '+91 94470 41xxx', rsvp: R('yes', 'yes', 'yes'), accommodation: local, pickup: { needed: true, mode: 'car', date: '2027-01-30', time: '10:00 AM', at: 'Home, Poonthoppu' }, notes: 'Needs a front pew and a wheelchair at the auditorium' },
  { id: 'g2', name: 'Rohan & Anitha George', household: 'George', headcount: 4, side: 'bride', relation: 'Cousin', city: 'Dubai', tags: ['Kids'], diet: 'Non-veg', phone: '+971 50 33xxx', rsvp: R('yes', 'yes', 'pending'), accommodation: { needed: true, hotelId: 'H1', room: '201', nights: '28–31 Jan' }, pickup: { needed: true, mode: 'flight', number: 'EK 530', date: '2027-01-28', time: '3:10 AM', at: 'Kochi airport (COK)' } },
  { id: 'g3', name: 'Fr. Joseph Thottathil', household: 'Parish', headcount: 1, side: 'groom', relation: "Thomas's parish priest", parish: "Thomas's home parish", city: 'Kochi', tags: ['VIP', 'Clergy'], diet: 'Non-veg', phone: '+91 98470 22xxx', rsvp: R('no', 'yes', 'yes'), accommodation: local, pickup: noPickup, notes: 'Concelebrating the Mass' },
  { id: 'g4', name: 'Ananya Rao', household: 'Rao', headcount: 1, side: 'friends', relation: 'College friend', city: 'Bengaluru', tags: [], diet: 'Vegan', phone: '+91 99000 12xxx', rsvp: R('pending', 'yes', 'yes'), accommodation: { needed: true, hotelId: 'H1', room: '203', nights: '29–31 Jan' }, pickup: { needed: true, mode: 'train', number: '16316 Kochuveli Exp', date: '2027-01-29', time: '6:40 AM', at: 'Alappuzha station' } },
  { id: 'g5', name: 'Thresiamma Mathew', household: 'Mathew', headcount: 2, side: 'bride', relation: 'Aunt', city: 'Alappuzha', tags: ['Elder'], diet: 'No beef', phone: '+91 94473 80xxx', rsvp: R('yes', 'yes', 'yes'), accommodation: local, pickup: noPickup },
  { id: 'g6', name: 'Jerin Varghese', household: 'Varghese (Kochi)', headcount: 1, side: 'groom', relation: 'Cousin', city: 'Kochi', tags: ['Helper'], diet: 'Non-veg', phone: '+91 98110 67xxx', rsvp: R('yes', 'yes', 'yes'), accommodation: local, pickup: noPickup },
  { id: 'g7', name: 'Dr. Abraham Kurian', household: 'Kurian', headcount: 2, side: 'bride', relation: 'Family friend', city: 'Kottayam', tags: ['VIP'], diet: 'Non-veg', phone: '+91 94470 91xxx', rsvp: R('pending', 'yes', 'yes'), accommodation: { needed: true, hotelId: 'H2', room: '11', nights: '29–30 Jan' }, pickup: { needed: false } },
  { id: 'g8', name: 'Neha & Arjun Iyer', household: 'Iyer', headcount: 2, side: 'friends', relation: 'Friends from work', city: 'Pune', tags: [], diet: 'Veg', phone: '+91 98500 44xxx', rsvp: R('maybe', 'yes', 'pending'), accommodation: { needed: true }, pickup: { needed: true, mode: 'flight', number: '6E 6713', date: '2027-01-29', time: '4:20 PM', at: 'Kochi airport (COK)' } },
  { id: 'g9', name: 'Sebastian & Liya Paul', household: 'Paul', headcount: 2, side: 'groom', relation: 'Cousin', city: 'Thrissur', tags: [], diet: 'Non-veg', phone: '+91 98111 20xxx', rsvp: R('no', 'yes', 'yes'), accommodation: local, pickup: noPickup },
  { id: 'g10', name: 'Annie Chacko', household: 'Chacko', headcount: 3, side: 'groom', relation: "Thomas's godmother", city: 'Chennai', tags: ['Elder'], diet: 'No pork', phone: '+91 98400 51xxx', rsvp: R('pending', 'yes', 'yes'), accommodation: { needed: true }, pickup: { needed: true, mode: 'train', number: '12623 Trivandrum Mail', date: '2027-01-29', time: '9:50 AM', at: 'Alappuzha station' } },
  { id: 'g11', name: 'Priya Nair', household: 'Nair', headcount: 1, side: 'friends', relation: "Helena's colleague", city: 'Kochi', tags: [], diet: 'Veg', phone: '+91 99860 70xxx', rsvp: R('no', 'pending', 'yes'), accommodation: local, pickup: noPickup },
  { id: 'g12', name: 'Varghese family (Chachan)', household: 'Varghese', headcount: 4, side: 'groom', relation: 'Uncle', city: 'Alappuzha', tags: ['Elder', 'Kids'], diet: 'Non-veg', phone: '+91 94471 15xxx', rsvp: R('yes', 'yes', 'yes'), accommodation: local, pickup: noPickup },
];
export const guestSummary = { invited: 600, confirmed: 384, declined: 46, pending: 170, bySide: { bride: 290, groom: 250, friends: 60 }, outOfTown: 74 };

export const hotels: T.Hotel[] = [
  { id: 'H1', name: 'Lakeside Residency, Alappuzha', totalRooms: 20, distance: '15 min from church', rooms: ['201', '202', '203', '204', '205', '206', '207', '208'] },
  { id: 'H2', name: 'Beach Road Homestay', totalRooms: 6, distance: '5 min from church', rooms: ['11', '12', '14', '15'] },
];
export const transport: T.Transport[] = [
  { guestId: 'g1', car: 'Innova', driver: 'Biju', status: 'assigned' },
  { guestId: 'g2', car: 'Innova', driver: 'Saji', status: 'assigned' },
  { guestId: 'g4', car: 'Dzire', driver: 'Manoj', status: 'assigned' },
  { guestId: 'g8', car: '', driver: '', status: 'unassigned' },
  { guestId: 'g10', car: '', driver: '', status: 'unassigned' },
];

export const vendors: T.Vendor[] = [
  { id: 'v1', category: 'Church', name: 'St. Francis Assisi Church', status: 'booked', quote: 15000, paid: 15000, rating: 5, contact: 'Parish office', functions: ['wedding'], nextStep: 'Confirm Mass timings · 10 Dec' },
  { id: 'v2', category: 'Venue', name: 'Assisi Auditorium', status: 'booked', quote: 45000, paid: 10000, rating: 5, contact: 'Chachan', functions: ['reception'], nextStep: 'Balance due 15 Jan' },
  { id: 'v3', category: 'Catering', name: 'Grace Caterers', status: 'booked', quote: 420000, paid: 0, rating: 4, contact: 'Shaji', phone: '+91 94470 12xxx', functions: ['madhuram', 'reception'], nextStep: 'Tasting · Sat 19 Dec' },
  { id: 'v4', category: 'Church decor', name: 'Lily & Lace Church Decor', status: 'booked', quote: 120000, paid: 0, rating: 4, functions: ['wedding'], nextStep: 'Advance overdue' },
  { id: 'v5', category: 'Photography', name: 'Lumière Studio', status: 'quote', quote: 70000, rating: 5, contact: 'Rohan', phone: '+91 98201 55xxx', instagram: '@lumiere.kochi', functions: ['madhuram', 'wedding', 'reception'], nextStep: 'Decide by 20 Dec', inclusions: 'Madhuram, Mass and reception; candid + traditional', deliverables: '500 edited photos, 1 album, 6-min film' },
  { id: 'v6', category: 'Photography', name: 'Backwater Frames', status: 'quote', quote: 85000, rating: 4, instagram: '@backwaterframes', functions: [], nextStep: 'Over the ₹70,000 budget', inclusions: 'All events + pre-wedding shoot on the backwaters', deliverables: '700 photos, 2 albums, 10-min film' },
  { id: 'v7', category: 'Music', name: 'St. Cecilia Parish Choir', status: 'contacted', quote: 12000, rating: 5, functions: ['wedding'], nextStep: 'Send hymn list' },
  { id: 'v8', category: 'Cake', name: 'Bakers Delight', status: 'researching', rating: 4, functions: ['reception'], nextStep: 'Ask for a 3-tier quote' },
  { id: 'v9', category: 'Music', name: 'Alleppey Brass Band', status: 'researching', rating: 3, functions: ['reception'], nextStep: 'Watch videos' },
  { id: 'v10', category: 'Catering', name: 'Royal Feast Kochi', status: 'rejected', quote: 520000, rating: 2, functions: [], nextStep: 'Too expensive' },
];

export const documents: T.Doc[] = [
  { id: 'd1', folder: 'Contracts', name: 'Assisi Auditorium booking.pdf', size: '640 KB', added: '2026-07-02', owner: 'thomas', visibility: 'shared' },
  { id: 'd2', folder: 'Contracts', name: 'Grace Caterers quote.pdf', size: '880 KB', added: '2026-10-11', owner: 'helena', visibility: 'shared' },
  { id: 'd3', folder: 'Church', name: 'Thomas · baptism certificate.pdf', size: '420 KB', added: '2026-11-30', owner: 'thomas', visibility: 'shared' },
  { id: 'd4', folder: 'Church', name: 'Engagement (Manasammatham) record.pdf', size: '300 KB', added: '2026-08-20', owner: 'helena', visibility: 'shared' },
  { id: 'd5', folder: 'Receipts', name: 'Boxburn membership.pdf', size: '210 KB', added: '2026-09-12', owner: 'thomas', visibility: 'private' },
  { id: 'd6', folder: 'IDs', name: 'Thomas · Aadhaar.pdf', size: '1.1 MB', added: '2026-08-01', owner: 'thomas', visibility: 'private' },
];
export const registration: T.Registration = {
  route: 'Church wedding, then civil registration with the local body',
  parish: 'St. Francis Assisi Church, Poonthoppu',
  office: 'Alappuzha Municipality (marriage registrar)',
  steps: [
    { name: 'Baptism certificates from both parishes', date: '2026-12-05', done: false },
    { name: 'Pre-marriage course certificate', date: '2026-12-13', done: false },
    { name: 'Banns read on three Sundays', date: '2027-01-24', done: false, note: '10, 17 and 24 Jan' },
    { name: "Letter of freedom from the groom's parish", date: '2027-01-25', done: false },
    { name: 'Sign the church marriage register', date: '2027-01-30', done: false },
    { name: 'Register with the local body', date: '2027-02-15', done: false, note: 'Check the deadline and documents with the registrar' },
  ],
  documents: [
    { name: 'Baptism certificate · Thomas', uploaded: true }, { name: 'Baptism certificate · Helena', uploaded: false },
    { name: 'Pre-marriage course certificate', uploaded: false }, { name: 'Age and address proof · both', uploaded: true },
    { name: 'Passport photos (4 each)', uploaded: false },
  ],
  witnesses: ['Jerin Varghese', 'Rhea Mathew'],
};

// Forever Challenge: 3 mandatory rules for everyone (not editable) + the user's own (editable).
const addDays = (iso: string, n: number) => { const [y, m, d] = iso.split('-').map(Number); const x = new Date(y, m - 1, d + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const RULES: T.ChallengeRule[] = [
  { id: 'walk', label: '30 min walk', detail: 'Every day · mandatory', kind: 'check', mandatory: true },
  { id: 'sleep', label: 'Sleep by 11 PM', detail: 'Every day · mandatory', kind: 'check', mandatory: true },
  { id: 'water', label: 'Water', detail: '2.5 L · mandatory', kind: 'water', mandatory: true },
  { id: 'r1', label: 'Workout', detail: '45 min · gym', kind: 'check', mandatory: false },
  { id: 'r2', label: 'Diet plan followed', detail: 'No refined sugar', kind: 'check', mandatory: false },
  { id: 'r3', label: 'No alcohol', detail: '', kind: 'check', mandatory: false },
  { id: 'r4', label: 'Read 10 pages', detail: 'Atomic Habits', kind: 'check', mandatory: false },
];
const START = '2026-11-21', LENGTH = 60, TODAY_INDEX = 17;
const allDone = (skip: string[] = []) => Object.fromEntries(RULES.filter(r => r.kind === 'check').map(r => [r.id, !skip.includes(r.id)]));
const log: T.DayLog[] = Array.from({ length: LENGTH }, (_, i): T.DayLog => {
  const date = addDays(START, i);
  if (i < TODAY_INDEX) {
    if (i === 9) return { date, done: allDone(['walk', 'r1', 'r4']), waterMl: 1500, status: 'grace', note: 'Fever, rested' };
    if (i === 5 || i === 13) return { date, done: allDone(['r1']), waterMl: 2500, status: 'partial', note: i === 5 ? 'Late office night, skipped the gym' : 'Travelled to Kochi' };
    return { date, done: allDone(), waterMl: 2500 + (i % 3) * 250, status: 'done' };
  }
  if (i === TODAY_INDEX) return { date, done: { walk: true, sleep: false, r1: true, r2: true, r3: true, r4: false }, waterMl: 1750, status: 'today' };
  return { date, done: {} as Record<string, boolean>, waterMl: 0, status: 'future' };
});
export const challenge: T.Challenge = {
  owner: 'thomas', name: 'Forever 60', day: TODAY_INDEX + 1, length: LENGTH, startDate: START, endDate: addDays(START, LENGTH - 1), mode: 'Flexible',
  modeHelp: { Flexible: 'Miss a day and simply carry on. No restarts.', Steady: '3 grace days, then the streak resets.', Hard: 'Miss any rule and the challenge restarts.' },
  graceLeft: 3, rules: RULES, waterTargetMl: 2500, log,
  weeklyPhotos: Array.from({ length: 9 }, (_, i) => ({ week: i + 1, date: addDays(START, i * 7), uploaded: i < 2 })),
  streak: 4, best: 9, restarts: 0,
  weightKg: [{ day: 1, kg: 81.4 }, { day: 4, kg: 81.0 }, { day: 7, kg: 80.3 }, { day: 10, kg: 79.9 }, { day: 14, kg: 79.4 }, { day: 18, kg: 78.9 }],
  partnerSummary: { member: 'helena', done: 6, total: 6 },
};

export const grooming = {
  routines: [
    { id: 'gr1', title: 'Facial', when: '10 days before the wedding (20 Jan)', owner: 'helena', visibility: 'visible' },
    { id: 'gr2', title: 'Hair spa', when: 'Weekly until the wedding', owner: 'helena', visibility: 'private' },
    { id: 'gr3', title: 'Beard trim and shaping', when: '2 days before (28 Jan)', owner: 'thomas', visibility: 'visible' },
    { id: 'gr4', title: 'Manicure & pedicure', when: '3 days before (27 Jan)', owner: 'thomas', visibility: 'private' },
  ] as T.GroomingRoutine[],
  appointments: [
    { id: 'ap1', title: 'Dermatologist', date: '2026-12-14', time: '11:30 AM', place: 'Skin clinic, Kochi', owner: 'thomas', visibility: 'private' },
    { id: 'ap2', title: 'Makeup trial', date: '2027-01-16', time: '10:00 AM', place: 'Studio, Alappuzha', owner: 'helena', visibility: 'visible' },
    { id: 'ap3', title: 'Salon · haircut', date: '2027-01-27', time: '5:00 PM', place: 'Salon, Alappuzha', owner: 'thomas', visibility: 'visible' },
  ] as T.Appointment[],
  outfits: [
    { id: 'of1', functionId: 'madhuram', owner: 'thomas', outfit: 'Cream kurta with kasavu mundu', accessories: 'Gold-border stole', status: 'ready' },
    { id: 'of2', functionId: 'wedding', owner: 'thomas', outfit: 'Ivory three-piece suit', accessories: 'Gold tie, cufflinks, rosary', fitting: '2027-01-06', status: 'trial' },
    { id: 'of3', functionId: 'reception', owner: 'thomas', outfit: 'Navy blue suit', accessories: 'Pocket square', fitting: '2027-01-06', status: 'ordered' },
  ] as T.OutfitPlan[],
};

const hist = (pattern: string, endIso = '2026-12-08') => pattern.split('').map((c, i) => ({ date: addDays(endIso, i - pattern.length + 1), done: c === '1' }));
export const habits: T.Habit[] = [
  { id: 'h1', owner: 'thomas', title: 'Sleep by 11 PM', cadence: 'daily', startDate: '2026-11-21', visibility: 'private', streak: 3, history: hist('11011101111011') },
  { id: 'h2', owner: 'thomas', title: 'Read 10 pages', cadence: 'daily', startDate: '2026-11-21', visibility: 'visible', streak: 14, history: hist('11111111111111') },
  { id: 'h3', owner: 'thomas', title: 'Call Amma and Appa', cadence: 'weekly', startDate: '2026-10-01', visibility: 'visible', streak: 6, history: [{ date: '2026-11-08', done: true }, { date: '2026-11-15', done: true }, { date: '2026-11-22', done: true }, { date: '2026-11-29', done: true }, { date: '2026-12-06', done: true }] },
  { id: 'h4', owner: 'thomas', title: 'Review the budget together', cadence: 'monthly', startDate: '2026-08-01', visibility: 'visible', streak: 4, history: [{ date: '2026-09-01', done: true }, { date: '2026-10-01', done: true }, { date: '2026-11-01', done: true }, { date: '2026-12-01', done: true }] },
  { id: 'h5', owner: 'helena', title: 'Morning yoga', cadence: 'daily', startDate: '2026-11-25', visibility: 'visible', streak: 5, history: hist('01101111011111') },
  { id: 'h6', owner: 'helena', title: 'Journal before bed', cadence: 'daily', startDate: '2026-11-25', visibility: 'private', streak: 2, history: hist('11001011100111') },
];
export const goals: T.Goal[] = [
  { id: 'gl1', owner: 'thomas', title: 'Reach 76 kg', current: 78.9, target: 76, start: 81.4, unit: 'kg', visibility: 'private', startDate: '2026-11-21', targetDate: '2027-01-19', period: 'Nov 2026 – Jan 2027', milestones: [{ label: '80 kg', date: '2026-12-01', done: true }, { label: '78 kg', date: '2026-12-25', done: false }, { label: '76 kg', date: '2027-01-19', done: false }] },
  { id: 'gl2', owner: 'thomas', title: 'Learn the first dance', current: 3, target: 8, unit: 'sessions', visibility: 'visible', startDate: '2026-12-01', targetDate: '2027-01-25', period: 'Dec 2026 – Jan 2027', milestones: [] },
  { id: 'gl5', owner: 'helena', title: 'Swim twice a week', current: 6, target: 12, unit: 'sessions', visibility: 'visible', startDate: '2026-12-01', targetDate: '2027-01-25', period: 'Dec 2026 – Jan 2027', milestones: [] },
  { id: 'gl6', owner: 'helena', title: 'Write my vows', current: 0, target: 1, unit: 'draft', visibility: 'private', startDate: '2026-12-10', targetDate: '2027-01-20', period: 'By 20 Jan', milestones: [] },
  { id: 'gl3', owner: 'both', title: 'Save ₹5L for our home', current: 320000, target: 500000, unit: '₹', visibility: 'shared', startDate: '2026-06-01', targetDate: '2027-06-30', period: 'By June 2027', milestones: [{ label: '₹1L', date: '2026-08-01', done: true }, { label: '₹3L', date: '2026-11-01', done: true }, { label: '₹5L', date: '2027-06-30', done: false }] },
  { id: 'gl4', owner: 'both', title: 'Finish the pre-marriage course', current: 0, target: 2, unit: 'days', visibility: 'shared', startDate: '2026-12-12', targetDate: '2026-12-13', period: 'This week', milestones: [] },
];
export const journal: T.JournalEntry[] = [
  { id: 'j1', owner: 'thomas', date: '2026-12-07', text: "Appa wants to add forty more people from the old Kottayam side and I said no before I'd even heard him out. Helena handled it better: she asked who actually mattered to him, and it was really six families. Note to self: listen first." },
  { id: 'j2', owner: 'thomas', date: '2026-12-03', text: 'Day 13 of the challenge. Walked along the beach road in the rain. Felt ridiculous and great.' },
];

export const shoppingStages: { id: T.ShoppingStage; label: string; help: string }[] = [
  { id: 'idea', label: 'Ideas', help: 'Saved, not bought' },
  { id: 'ordered', label: 'Ordered', help: 'Paid or booked; waiting' },
  { id: 'trial', label: 'Trial', help: 'First fitting or trial' },
  { id: 'alteration', label: 'Alteration', help: 'Back with the tailor' },
  { id: 'ready', label: 'Bought / ready', help: 'Collected and done' },
];
export const shopping: T.ShoppingItem[] = [
  { id: 's1', title: 'Wedding gown', list: 'Outfits', forMember: 'helena', functionId: 'wedding', price: 85000, stage: 'trial', store: 'Bridal studio, MG Road, Kochi', tint: '#F4EFE6', trialDate: '2026-12-15', hiddenFrom: 'thomas' },
  { id: 's2', title: 'Manthrakodi saree', list: 'Church & ceremony', forMember: 'helena', functionId: 'wedding', price: 32000, stage: 'idea', store: 'Kasavu weavers, Balaramapuram', tint: '#F3E6C8' },
  { id: 's3', title: 'Ivory three-piece suit', list: 'Outfits', forMember: 'thomas', functionId: 'wedding', price: 28000, stage: 'alteration', store: 'Tailor, Broadway, Kochi', tint: '#EFE8DA', receipt: { name: 'suit-advance.jpg', amount: 10000 }, pickupDate: '2027-01-20' },
  { id: 's4', title: 'Navy reception suit (rental)', list: 'Outfits', forMember: 'thomas', functionId: 'reception', price: 6500, stage: 'ordered', store: 'Suit rentals, Kochi', tint: '#22324A', rental: { pickup: '2027-01-28', return: '2027-02-01', deposit: 5000 }, receipt: { name: 'rental-booking.pdf', amount: 6500 } },
  { id: 's5', title: 'Minnu (gold, with chain)', list: 'Jewellery', forMember: 'helena', functionId: 'wedding', price: 45000, stage: 'ordered', store: 'Jeweller, Alappuzha', tint: '#D8C08A', pickupDate: '2027-01-10' },
  { id: 's6', title: 'Wedding rings (pair)', list: 'Jewellery', forMember: 'both', functionId: 'wedding', price: 38000, stage: 'ready', store: 'Jeweller, Alappuzha', tint: '#C9A15B', receipt: { name: 'rings-invoice.pdf', amount: 38000 } },
  { id: 's7', title: 'Engraved watch for Helena', list: 'Gifts', forMember: 'helena', price: 22000, stage: 'ordered', hiddenFrom: 'helena', tint: '#C9C3BA' },
  { id: 's8', title: 'Wedding cake toppers', list: 'Church & ceremony', forMember: 'both', functionId: 'reception', price: 2500, stage: 'idea', tint: '#E8C7D2' },
  { id: 's9', title: 'Return gifts: rosaries in boxes (300)', list: 'Return gifts', forMember: 'Guests', functionId: 'reception', price: 36000, stage: 'idea', tint: '#7A8B6F' },
];
export const boards: T.Board[] = [
  { id: 'b1', title: 'Church decor', functionId: 'wedding', owner: 'both', images: [
    { id: 'm1', caption: 'White lilies on the pew ends', tint: '#F4F1EA', ratio: 1.3, reactions: { thomas: 'heart', helena: 'heart' } },
    { id: 'm2', caption: 'Arch of baby’s breath at the altar', tint: '#E9E4DA', ratio: 0.8, reactions: { thomas: 'maybe', helena: 'heart' } },
    { id: 'm3', caption: 'Candles along the aisle', tint: '#C9A15B', ratio: 1.1, reactions: { helena: 'heart' } },
    { id: 'm4', caption: 'Gold-border runner (kasavu)', tint: '#F3E6C8', ratio: 1.4, reactions: { thomas: 'heart', helena: 'maybe' } },
    { id: 'm5', caption: 'Coconut-leaf welcome arch', tint: '#7A8B6F', ratio: 0.9, reactions: {} },
  ] },
  { id: 'b2', title: 'Reception stage', functionId: 'reception', owner: 'both', images: [
    { id: 'n1', caption: 'Pastel floral backdrop', tint: '#E8C7D2', ratio: 0.75, reactions: { thomas: 'heart', helena: 'heart' } },
    { id: 'n2', caption: 'Three-tier white cake', tint: '#F7F3EC', ratio: 1.2, reactions: { thomas: 'heart' } },
    { id: 'n3', caption: 'Fairy-light canopy', tint: '#2E2A26', ratio: 1, reactions: { helena: 'maybe' } },
  ] },
  { id: 'b3', title: 'Bridal look', functionId: 'wedding', owner: 'helena', images: [
    { id: 'j1', caption: 'Lace veil, cathedral length', tint: '#F4F1EA', ratio: 1, reactions: { helena: 'heart' } },
    { id: 'j2', caption: 'Minnu designs', tint: '#D8C08A', ratio: 1.3, reactions: { helena: 'heart' } },
  ] },
  { id: 'b4', title: 'Gown reveal', owner: 'helena', hiddenFrom: 'thomas', hiddenUntil: '2027-01-30', images: [] },
];

export const memories: T.Memory[] = [
  { id: 'mm1', date: 'Mar 2022', place: 'Kochi', title: 'First met', story: 'A friend’s birthday at Fort Kochi. Thomas spilled coffee on Helena’s notebook and offered to buy a new one.', tint: '#EFE4D8' },
  { id: 'mm2', date: 'Apr 2022', place: 'Marine Drive', title: 'First date', story: 'A long walk on Marine Drive, then sulaimani and pazham pori at sunset.', tint: '#E6EBE1' },
  { id: 'mm3', date: 'Feb 2026', place: 'Alappuzha', title: 'The proposal', story: 'A houseboat on the backwaters at dusk. Helena said yes before Thomas finished the sentence.', tint: '#F3E7CC' },
  { id: 'mm4', date: '16 Aug 2026', place: 'Poonthoppu', title: 'Engagement', story: 'Manasammatham at St. Francis Assisi Church, both families, and a very long lunch.', tint: '#EDE3EC' },
];
export const onThisDay = { year: 2023, text: 'Your first trip together, to Munnar. Helena got lost looking for the tea museum.' };

const options = (id: string, ...labels: string[]) => labels.map((label, i) => ({ id: `${id}-${i + 1}`, label }));
export const decisions: T.Decision[] = [
  { id: 'dc5', question: 'Who photographs the wedding?', options: options('dc5', 'Lumière Studio', 'Backwater Frames'), chosenOptionId: null, deciders: ['thomas', 'helena'], date: null, reason: '', link: { type: 'budgetCategory', id: 'c4' } },
  { id: 'dc1', question: 'Where do we hold the wedding Mass?', options: options('dc1', "Helena's parish (St. Francis Assisi, Poonthoppu)", "Thomas's home parish"), chosenOptionId: 'dc1-1', deciders: ['thomas', 'helena'], date: '2026-06-01', reason: "Tradition is the bride's parish, and the auditorium is next door.", link: { type: 'vendor', id: 'v1' } },
  { id: 'dc2', question: 'Which caterer?', options: options('dc2', 'Grace Caterers', 'Royal Feast Kochi'), chosenOptionId: 'dc2-1', deciders: ['helena'], date: '2026-10-11', reason: '₹1L cheaper and the fish curry was better at tasting.', link: { type: 'vendor', id: 'v3' } },
  { id: 'dc3', question: 'Guest cut-off for the reception', options: options('dc3', '450', '600', '800'), chosenOptionId: 'dc3-2', deciders: ['thomas', 'helena'], date: '2026-11-20', reason: "Appa's six families added; no plus-ones for colleagues.", link: null },
  { id: 'dc4', question: 'Reception lunch style', options: options('dc4', 'Sit-down sadya', 'Buffet with biryani', 'Both'), chosenOptionId: 'dc4-3', deciders: ['thomas', 'helena'], date: '2026-11-28', reason: 'Elders prefer the sadya; younger guests want biryani.', link: { type: 'function', id: 'reception' } },
];

export const trip: T.Trip = {
  destination: 'Not decided yet', decided: false, from: '2027-02-03', to: '2027-02-10', budget: 200000, booked: 0,
  days: [
    { id: 'td1', date: '2027-02-03', title: 'Travel day', items: ['Leave after the thanksgiving Mass on Sunday? Check with family'] },
  ],
  research: [
    { id: 'rs1', title: 'Bali (Ubud + Uluwatu)', kind: 'destination', link: 'https://www.indonesia.travel', notes: 'Visa on arrival; ~₹1.8L for 7 nights', price: 180000, status: 'shortlisted', votes: { thomas: 'up', helena: 'up' } },
    { id: 'rs2', title: 'Maldives (one island resort)', kind: 'destination', notes: 'Over budget unless 4 nights', price: 260000, status: 'idea', votes: { helena: 'up' } },
    { id: 'rs3', title: 'Meghalaya + Kaziranga', kind: 'destination', notes: 'No visa; cooler in February', price: 120000, status: 'idea', votes: { thomas: 'up' } },
    { id: 'rs4', title: 'Treehouse stay, Ubud', kind: 'stay', link: 'https://www.booking.com', notes: 'Free cancellation till 20 Jan', price: 42000, status: 'shortlisted', votes: { helena: 'up' } },
    { id: 'rs5', title: 'Snorkelling day at Nusa Penida', kind: 'activity', notes: 'Book locally', price: 9000, status: 'idea', votes: {} },
  ],
  packing: {
    mine: [{ item: 'Swimwear', packed: false }, { item: 'Linen shirts', packed: false }, { item: 'Sunscreen', packed: false }],
    partner: [{ item: 'Beach dresses', packed: false }, { item: 'Sun hat', packed: false }],
    shared: [{ item: 'Adapters', packed: false }, { item: 'First-aid kit', packed: false }],
  },
  documents: [{ name: 'Passports (check expiry)', done: true }, { name: 'Marriage certificate copy (for hotels abroad)', done: false }, { name: 'Travel insurance', done: false }],
};

export const notifications: T.Notification[] = [
  { id: 'n1', by: 'amma', text: "Confirmed 12 guests on the bride's side", ago: '12 min ago', read: false },
  { id: 'n2', by: 'helena', text: 'Added a quote from Lumière Studio (₹70,000)', ago: '1 h ago', read: false },
  { id: 'n3', by: 'jerin', text: "Completed 'Shortlist the brass band'", ago: 'Yesterday', read: true },
];
export const activity: T.Activity[] = [
  { by: 'amma', text: "confirmed 12 guests on the bride's side", ago: '2h ago' },
  { by: 'helena', text: 'added a quote from Lumière Studio', ago: '5h ago' },
  { by: 'jerin', text: "completed 'Shortlist the brass band'", ago: 'Yesterday' },
  { by: 'thomas', text: "added 'Confirm the choir for the Nuptial Mass'", ago: 'Yesterday', via: 'Claude Desktop' },
  { by: 'thomas', text: 'logged ₹10,200 for November PT', ago: 'Yesterday' },
];
/** The viewer's connected MCP clients (#20). */
export const connections: T.Connection[] = [
  { id: 'cn1', clientName: 'Claude Desktop', scopes: ['workspace:read', 'workspace:write', 'myspace', 'files:write'], connectedAt: '2026-12-03T19:20:00+05:30', lastUsedAt: '2026-12-16T21:05:00+05:30' },
];
/** A Partner's email alerts (#64), as the API gives them before anything is saved. */
const freshAlerts = (email: string): T.Alerts => ({
  available: true, email, enabled: false, kinds: ['task', 'vendor_payment', 'function', 'shopping'],
  days: { task: [7, 1], vendor_payment: [14, 7, 1], function: [7, 1], shopping: [7, 1] }, items: [], toSelf: true, recipients: [],
});
/** Each Partner has their own; the API gives only the caller's. */
export const alerts = {
  thomas: { ...freshAlerts('thomas@example.com'), recipients: [
    { id: 'ar1', name: 'Amma', email: 'amma@example.com', state: 'receiving', paused: false, confirmBy: null },
    { id: 'ar2', name: 'Jerin', email: 'jerin@example.com', state: 'waiting', paused: false, confirmBy: '2026-12-23T19:20:00+05:30' },
  ] } as T.Alerts,
  helena: freshAlerts('helena@example.com'),
};
export const presence = { member: 'helena' as T.MemberId, module: 'Budget' };
export const insights: T.Insight[] = [
  { scope: 'events', severity: 'warn', text: 'Baptism certificates are overdue, and the banns need them before 10 Jan.' },
  { scope: 'events', severity: 'warn', text: 'The reception has no cake vendor booked yet.' },
  { scope: 'budget', severity: 'warn', text: 'Body & Grooming is fully allotted and 56% spent.' },
  { scope: 'budget', severity: 'info', text: 'Marriage Food has a ₹4,50,000 budget but no items yet.' },
  { scope: 'guests', severity: 'info', text: "170 guests are still pending; 72 on the bride's side." },
];
export const readiness = { overall: 44, change: 5, modules: [
  { label: 'Church & paperwork', pct: 35 }, { label: 'Venue & vendors', pct: 70 }, { label: 'Guests', pct: 62 }, { label: 'Outfits', pct: 40 },
] };

export const ai: T.AISuggestion[] = [
  { prompt: "What's left before the wedding Mass?", answer: "11 open tasks for the Mass; 2 are overdue (baptism certificates, decor advance). Three aren't in your plan yet, so I've drafted them and split them by who's carrying less this week.",
    tasks: [{ title: 'Print the Mass booklet with hymns and readings', owner: 'thomas', due: '2027-01-20' }, { title: 'Confirm the choir rehearsal slot', owner: 'helena', due: '2027-01-22' }, { title: 'Arrange ushers for both aisles', owner: 'jerin', due: '2027-01-25' }],
    draft: { to: 'Lumière Studio', channel: 'WhatsApp', body: "Hi Rohan, thank you for the quote. We'd love to work with you for 29–30 Jan 2027 in Poonthoppu. Could you hold these dates until 20 Dec while we confirm the album size? — Thomas & Helena" } },
  { prompt: "Who hasn't RSVP'd for the reception?", answer: "170 guests are still pending: 72 on Helena's side, 78 on Thomas's, 20 friends. Helena's mother is following up on her side. Want me to draft a WhatsApp reminder for the other 98?" },
  { prompt: 'What paperwork does the church need?', answer: "From your checklist: baptism certificates from both parishes, the pre-marriage course certificate, banns read on three Sundays, and a letter of freedom from Thomas's parish. Your parish office has the final list, so confirm with them." },
];

export const homeSpace: T.HomeSpace = {
  month: 'June 2027', householdBudget: 120000, spentThisMonth: 74300,
  bills: [{ name: 'Electricity · KSEB', amount: 2240, due: '2027-06-20', auto: false }, { name: 'Broadband', amount: 1179, due: '2027-06-25', auto: true }, { name: 'Health insurance', amount: 28500, due: '2027-07-03', auto: false }],
  savings: [{ title: 'Save ₹5L for our home', current: 320000, target: 500000 }, { title: 'Emergency fund · 6 months', current: 210000, target: 450000 }, { title: 'First anniversary trip', current: 40000, target: 150000 }],
  dates: [{ title: "Helena's mother's birthday", date: '2027-06-22', who: 'Family' }, { title: "Jerin's birthday", date: '2027-08-09', who: 'Cousin' }, { title: 'First anniversary', date: '2028-01-30', who: 'Both' }],
  setup: [{ item: 'Joint bank account', done: true }, { item: 'Update address on Aadhaar', done: true }, { item: 'Marriage certificate copies (×5)', done: false }, { item: 'Add Helena as insurance nominee', done: false }, { item: 'Buy a sofa (shortlist of 3)', done: false }],
};
