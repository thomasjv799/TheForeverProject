// Mock data shared by every UI variant. Same shapes the real API will return (see docs/API.md).
// Joel & Tara: a Kerala Christian wedding in Mayilkara, an invented town.
// Viewer is Joel unless a screen says otherwise. "Today" is fixed so date maths match the designs;
// live countdowns should use workspace.weddingDateTime against the real clock.
// The couple, their families, the parish, the places and the vendors are all invented.
import type * as T from './types';

export const workspace: T.Workspace = {
  couple: ['joel', 'tara'],
  weddingDate: '2027-02-13',
  weddingTime: '11:00',
  weddingDateTime: '2027-02-13T11:00:00+05:30',
  weddingFunctionId: 'wedding',
  place: 'Mayilkara, Kerala',
  today: '2026-12-08',
  tagline: 'Everything before forever.',
  tradition: 'Kerala Christian',
};

export const me: T.MemberId = 'joel';
export const partner: T.MemberId = 'tara';

export const members: T.Member[] = [
  { id: 'joel', name: 'Joel Maruthodi', short: 'Joel', initials: 'J', color: '#2F6F73', role: 'owner', scope: 'Everything in Our space', weddingSide: 'groom' },
  { id: 'tara', name: 'Tara Ilanjimel', short: 'Tara', initials: 'T', color: '#7B4B7A', role: 'owner', scope: 'Everything in Our space', weddingSide: 'bride' },
  { id: 'susan', name: "Tara's mother", short: 'Susan', initials: 'S', color: '#8A6A2E', role: 'family_coordinator', scope: "Bride's side guests and contribution" },
  { id: 'nevin', name: 'Nevin', short: 'Nevin', initials: 'N', color: '#55654B', role: 'helper', scope: "Joel's cousin · Reception tasks only" },
];

export const palette = {
  ivory: '#FBF8F3', ink: '#1F1D1A', rose: '#B5584A', sage: '#7A8B6F', gold: '#C9A15B', kasavu: '#B08D57',
  joel: '#2F6F73', tara: '#7B4B7A', charcoal: '#171513',
};

export const functions: T.WeddingFunction[] = [
  { id: 'engagement', name: 'Engagement', subtitle: 'Manasammatham', date: '2026-09-05', time: '10:30 AM', venue: 'St. Eulalia Church, Mayilkara', color: '#C9A15B', dressCode: 'Festive', swatches: ['#C9A15B', '#FBF8F3', '#7A8B6F'], invited: 150, confirmed: 150, readiness: 100, status: 'done', guestEvent: true },
  { id: 'course', name: 'Pre-marriage course', subtitle: 'Parish marriage preparation', date: '2026-12-12', time: '9:00 AM', venue: 'Diocesan pastoral centre, Mayilkara', color: '#7A8B6F', dressCode: '—', swatches: ['#7A8B6F', '#E7EFE1', '#FBF8F3'], invited: 2, confirmed: 2, readiness: 60, status: 'upcoming', guestEvent: false },
  { id: 'banns', name: 'Marriage banns', subtitle: 'Read on three Sundays · 24, 31 Jan, 7 Feb', date: '2027-01-24', time: 'Sunday Mass', venue: 'Both parishes', color: '#8C7B6B', dressCode: '—', swatches: ['#8C7B6B', '#EDE6DC', '#FBF8F3'], invited: 0, confirmed: 0, readiness: 40, status: 'upcoming', guestEvent: false },
  { id: 'madhuram', name: 'Madhuram Vaikkal', subtitle: 'Sweet-giving, the evening before', date: '2027-02-12', time: '6:30 PM', venue: "Bride's home, Mayilkara", color: '#C77B5A', dressCode: 'Cream & gold', swatches: ['#F3E6C8', '#C9A15B', '#C77B5A'], invited: 120, confirmed: 82, readiness: 35, status: 'upcoming', guestEvent: true },
  { id: 'wedding', name: 'Holy Matrimony', subtitle: 'Wedding Mass', date: '2027-02-13', time: '11:00 AM', venue: 'St. Eulalia Church, Mayilkara', color: '#B08D57', dressCode: 'White, ivory & kasavu gold', swatches: ['#FFFFFF', '#F3E6C8', '#B08D57'], invited: 600, confirmed: 384, readiness: 52, status: 'upcoming', guestEvent: true },
  { id: 'reception', name: 'Reception', subtitle: 'Lunch at Nila Auditorium', date: '2027-02-13', time: '1:00 PM', venue: 'Nila Auditorium, Mayilkara', color: '#2F6F73', dressCode: 'Pastels & suits', swatches: ['#C7D8E8', '#E8C7D2', '#2F6F73'], invited: 600, confirmed: 370, readiness: 38, status: 'upcoming', guestEvent: true },
];

export const calendar: T.CalendarEvent[] = [
  { id: 'e1', title: 'Meet the parish priest', date: '2026-12-10', time: '5:30 PM', place: 'Parish office, Mayilkara', who: ['joel', 'tara'] },
  { id: 'e2', title: 'Pre-marriage course (day 1)', date: '2026-12-12', time: '9:00 AM', place: 'Diocesan pastoral centre', who: ['joel', 'tara'], functionId: 'course' },
  { id: 'e3', title: 'Pre-marriage course (day 2)', date: '2026-12-13', time: '9:00 AM', place: 'Diocesan pastoral centre', who: ['joel', 'tara'], functionId: 'course' },
  { id: 'e4', title: 'Wedding gown first trial', date: '2026-12-15', time: '11:00 AM', place: 'Bridal studio, MG Road, Kochi', who: ['tara'] },
  { id: 'e5', title: 'Caterer tasting', date: '2026-12-19', time: '12:30 PM', place: 'Kayal Caterers, Mayilkara', who: ['joel', 'tara'] },
  { id: 'e6', title: 'Choir rehearsal: hymn list', date: '2026-12-27', time: '4:00 PM', place: 'St. Eulalia Church', who: ['tara'] },
  { id: 'e7', title: 'Suit fitting', date: '2027-01-20', time: '5:00 PM', place: 'Tailor, Broadway, Kochi', who: ['joel'] },
  { id: 'e8', title: 'Banns · 1st reading', date: '2027-01-24', time: 'Sunday Mass', place: 'Both parishes', who: ['joel', 'tara'], functionId: 'banns' },
  { id: 'e9', title: 'Banns · 2nd reading', date: '2027-01-31', time: 'Sunday Mass', place: 'Both parishes', who: ['joel', 'tara'], functionId: 'banns' },
  { id: 'e10', title: 'Banns · 3rd reading', date: '2027-02-07', time: 'Sunday Mass', place: 'Both parishes', who: ['joel', 'tara'], functionId: 'banns' },
  { id: 'e11', title: 'Makeup trial', date: '2027-01-29', time: '10:00 AM', place: 'Studio, Mayilkara', who: ['tara'] },
  { id: 'fn-madhuram', title: 'Madhuram Vaikkal', date: '2027-02-12', time: '6:30 PM', place: "Bride's home", who: ['joel', 'tara'], functionId: 'madhuram' },
  { id: 'fn-wedding', title: 'Holy Matrimony', date: '2027-02-13', time: '11:00 AM', place: 'St. Eulalia Church', who: ['joel', 'tara'], functionId: 'wedding' },
  { id: 'fn-reception', title: 'Reception', date: '2027-02-13', time: '1:00 PM', place: 'Nila Auditorium', who: ['joel', 'tara'], functionId: 'reception' },
];

const slots = (fn: string, list: Omit<T.RunSheetItem, 'id' | 'position'>[]): T.RunSheetItem[] => list.map((x, i) => ({ id: `rs-${fn}-${i + 1}`, position: 0, ...x }));
export const runSheets: Record<string, T.RunSheetItem[]> = {
  wedding: slots('wedding', [
    { time: '10:15 AM', segment: 'Guests seated', note: 'Ushers at both aisles; elders in the front pews', owner: 'nevin', status: 'confirmed' },
    { time: '10:50 AM', segment: 'Bridal entrance', note: 'Bride with her father; flower girls first', owner: 'Tara’s family', status: 'draft' },
    { time: '11:00 AM', segment: 'Holy Mass begins', note: 'Entrance hymn by the parish choir', owner: 'Parish priest', status: 'confirmed' },
    { time: '11:35 AM', segment: 'Exchange of vows and rings', note: 'Ring bearer: cousin Elsa', owner: 'joel', status: 'confirmed' },
    { time: '11:40 AM', segment: 'Minnu kettu and manthrakodi', note: 'Minnu tied by the groom; manthrakodi placed over the bride', owner: 'Both families', status: 'confirmed' },
    { time: '12:10 PM', segment: 'Signing the marriage register', note: 'Witnesses: Nevin and Diya', owner: 'Parish office', status: 'pending' },
    { time: '12:20 PM', segment: 'Family photos at the altar', note: 'Photographer has the family list', owner: 'Manjadi Studio', status: 'draft' },
  ]),
  reception: slots('reception', [
    { time: '1:00 PM', segment: 'Couple arrives at Nila Auditorium', note: 'Band plays the entry', owner: 'nevin', status: 'confirmed' },
    { time: '1:15 PM', segment: 'Cake cutting and toast', note: 'Three-tier cake; wine toast by Tara’s uncle', owner: 'Plum & Nutmeg Bakes', status: 'confirmed' },
    { time: '1:30 PM', segment: 'Wedding lunch (sadya-style + biryani)', note: '600 covers; veg counter for 80', owner: 'Kayal Caterers', status: 'confirmed' },
    { time: '2:30 PM', segment: 'Stage photos with families', note: 'Groups called by side', owner: 'Manjadi Studio', status: 'draft' },
    { time: '3:30 PM', segment: 'Send-off', note: 'Cars to the bride’s home', owner: 'Transport desk', status: 'pending' },
  ]),
};

const t = (id: string, title: string, owners: T.MemberId[], due: string, status: T.Task['status'], priority: T.Task['priority'], bucket: T.Task['bucket'], functionId?: string, module = 'Planning', extra: Partial<T.Task> = {}): T.Task => ({
  id, title, owners, due, status, priority, bucket, functionId, module, subtasks: [], comments: [], activity: [], visibility: 'shared', ...extra,
});

export const tasks: T.Task[] = [
  t('t1', 'Finalise reception lunch menu', ['joel', 'tara'], '2026-12-19', 'doing', 'high', '1-3 months', 'reception', 'Vendors', {
    description: 'Agree the final menu with Kayal Caterers after the tasting on the 19th. Confirm the veg counter (80) and no-beef counts from the guest list.',
    subtasks: [{ title: 'Shortlist starters', done: true }, { title: 'Share dietary counts (80 veg, 34 no beef)', done: true }, { title: 'Choose dessert (payasam or pudding)', done: false }, { title: 'Get revised quote in writing', done: false }],
    comments: [{ by: 'tara', text: '@Joel can we keep the palada payasam? Grandma asked twice.', ago: '2h' }, { by: 'joel', text: 'Yes, swapping it for the caramel pudding.', ago: '1h' }],
    activity: ['Tara moved this to Doing', 'Nevin was added as a watcher'],
  }),
  t('t2', 'Get baptism certificates from both parishes', ['joel', 'tara'], '2026-12-05', 'todo', 'high', '1-3 months', 'banns', 'Documents'),
  t('t3', 'Book the parish choir and organist', ['tara'], '2026-12-10', 'doing', 'high', '1-3 months', 'wedding', 'Vendors'),
  t('t4', 'Order the minnu and wedding rings', ['joel'], '2026-12-18', 'todo', 'high', '1-3 months', 'wedding', 'Shopping'),
  t('t5', "Finalise bride's side guest list v2", ['susan'], '2026-12-05', 'done', 'medium', '1-3 months', 'wedding', 'Guests', { completedAt: '2026-12-04T18:20:00+05:30' }),
  t('t6', 'Pay church decor advance', ['joel', 'tara'], '2026-12-07', 'todo', 'high', '1-3 months', 'wedding', 'Budget'),
  t('t7', 'Choose hymns and readings for the Mass', ['tara'], '2026-12-27', 'todo', 'medium', '1-3 months', 'wedding'),
  t('t8', 'Buy manthrakodi saree', ['joel'], '2026-12-20', 'todo', 'high', '1-3 months', 'wedding', 'Shopping'),
  t('t9', 'Choose invitation card design', ['joel', 'tara'], '2026-12-13', 'todo', 'medium', '1-3 months', undefined, 'Planning'),
  t('t10', 'Shortlist honeymoon options', ['joel'], '2026-12-14', 'todo', 'low', '1-3 months', undefined, 'Honeymoon'),
  t('t11', 'Order Madhuram Vaikkal sweets', ['tara'], '2027-01-29', 'todo', 'low', 'Final month', 'madhuram', 'Shopping'),
  t('t12', 'Reception suit trial', ['joel'], '2027-01-20', 'todo', 'low', '1-3 months', 'reception', 'Shopping'),
  t('t13', 'Brief ushers and the check-in desk', ['nevin'], '2027-02-08', 'todo', 'medium', 'Final month', 'reception', 'Logistics'),
  t('t14', 'Confirm Mass timings with the parish priest', ['joel'], '2026-12-10', 'todo', 'high', '1-3 months', 'wedding'),
  t('t15', 'Pack the wedding-day kit for church', ['tara'], '2027-02-12', 'todo', 'low', 'Wedding week', 'wedding'),
  t('t16', 'Hand over envelopes for the choir and altar servers', ['joel'], '2027-02-12', 'todo', 'medium', 'Wedding week', 'wedding', 'Budget'),
  t('t17', 'Book the church and auditorium', ['joel', 'tara'], '2026-06-01', 'done', 'high', '6+ months', 'wedding', 'Vendors', { completedAt: '2026-05-28T11:00:00+05:30' }),
  t('t18', 'Fix photographer shortlist', ['tara'], '2026-09-15', 'done', 'medium', '3-6 months', undefined, 'Vendors', { completedAt: '2026-09-12T20:45:00+05:30' }),
];

// Budget: the user's Sheets template, with invented lines and values.
let pid = 0;
const pay = (spent: number, note = '', sourceId: string | null = null): T.Payment => ({ id: 'p' + (++pid), spent, note, sourceId, custom: {} });
export const budgetCategories: T.BudgetCategory[] = [
  { id: 'c1', name: 'Engagement', budget: 160000, note: 'All settled', items: [
    { id: 'i1', name: 'Parish hall', amount: 22000, payments: [pay(22000, 'Half day, with chairs', 's-bride')] },
    { id: 'i2', name: 'Lunch for 150', amount: 108000, payments: [pay(45000, 'Advance', 's-bride'), pay(63000, 'Settled on the day', 's-bride')] },
    { id: 'i3', name: 'Stage flowers', amount: 16000, payments: [pay(16000, 'Jasmine and lilies', 's-couple')] },
  ] },
  { id: 'c2', name: 'Catering', budget: 540000, items: [] },
  { id: 'c3', name: 'Hall and flowers', budget: 330000, items: [
    { id: 'i6', name: 'Nila Auditorium', amount: 64000, payments: [pay(16000, 'Booking amount, balance in January', 's-groom')] },
    { id: 'i7', name: 'Church flowers', amount: 138000, payments: [] },
    { id: 'i14', name: 'Stage and lights', amount: 96000, payments: [pay(0, 'Quote valid till 31 December')] },
  ] },
  { id: 'c4', name: 'Photos and film', budget: 92000, items: [{ id: 'i8', name: 'Photographer', amount: 92000, payments: [] }] },
  { id: 'c5', name: 'Outfits and grooming', budget: 90000, ownerId: 'joel', items: [
    { id: 'i9', name: 'Wedding suit', amount: 36000, payments: [pay(12000, 'Cloth and advance', 's-joint'), pay(8000, 'After the first fitting', 's-joint')] },
    { id: 'i10', name: 'Reception suit rental', amount: 6500, payments: [pay(6500, 'Deposit is separate', 's-joint')] },
    { id: 'i11', name: 'Shoes and cufflinks', amount: 13500, payments: [pay(5400, 'Shoes bought', 's-joint')] },
    { id: 'i12', name: 'Barber and skincare', amount: 14000, payments: [pay(1250, 'October', 's-joint'), pay(2100, 'November', 's-joint'), pay(900, 'Sunscreen', 's-joint')] },
  ] },
  { id: 'c6', name: 'Bridal looks', budget: 125000, ownerId: 'tara', items: [
    { id: 'i13', name: 'Reception saree', amount: 46000, payments: [pay(20000, 'Advance to the weaver', 's-joint'), pay(26000, 'Collected', 's-bride')] },
    { id: 'i15', name: 'Jewellery', amount: 58000, payments: [pay(25000, 'Earrings and bangles', 's-bride')] },
    { id: 'i16', name: 'Makeup and hair', amount: 32000, payments: [pay(8000, 'Trial and booking', 's-joint')] },
  ] },
];
/** Targets (#35): ₹14.5L for the wedding; each plans a line of their own against a personal one. */
export const budgetTargets: T.BudgetTargets = { combined: 1450000, personal: { joel: 110000, tara: 140000 } };
export const budgetColumns: T.BudgetColumn[] = [
  { key: 'amount', label: 'Amount', visible: true, custom: false },
  { key: 'spent', label: 'Amount spent', visible: true, custom: false },
  { key: 'total', label: 'Total', visible: true, custom: false },
  { key: 'note', label: 'Notes', visible: true, custom: false },
  { key: 'source', label: 'Source', visible: true, custom: false },
];
export const sources: T.Source[] = [
  { id: 's-couple', name: 'Couple', side: null }, { id: 's-bride', name: "Bride's family", side: 'bride' },
  { id: 's-groom', name: "Groom's family", side: 'groom' }, { id: 's-joint', name: 'Joint account', side: null },
];
export const contributions: T.Contribution[] = [
  { id: 'k1', sourceId: 's-couple', amount: 640000 }, { id: 'k2', sourceId: 's-bride', amount: 380000 }, { id: 'k3', sourceId: 's-groom', amount: 317000 },
];
export const upcomingPayments: T.UpcomingPayment[] = [
  { id: 'u1', vendor: 'Thulasi Church Flowers', instalment: 'Advance', amount: 46000, due: '2026-12-07' },
  { id: 'u2', vendor: 'Kayal Caterers', instalment: 'Advance 1 of 2', amount: 130000, due: '2026-12-19' },
  { id: 'u3', vendor: 'Manjadi Studio', instalment: 'Booking amount', amount: 23000, due: '2026-12-22' },
  { id: 'u4', vendor: 'Nila Auditorium', instalment: 'Balance', amount: 48000, due: '2027-01-29' },
];

const R = (m: T.RSVP, w: T.RSVP, r: T.RSVP) => ({ madhuram: m, wedding: w, reception: r });
const local = { needed: false } as const;
const noPickup = { needed: false } as const;
export const guests: T.Guest[] = [
  { id: 'g1', name: 'Eliamma Karott', household: 'Karott (Grandma)', headcount: 3, side: 'bride', relation: 'Grandmother', parish: 'St. Eulalia, Mayilkara', city: 'Mayilkara', tags: ['VIP', 'Elder'], diet: 'Non-veg', phone: '+91 90000 11xxx', rsvp: R('yes', 'yes', 'yes'), accommodation: local, pickup: { needed: true, mode: 'car', date: '2027-02-13', time: '10:00 AM', at: 'Home, Mayilkara' }, notes: 'Needs a front pew and a wheelchair at the auditorium' },
  { id: 'g2', name: 'Vivek & Sherin Manoor', household: 'Manoor', headcount: 4, side: 'bride', relation: 'Cousin', city: 'Dubai', tags: ['Kids'], diet: 'Non-veg', phone: '+971 50 12xxx', rsvp: R('yes', 'yes', 'pending'), accommodation: { needed: true, hotelId: 'H1', room: '201', nights: '11–14 Feb' }, pickup: { needed: true, mode: 'flight', number: 'EK 530', date: '2027-02-11', time: '3:10 AM', at: 'Kochi airport (COK)' } },
  { id: 'g3', name: 'Fr. Tobias Nellimala', household: 'Parish', headcount: 1, side: 'groom', relation: "Joel's parish priest", parish: "Joel's home parish", city: 'Kochi', tags: ['VIP', 'Clergy'], diet: 'Non-veg', phone: '+91 90000 13xxx', rsvp: R('no', 'yes', 'yes'), accommodation: local, pickup: noPickup, notes: 'Concelebrating the Mass' },
  { id: 'g4', name: 'Meghna Shetty', household: 'Shetty', headcount: 1, side: 'friends', relation: 'College friend', city: 'Bengaluru', tags: [], diet: 'Vegan', phone: '+91 90000 14xxx', rsvp: R('pending', 'yes', 'yes'), accommodation: { needed: true, hotelId: 'H1', room: '203', nights: '12–14 Feb' }, pickup: { needed: true, mode: 'train', number: 'Night Mail', date: '2027-02-12', time: '6:40 AM', at: 'Mayilkara station' } },
  { id: 'g5', name: 'Rosakutty Illickal', household: 'Illickal', headcount: 2, side: 'bride', relation: 'Aunt', city: 'Mayilkara', tags: ['Elder'], diet: 'No beef', phone: '+91 90000 15xxx', rsvp: R('yes', 'yes', 'yes'), accommodation: local, pickup: noPickup },
  { id: 'g6', name: 'Nevin Maruthodi', household: 'Maruthodi (Kochi)', headcount: 1, side: 'groom', relation: 'Cousin', city: 'Kochi', tags: ['Helper'], diet: 'Non-veg', phone: '+91 90000 16xxx', rsvp: R('yes', 'yes', 'yes'), accommodation: local, pickup: noPickup },
  { id: 'g7', name: 'Dr. Mathai Perumbara', household: 'Perumbara', headcount: 2, side: 'bride', relation: 'Family friend', city: 'Palakkad', tags: ['VIP'], diet: 'Non-veg', phone: '+91 90000 17xxx', rsvp: R('pending', 'yes', 'yes'), accommodation: { needed: true, hotelId: 'H2', room: '11', nights: '12–13 Feb' }, pickup: { needed: false } },
  { id: 'g8', name: 'Kavya & Nikhil Bhat', household: 'Bhat', headcount: 2, side: 'friends', relation: 'Friends from work', city: 'Pune', tags: [], diet: 'Veg', phone: '+91 90000 18xxx', rsvp: R('maybe', 'yes', 'pending'), accommodation: { needed: true }, pickup: { needed: true, mode: 'flight', number: '6E 6713', date: '2027-02-12', time: '4:20 PM', at: 'Kochi airport (COK)' } },
  { id: 'g9', name: 'Ebin & Merlin Kadavan', household: 'Kadavan', headcount: 2, side: 'groom', relation: 'Cousin', city: 'Thrissur', tags: [], diet: 'Non-veg', phone: '+91 90000 19xxx', rsvp: R('no', 'yes', 'yes'), accommodation: local, pickup: noPickup },
  { id: 'g10', name: 'Lissy Pallam', household: 'Pallam', headcount: 3, side: 'groom', relation: "Joel's godmother", city: 'Chennai', tags: ['Elder'], diet: 'No pork', phone: '+91 90000 20xxx', rsvp: R('pending', 'yes', 'yes'), accommodation: { needed: true }, pickup: { needed: true, mode: 'train', number: 'Coast Mail', date: '2027-02-12', time: '9:50 AM', at: 'Mayilkara station' } },
  { id: 'g11', name: 'Sneha Menon', household: 'Menon', headcount: 1, side: 'friends', relation: "Tara's colleague", city: 'Kochi', tags: [], diet: 'Veg', phone: '+91 90000 21xxx', rsvp: R('no', 'pending', 'yes'), accommodation: local, pickup: noPickup },
  { id: 'g12', name: 'Maruthodi family', household: 'Maruthodi', headcount: 4, side: 'groom', relation: 'Uncle', city: 'Mayilkara', tags: ['Elder', 'Kids'], diet: 'Non-veg', phone: '+91 90000 22xxx', rsvp: R('yes', 'yes', 'yes'), accommodation: local, pickup: noPickup },
];
export const guestSummary = { invited: 600, confirmed: 384, declined: 46, pending: 170, bySide: { bride: 290, groom: 250, friends: 60 }, outOfTown: 74 };

export const hotels: T.Hotel[] = [
  { id: 'H1', name: 'Kingfisher Residency, Mayilkara', totalRooms: 20, distance: '15 min from church', rooms: ['201', '202', '203', '204', '205', '206', '207', '208'] },
  { id: 'H2', name: 'Palm Lane Homestay', totalRooms: 6, distance: '5 min from church', rooms: ['11', '12', '14', '15'] },
];
export const transport: T.Transport[] = [
  { guestId: 'g1', car: 'Innova', driver: 'Ratheesh', status: 'assigned' },
  { guestId: 'g2', car: 'Innova', driver: 'Unni', status: 'assigned' },
  { guestId: 'g4', car: 'Dzire', driver: 'Prasad', status: 'assigned' },
  { guestId: 'g8', car: '', driver: '', status: 'unassigned' },
  { guestId: 'g10', car: '', driver: '', status: 'unassigned' },
];

export const vendors: T.Vendor[] = [
  { id: 'v1', category: 'Church', name: 'St. Eulalia Church', status: 'booked', quote: 12000, paid: 12000, rating: 5, contact: 'Parish office', functions: ['wedding'], nextStep: 'Confirm Mass timings · 10 Dec' },
  { id: 'v2', category: 'Venue', name: 'Nila Auditorium', status: 'booked', quote: 64000, paid: 16000, rating: 5, contact: 'Hall office', functions: ['reception'], nextStep: 'Balance due 29 Jan' },
  { id: 'v3', category: 'Catering', name: 'Kayal Caterers', status: 'booked', quote: 510000, paid: 0, rating: 4, contact: 'Kitchen office', phone: '+91 90000 23xxx', functions: ['madhuram', 'reception'], nextStep: 'Tasting · Sat 19 Dec' },
  { id: 'v4', category: 'Church decor', name: 'Thulasi Church Flowers', status: 'booked', quote: 138000, paid: 0, rating: 4, functions: ['wedding'], nextStep: 'Advance overdue' },
  { id: 'v5', category: 'Photography', name: 'Manjadi Studio', status: 'quote', quote: 92000, rating: 5, contact: 'Dev', phone: '+91 90000 24xxx', instagram: '@manjadistudio', functions: ['madhuram', 'wedding', 'reception'], nextStep: 'Decide by 20 Dec', inclusions: 'Madhuram, Mass and reception; candid + traditional', deliverables: '500 edited photos, 1 album, 6-min film' },
  { id: 'v6', category: 'Photography', name: 'Neerola Films', status: 'quote', quote: 115000, rating: 4, instagram: '@neerolafilms', functions: [], nextStep: 'Over the ₹92,000 budget', inclusions: 'All events + pre-wedding shoot on the river', deliverables: '700 photos, 2 albums, 10-min film' },
  { id: 'v7', category: 'Music', name: 'Mayilkara Parish Choir', status: 'contacted', quote: 9000, rating: 5, functions: ['wedding'], nextStep: 'Send hymn list' },
  { id: 'v8', category: 'Cake', name: 'Plum & Nutmeg Bakes', status: 'researching', rating: 4, functions: ['reception'], nextStep: 'Ask for a 3-tier quote' },
  { id: 'v9', category: 'Music', name: 'Mayilkara Brass Band', status: 'researching', rating: 3, functions: ['reception'], nextStep: 'Watch videos' },
  { id: 'v10', category: 'Catering', name: 'Velvet Spoon Kochi', status: 'rejected', quote: 630000, rating: 2, functions: [], nextStep: 'Too expensive' },
];

export const documents: T.Doc[] = [
  { id: 'd1', folder: 'Contracts', name: 'Nila Auditorium booking.pdf', size: '640 KB', added: '2026-07-02', owner: 'joel', visibility: 'shared' },
  { id: 'd2', folder: 'Contracts', name: 'Kayal Caterers quote.pdf', size: '880 KB', added: '2026-10-11', owner: 'tara', visibility: 'shared' },
  { id: 'd3', folder: 'Church', name: 'Joel · baptism certificate.pdf', size: '420 KB', added: '2026-11-30', owner: 'joel', visibility: 'shared' },
  { id: 'd4', folder: 'Church', name: 'Engagement (Manasammatham) record.pdf', size: '300 KB', added: '2026-09-08', owner: 'tara', visibility: 'shared' },
  { id: 'd5', folder: 'Receipts', name: 'Suit fitting receipt.pdf', size: '210 KB', added: '2026-09-12', owner: 'joel', visibility: 'private' },
  { id: 'd6', folder: 'IDs', name: 'Joel · Aadhaar.pdf', size: '1.1 MB', added: '2026-08-01', owner: 'joel', visibility: 'private' },
];
export const registration: T.Registration = {
  route: 'Church wedding, then civil registration with the local body',
  parish: 'St. Eulalia Church, Mayilkara',
  office: 'Mayilkara Municipality (marriage registrar)',
  steps: [
    { name: 'Baptism certificates from both parishes', date: '2026-12-05', done: false },
    { name: 'Pre-marriage course certificate', date: '2026-12-13', done: false },
    { name: 'Banns read on three Sundays', date: '2027-02-07', done: false, note: '24 and 31 Jan, 7 Feb' },
    { name: "Letter of freedom from the groom's parish", date: '2027-02-08', done: false },
    { name: 'Sign the church marriage register', date: '2027-02-13', done: false },
    { name: 'Register with the local body', date: '2027-03-01', done: false, note: 'Check the deadline and documents with the registrar' },
  ],
  documents: [
    { name: 'Baptism certificate · Joel', uploaded: true }, { name: 'Baptism certificate · Tara', uploaded: false },
    { name: 'Pre-marriage course certificate', uploaded: false }, { name: 'Age and address proof · both', uploaded: true },
    { name: 'Passport photos (4 each)', uploaded: false },
  ],
  witnesses: ['Nevin Maruthodi', 'Diya Illickal'],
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
  owner: 'joel', name: 'Forever 60', day: TODAY_INDEX + 1, length: LENGTH, startDate: START, endDate: addDays(START, LENGTH - 1), mode: 'Flexible',
  modeHelp: { Flexible: 'Miss a day and simply carry on. No restarts.', Steady: '3 grace days, then the streak resets.', Hard: 'Miss any rule and the challenge restarts.' },
  graceLeft: 3, rules: RULES, waterTargetMl: 2500, log,
  weeklyPhotos: Array.from({ length: 9 }, (_, i) => ({ week: i + 1, date: addDays(START, i * 7), uploaded: i < 2 })),
  streak: 4, best: 9, restarts: 0,
  weightKg: [{ day: 1, kg: 72.6 }, { day: 4, kg: 72.2 }, { day: 7, kg: 71.6 }, { day: 10, kg: 71.2 }, { day: 14, kg: 70.6 }, { day: 18, kg: 70.1 }],
  partnerSummary: { member: 'tara', done: 6, total: 6 },
};

export const grooming = {
  routines: [
    { id: 'gr1', title: 'Facial', when: '10 days before the wedding (3 Feb)', owner: 'tara', visibility: 'visible' },
    { id: 'gr2', title: 'Hair spa', when: 'Weekly until the wedding', owner: 'tara', visibility: 'private' },
    { id: 'gr3', title: 'Beard trim and shaping', when: '2 days before (11 Feb)', owner: 'joel', visibility: 'visible' },
    { id: 'gr4', title: 'Manicure & pedicure', when: '3 days before (10 Feb)', owner: 'joel', visibility: 'private' },
  ] as T.GroomingRoutine[],
  appointments: [
    { id: 'ap1', title: 'Dermatologist', date: '2026-12-14', time: '11:30 AM', place: 'Skin clinic, Kochi', owner: 'joel', visibility: 'private' },
    { id: 'ap2', title: 'Makeup trial', date: '2027-01-29', time: '10:00 AM', place: 'Studio, Mayilkara', owner: 'tara', visibility: 'visible' },
    { id: 'ap3', title: 'Salon · haircut', date: '2027-02-10', time: '5:00 PM', place: 'Salon, Mayilkara', owner: 'joel', visibility: 'visible' },
  ] as T.Appointment[],
  outfits: [
    { id: 'of1', functionId: 'madhuram', owner: 'joel', outfit: 'Cream kurta with kasavu mundu', accessories: 'Gold-border stole', status: 'ready' },
    { id: 'of2', functionId: 'wedding', owner: 'joel', outfit: 'Ivory three-piece suit', accessories: 'Gold tie, cufflinks, rosary', fitting: '2027-01-20', status: 'trial' },
    { id: 'of3', functionId: 'reception', owner: 'joel', outfit: 'Navy blue suit', accessories: 'Pocket square', fitting: '2027-01-20', status: 'ordered' },
  ] as T.OutfitPlan[],
};

const hist = (pattern: string, endIso = '2026-12-08') => pattern.split('').map((c, i) => ({ date: addDays(endIso, i - pattern.length + 1), done: c === '1' }));
export const habits: T.Habit[] = [
  { id: 'h1', owner: 'joel', title: 'Sleep by 11 PM', cadence: 'daily', startDate: '2026-11-21', visibility: 'private', streak: 3, history: hist('11011101111011') },
  { id: 'h2', owner: 'joel', title: 'Read 10 pages', cadence: 'daily', startDate: '2026-11-21', visibility: 'visible', streak: 14, history: hist('11111111111111') },
  { id: 'h3', owner: 'joel', title: 'Call home on Sunday', cadence: 'weekly', startDate: '2026-10-01', visibility: 'visible', streak: 6, history: [{ date: '2026-11-08', done: true }, { date: '2026-11-15', done: true }, { date: '2026-11-22', done: true }, { date: '2026-11-29', done: true }, { date: '2026-12-06', done: true }] },
  { id: 'h4', owner: 'joel', title: 'Review the budget together', cadence: 'monthly', startDate: '2026-08-01', visibility: 'visible', streak: 4, history: [{ date: '2026-09-01', done: true }, { date: '2026-10-01', done: true }, { date: '2026-11-01', done: true }, { date: '2026-12-01', done: true }] },
  { id: 'h5', owner: 'tara', title: 'Morning yoga', cadence: 'daily', startDate: '2026-11-25', visibility: 'visible', streak: 5, history: hist('01101111011111') },
  { id: 'h6', owner: 'tara', title: 'Journal before bed', cadence: 'daily', startDate: '2026-11-25', visibility: 'private', streak: 2, history: hist('11001011100111') },
];
export const goals: T.Goal[] = [
  { id: 'gl1', owner: 'joel', title: 'Reach 68 kg', current: 70.1, target: 68, start: 72.6, unit: 'kg', visibility: 'private', startDate: '2026-11-21', targetDate: '2027-01-19', period: 'Nov 2026 – Jan 2027', milestones: [{ label: '71 kg', date: '2026-12-04', done: true }, { label: '69 kg', date: '2026-12-25', done: false }, { label: '68 kg', date: '2027-01-19', done: false }] },
  { id: 'gl2', owner: 'joel', title: 'Learn the first dance', current: 3, target: 8, unit: 'sessions', visibility: 'visible', startDate: '2026-12-01', targetDate: '2027-02-08', period: 'Dec 2026 – Feb 2027', milestones: [] },
  { id: 'gl5', owner: 'tara', title: 'Swim twice a week', current: 6, target: 12, unit: 'sessions', visibility: 'visible', startDate: '2026-12-01', targetDate: '2027-02-08', period: 'Dec 2026 – Feb 2027', milestones: [] },
  { id: 'gl6', owner: 'tara', title: 'Write my vows', current: 0, target: 1, unit: 'draft', visibility: 'private', startDate: '2026-12-10', targetDate: '2027-02-03', period: 'By 3 Feb', milestones: [] },
  { id: 'gl3', owner: 'both', title: 'Save ₹5L for our home', current: 320000, target: 500000, unit: '₹', visibility: 'shared', startDate: '2026-06-01', targetDate: '2027-06-30', period: 'By June 2027', milestones: [{ label: '₹1L', date: '2026-08-01', done: true }, { label: '₹3L', date: '2026-11-01', done: true }, { label: '₹5L', date: '2027-06-30', done: false }] },
  { id: 'gl4', owner: 'both', title: 'Finish the pre-marriage course', current: 0, target: 2, unit: 'days', visibility: 'shared', startDate: '2026-12-12', targetDate: '2026-12-13', period: 'This week', milestones: [] },
];
export const journal: T.JournalEntry[] = [
  { id: 'j1', owner: 'joel', date: '2026-12-07', text: "Dad wants to add forty more people from his old office and I said no before I'd even heard him out. Tara handled it better: she asked who actually mattered to him, and it was really six families. Note to self: listen first." },
  { id: 'j2', owner: 'joel', date: '2026-12-03', text: 'Day 13 of the challenge. Walked along the river in the rain. Felt ridiculous and great.' },
];

export const shoppingStages: { id: T.ShoppingStage; label: string; help: string }[] = [
  { id: 'idea', label: 'Ideas', help: 'Saved, not bought' },
  { id: 'ordered', label: 'Ordered', help: 'Paid or booked; waiting' },
  { id: 'trial', label: 'Trial', help: 'First fitting or trial' },
  { id: 'alteration', label: 'Alteration', help: 'Back with the tailor' },
  { id: 'ready', label: 'Bought / ready', help: 'Collected and done' },
];
export const shopping: T.ShoppingItem[] = [
  { id: 's1', title: 'Wedding gown', list: 'Outfits', forMember: 'tara', functionId: 'wedding', price: 78000, stage: 'trial', store: 'Bridal studio, MG Road, Kochi', tint: '#F4EFE6', trialDate: '2026-12-15', hiddenFrom: 'joel' },
  { id: 's2', title: 'Manthrakodi saree', list: 'Church & ceremony', forMember: 'tara', functionId: 'wedding', price: 29000, stage: 'idea', store: 'Kasavu weavers, Balaramapuram', tint: '#F3E6C8' },
  { id: 's3', title: 'Ivory three-piece suit', list: 'Outfits', forMember: 'joel', functionId: 'wedding', price: 36000, stage: 'alteration', store: 'Tailor, Broadway, Kochi', tint: '#EFE8DA', receipt: { name: 'suit-advance.jpg', amount: 12000 }, pickupDate: '2027-02-03' },
  { id: 's4', title: 'Navy reception suit (rental)', list: 'Outfits', forMember: 'joel', functionId: 'reception', price: 6500, stage: 'ordered', store: 'Suit rentals, Kochi', tint: '#22324A', rental: { pickup: '2027-02-11', return: '2027-02-15', deposit: 5000 }, receipt: { name: 'rental-booking.pdf', amount: 6500 } },
  { id: 's5', title: 'Minnu (gold, with chain)', list: 'Jewellery', forMember: 'tara', functionId: 'wedding', price: 52000, stage: 'ordered', store: 'Jeweller, Mayilkara', tint: '#D8C08A', pickupDate: '2027-01-24' },
  { id: 's6', title: 'Wedding rings (pair)', list: 'Jewellery', forMember: 'both', functionId: 'wedding', price: 41000, stage: 'ready', store: 'Jeweller, Mayilkara', tint: '#C9A15B', receipt: { name: 'rings-invoice.pdf', amount: 41000 } },
  { id: 's7', title: 'Engraved watch for Tara', list: 'Gifts', forMember: 'tara', price: 18500, stage: 'ordered', hiddenFrom: 'tara', tint: '#C9C3BA' },
  { id: 's8', title: 'Wedding cake toppers', list: 'Church & ceremony', forMember: 'both', functionId: 'reception', price: 2500, stage: 'idea', tint: '#E8C7D2' },
  { id: 's9', title: 'Return gifts: rosaries in boxes (300)', list: 'Return gifts', forMember: 'Guests', functionId: 'reception', price: 36000, stage: 'idea', tint: '#7A8B6F' },
];
export const boards: T.Board[] = [
  { id: 'b1', title: 'Church decor', functionId: 'wedding', owner: 'both', images: [
    { id: 'm1', caption: 'White lilies on the pew ends', tint: '#F4F1EA', ratio: 1.3, reactions: { joel: 'heart', tara: 'heart' } },
    { id: 'm2', caption: 'Arch of baby’s breath at the altar', tint: '#E9E4DA', ratio: 0.8, reactions: { joel: 'maybe', tara: 'heart' } },
    { id: 'm3', caption: 'Candles along the aisle', tint: '#C9A15B', ratio: 1.1, reactions: { tara: 'heart' } },
    { id: 'm4', caption: 'Gold-border runner (kasavu)', tint: '#F3E6C8', ratio: 1.4, reactions: { joel: 'heart', tara: 'maybe' } },
    { id: 'm5', caption: 'Coconut-leaf welcome arch', tint: '#7A8B6F', ratio: 0.9, reactions: {} },
  ] },
  { id: 'b2', title: 'Reception stage', functionId: 'reception', owner: 'both', images: [
    { id: 'n1', caption: 'Pastel floral backdrop', tint: '#E8C7D2', ratio: 0.75, reactions: { joel: 'heart', tara: 'heart' } },
    { id: 'n2', caption: 'Three-tier white cake', tint: '#F7F3EC', ratio: 1.2, reactions: { joel: 'heart' } },
    { id: 'n3', caption: 'Fairy-light canopy', tint: '#2E2A26', ratio: 1, reactions: { tara: 'maybe' } },
  ] },
  { id: 'b3', title: 'Bridal look', functionId: 'wedding', owner: 'tara', images: [
    { id: 'j1', caption: 'Lace veil, cathedral length', tint: '#F4F1EA', ratio: 1, reactions: { tara: 'heart' } },
    { id: 'j2', caption: 'Minnu designs', tint: '#D8C08A', ratio: 1.3, reactions: { tara: 'heart' } },
  ] },
  { id: 'b4', title: 'Gown reveal', owner: 'tara', hiddenFrom: 'joel', hiddenUntil: '2027-02-13', images: [] },
];

export const memories: T.Memory[] = [
  { id: 'mm1', date: 'Oct 2021', place: 'Kozhikode', title: 'First met', story: 'A quiz night in Kozhikode. Joel’s team lost by one point, and he asked Tara to explain the last answer over tea.', tint: '#EFE4D8' },
  { id: 'mm2', date: 'Nov 2021', place: 'Kozhikode beach', title: 'First date', story: 'A long walk on the beach, then sulaimani and pazham pori at sunset.', tint: '#E6EBE1' },
  { id: 'mm3', date: 'Jan 2026', place: 'Vagamon', title: 'The proposal', story: 'A foggy hilltop at sunrise. Tara said yes before Joel finished the sentence.', tint: '#F3E7CC' },
  { id: 'mm4', date: '5 Sep 2026', place: 'Mayilkara', title: 'Engagement', story: 'Manasammatham at St. Eulalia Church, both families, and a very long lunch.', tint: '#EDE3EC' },
];
/** The mock's day one, for "days together". Mock only: the API doesn't know when a couple met (#46). */
export const togetherSince = '2021-11-06';
export const onThisDay = { year: 2023, text: 'Your first trip together, to Hampi. Tara got lost looking for the boulder viewpoint.' };

const options = (id: string, ...labels: string[]) => labels.map((label, i) => ({ id: `${id}-${i + 1}`, label }));
export const decisions: T.Decision[] = [
  { id: 'dc5', question: 'Who photographs the wedding?', options: options('dc5', 'Manjadi Studio', 'Neerola Films'), chosenOptionId: null, deciders: ['joel', 'tara'], date: null, reason: '', link: { type: 'budgetCategory', id: 'c4' } },
  { id: 'dc1', question: 'Where do we hold the wedding Mass?', options: options('dc1', "Tara's parish (St. Eulalia, Mayilkara)", "Joel's home parish"), chosenOptionId: 'dc1-1', deciders: ['joel', 'tara'], date: '2026-06-01', reason: "Tradition is the bride's parish, and the auditorium is next door.", link: { type: 'vendor', id: 'v1' } },
  { id: 'dc2', question: 'Which caterer?', options: options('dc2', 'Kayal Caterers', 'Velvet Spoon Kochi'), chosenOptionId: 'dc2-1', deciders: ['tara'], date: '2026-10-11', reason: '₹1.2L cheaper and the fish curry was better at tasting.', link: { type: 'vendor', id: 'v3' } },
  { id: 'dc3', question: 'Guest cut-off for the reception', options: options('dc3', '450', '600', '800'), chosenOptionId: 'dc3-2', deciders: ['joel', 'tara'], date: '2026-11-20', reason: "Dad's six families added; no plus-ones for colleagues.", link: null },
  { id: 'dc4', question: 'Reception lunch style', options: options('dc4', 'Sit-down sadya', 'Buffet with biryani', 'Both'), chosenOptionId: 'dc4-3', deciders: ['joel', 'tara'], date: '2026-11-28', reason: 'Elders prefer the sadya; younger guests want biryani.', link: { type: 'function', id: 'reception' } },
];

export const trip: T.Trip = {
  destination: 'Not decided yet', decided: false, from: '2027-02-17', to: '2027-02-24', budget: 200000, booked: 0,
  days: [
    { id: 'td1', date: '2027-02-17', title: 'Travel day', items: ['Leave after the thanksgiving Mass on Sunday? Check with family'] },
  ],
  research: [
    { id: 'rs1', title: 'Bali (Ubud + Uluwatu)', kind: 'destination', link: 'https://www.indonesia.travel', notes: 'Visa on arrival; ~₹1.8L for 7 nights', price: 180000, status: 'shortlisted', votes: { joel: 'up', tara: 'up' } },
    { id: 'rs2', title: 'Maldives (one island resort)', kind: 'destination', notes: 'Over budget unless 4 nights', price: 260000, status: 'idea', votes: { tara: 'up' } },
    { id: 'rs3', title: 'Meghalaya + Kaziranga', kind: 'destination', notes: 'No visa; cooler in February', price: 120000, status: 'idea', votes: { joel: 'up' } },
    { id: 'rs4', title: 'Treehouse stay, Ubud', kind: 'stay', link: 'https://www.booking.com', notes: 'Free cancellation till 3 Feb', price: 42000, status: 'shortlisted', votes: { tara: 'up' } },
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
  { id: 'n1', by: 'susan', text: "Confirmed 12 guests on the bride's side", ago: '12 min ago', read: false },
  { id: 'n2', by: 'tara', text: 'Added a quote from Manjadi Studio (₹92,000)', ago: '1 h ago', read: false },
  { id: 'n3', by: 'nevin', text: "Completed 'Shortlist the brass band'", ago: 'Yesterday', read: true },
];
export const activity: T.Activity[] = [
  { by: 'susan', text: "confirmed 12 guests on the bride's side", ago: '2h ago' },
  { by: 'tara', text: 'added a quote from Manjadi Studio', ago: '5h ago' },
  { by: 'nevin', text: "completed 'Shortlist the brass band'", ago: 'Yesterday' },
  { by: 'joel', text: "added 'Confirm the choir for the Nuptial Mass'", ago: 'Yesterday', via: 'Claude Desktop' },
  { by: 'joel', text: 'logged ₹8,000 for the suit fitting', ago: 'Yesterday' },
];
/** The viewer's connected MCP clients (#20). */
export const connections: T.Connection[] = [
  { id: 'cn1', clientName: 'Claude Desktop', scopes: ['workspace:read', 'workspace:write', 'myspace', 'files:write'], connectedAt: '2026-12-03T19:20:00+05:30', lastUsedAt: '2026-12-07T21:05:00+05:30' },
];
/** A Partner's email alerts (#64), as the API gives them before anything is saved. */
const freshAlerts = (email: string): T.Alerts => ({
  available: true, email, enabled: false, kinds: ['task', 'vendor_payment', 'function', 'shopping'],
  days: { task: [7, 1], vendor_payment: [14, 7, 1], function: [7, 1], shopping: [7, 1] }, items: [], toSelf: true, recipients: [],
});
/** Each Partner has their own; the API gives only the caller's. */
export const alerts = {
  joel: { ...freshAlerts('joel@example.com'), recipients: [
    { id: 'ar1', name: 'Susan', email: 'susan@example.com', state: 'receiving', paused: false, confirmBy: null },
    { id: 'ar2', name: 'Nevin', email: 'nevin@example.com', state: 'waiting', paused: false, confirmBy: '2026-12-23T19:20:00+05:30' },
  ] } as T.Alerts,
  tara: freshAlerts('tara@example.com'),
};
export const presence = { member: 'tara' as T.MemberId, module: 'Budget' };
export const insights: T.Insight[] = [
  { scope: 'events', severity: 'warn', text: 'Baptism certificates are overdue, and the banns need them before 24 Jan.' },
  { scope: 'events', severity: 'warn', text: 'The reception has no cake vendor booked yet.' },
  { scope: 'budget', severity: 'warn', text: 'Photos and film is fully allotted, with nothing paid yet.' },
  { scope: 'budget', severity: 'info', text: 'Catering has a ₹5,40,000 budget but no items yet.' },
  { scope: 'guests', severity: 'info', text: "170 guests are still pending; 72 on the bride's side." },
];
export const readiness = { overall: 44, change: 5, modules: [
  { label: 'Church & paperwork', pct: 35 }, { label: 'Venue & vendors', pct: 70 }, { label: 'Guests', pct: 62 }, { label: 'Outfits', pct: 40 },
] };

export const ai: T.AISuggestion[] = [
  { prompt: "What's left before the wedding Mass?", answer: "11 open tasks for the Mass; 2 are overdue (baptism certificates, decor advance). Three aren't in your plan yet, so I've drafted them and split them by who's carrying less this week.",
    tasks: [{ title: 'Print the Mass booklet with hymns and readings', owner: 'joel', due: '2027-02-03' }, { title: 'Confirm the choir rehearsal slot', owner: 'tara', due: '2027-02-05' }, { title: 'Arrange ushers for both aisles', owner: 'nevin', due: '2027-02-08' }],
    draft: { to: 'Manjadi Studio', channel: 'WhatsApp', body: "Hi Dev, thank you for the quote. We'd love to work with you for 12–13 Feb 2027 in Mayilkara. Could you hold these dates until 20 Dec while we confirm the album size? — Joel & Tara" } },
  { prompt: "Who hasn't RSVP'd for the reception?", answer: "170 guests are still pending: 72 on Tara's side, 78 on Joel's, 20 friends. Tara's mother is following up on her side. Want me to draft a WhatsApp reminder for the other 98?" },
  { prompt: 'What paperwork does the church need?', answer: "From your checklist: baptism certificates from both parishes, the pre-marriage course certificate, banns read on three Sundays, and a letter of freedom from Joel's parish. Your parish office has the final list, so confirm with them." },
];

export const homeSpace: T.HomeSpace = {
  month: 'June 2027', householdBudget: 120000, spentThisMonth: 74300,
  bills: [{ name: 'Electricity · KSEB', amount: 2240, due: '2027-06-20', auto: false }, { name: 'Broadband', amount: 1179, due: '2027-06-25', auto: true }, { name: 'Health insurance', amount: 28500, due: '2027-07-03', auto: false }],
  savings: [{ title: 'Save ₹5L for our home', current: 320000, target: 500000 }, { title: 'Emergency fund · 6 months', current: 210000, target: 450000 }, { title: 'First anniversary trip', current: 40000, target: 150000 }],
  dates: [{ title: "Tara's mother's birthday", date: '2027-06-28', who: 'Family' }, { title: "Nevin's birthday", date: '2027-09-03', who: 'Cousin' }, { title: 'First anniversary', date: '2028-02-13', who: 'Both' }],
  setup: [{ item: 'Joint bank account', done: true }, { item: 'Update address on Aadhaar', done: true }, { item: 'Marriage certificate copies (×5)', done: false }, { item: 'Add Tara as insurance nominee', done: false }, { item: 'Buy a sofa (shortlist of 3)', done: false }],
};
