// Mock data shared by every UI variant. Same shapes the real API will return (see docs/API.md).
// Viewer is Aarav unless a screen says otherwise. "Today" is fixed so countdowns match the designs.
import type * as T from './types';

export const workspace: T.Workspace = {
  couple: ['aarav', 'meera'],
  weddingDate: '2027-02-14',
  city: 'Jaipur',
  today: '2026-12-08',
  tagline: 'Everything before forever.',
};

export const me: T.MemberId = 'aarav';
export const partner: T.MemberId = 'meera';

export const members: T.Member[] = [
  { id: 'aarav', name: 'Aarav Mehta', short: 'Aarav', initials: 'A', color: '#2F6F73', role: 'owner', scope: 'Everything in Our space' },
  { id: 'meera', name: 'Meera Sharma', short: 'Meera', initials: 'M', color: '#7B4B7A', role: 'owner', scope: 'Everything in Our space' },
  { id: 'sushma', name: 'Sushma Sharma', short: 'Sushma', initials: 'S', color: '#8A6A2E', role: 'family_coordinator', scope: "Meera's mother · Bride's side guests and contribution" },
  { id: 'kabir', name: 'Kabir Malhotra', short: 'Kabir', initials: 'K', color: '#55654B', role: 'helper', scope: "Aarav's cousin · Sangeet tasks only" },
];

export const palette = {
  ivory: '#FBF8F3', ink: '#1F1D1A', rose: '#B5584A', sage: '#7A8B6F', gold: '#C9A15B',
  aarav: '#2F6F73', meera: '#7B4B7A', charcoal: '#171513',
};

export const functions: T.WeddingFunction[] = [
  { id: 'roka', name: 'Roka', date: '2026-03-12', time: '12:00 PM', venue: 'Family home, Jaipur', color: '#C9A15B', dressCode: 'Festive', swatches: ['#C9A15B', '#B5584A', '#F6EEDC'], invited: 40, confirmed: 40, readiness: 100, status: 'done' },
  { id: 'haldi', name: 'Haldi', date: '2027-02-09', time: '10:00 AM', venue: 'Samode Haveli courtyard', color: '#E0B23C', dressCode: 'Yellows', swatches: ['#E0B23C', '#F5D77A', '#FFF4D6'], invited: 120, confirmed: 86, readiness: 48, status: 'upcoming' },
  { id: 'mehendi', name: 'Mehendi', date: '2027-02-10', time: '4:00 PM', venue: 'ITC Rajputana garden', color: '#7A8B6F', dressCode: 'Greens & pinks', swatches: ['#7A8B6F', '#D98BA0', '#F3E6C8'], invited: 180, confirmed: 140, readiness: 61, status: 'upcoming' },
  { id: 'sangeet', name: 'Sangeet', date: '2027-02-12', time: '6:00 PM', venue: 'Rambagh Palace lawns', color: '#7B4B7A', dressCode: 'Jewel tones', swatches: ['#1E4D7A', '#7B4B7A', '#1F6B52'], invited: 320, confirmed: 230, readiness: 54, status: 'upcoming' },
  { id: 'wedding', name: 'Wedding', date: '2027-02-14', time: '7:00 PM', venue: 'Rambagh Palace', color: '#B5584A', dressCode: 'Reds & ivory', swatches: ['#9A2C2C', '#B5584A', '#FBF8F3'], invited: 412, confirmed: 268, readiness: 46, status: 'upcoming' },
  { id: 'reception', name: 'Reception', date: '2027-02-15', time: '8:00 PM', venue: 'ITC Rajputana ballroom', color: '#2F6F73', dressCode: 'Pastels & black tie', swatches: ['#C7D8E8', '#E8C7D2', '#1F1D1A'], invited: 400, confirmed: 250, readiness: 22, status: 'upcoming' },
];

export const calendar: T.CalendarEvent[] = [
  { id: 'e1', title: 'Mehendi artist meeting', date: '2026-12-09', time: '4:00 PM', place: 'Vaishali Nagar', who: ['meera'] },
  { id: 'e2', title: 'Airport pickup list due', date: '2026-12-11', place: 'Share with transport desk', who: ['aarav'] },
  { id: 'e3', title: 'Caterer tasting', date: '2026-12-12', time: '1:00 PM', place: 'Shahi Rasoi, C-Scheme', who: ['aarav', 'meera'] },
  { id: 'e4', title: 'Lehenga fitting', date: '2026-12-15', time: '11:00 AM', place: 'Sabyasachi, Bandra', who: ['meera'] },
  { id: 'e5', title: 'Sangeet rehearsal', date: '2026-12-20', time: '6:00 PM', place: 'Family dance practice', who: ['kabir'] },
  { id: 'e6', title: 'Invitation print proof', date: '2026-12-28', place: 'Paper Plume, MI Road', who: ['aarav', 'meera'] },
  { id: 'e7', title: 'Sherwani final fitting', date: '2027-01-09', time: '5:00 PM', place: 'Manyavar, Jaipur', who: ['aarav'] },
  { id: 'e8', title: 'Makeup trial', date: '2027-01-23', time: '10:00 AM', place: 'Studio Aanya', who: ['meera'] },
  ...functions.filter(f => f.status === 'upcoming').map(f => ({ id: 'fn-' + f.id, title: f.name, date: f.date, time: f.time, place: f.venue, who: ['aarav', 'meera'] as T.MemberId[], functionId: f.id })),
];

export const runSheets: Record<string, T.RunSheetItem[]> = {
  sangeet: [
    { time: '6:00 PM', segment: 'Guest arrival & welcome drinks', note: 'Rajasthani folk trio at the gate', owner: 'kabir', status: 'confirmed' },
    { time: '6:45 PM', segment: 'Couple entry', note: 'Rose-petal walkway, 4 min', owner: "Meera's cousins", status: 'draft' },
    { time: '7:00 PM', segment: 'Family performances', note: '8 acts · 55 min', owner: 'kabir', status: 'confirmed' },
    { time: '8:15 PM', segment: 'Couple performance', note: 'Rehearsal Sun 20 Dec', owner: 'aarav', status: 'draft' },
    { time: '9:00 PM', segment: 'Dinner', note: 'Live counters + Rajasthani thali', owner: 'Shahi Rasoi', status: 'confirmed' },
    { time: '10:30 PM', segment: 'DJ & open floor', note: 'Playlist due from Aarav', owner: 'DJ Nikhil', status: 'pending' },
    { time: '12:00 AM', segment: 'Wrap & shuttles', note: '3 cars to ITC Rajputana', owner: 'Transport desk', status: 'pending' },
  ],
};

const t = (id: string, title: string, owners: T.MemberId[], due: string, status: T.Task['status'], priority: T.Task['priority'], bucket: T.Task['bucket'], functionId?: string, module = 'Planning', extra: Partial<T.Task> = {}): T.Task => ({
  id, title, owners, due, status, priority, bucket, functionId, module, subtasks: [], comments: [], activity: [], visibility: 'shared', ...extra,
});

export const tasks: T.Task[] = [
  t('t1', 'Sign off Sangeet tasting menu', ['aarav', 'meera'], '2026-12-12', 'doing', 'high', '1-3 months', 'sangeet', 'Vendors', {
    description: "Agree the final dish list with Shahi Rasoi after Saturday's tasting. Confirm Jain and no-onion counts from the guest list.",
    subtasks: [{ title: 'Shortlist 3 starters per counter', done: true }, { title: 'Share dietary counts (42 Jain, 18 vegan)', done: true }, { title: 'Choose dessert station', done: false }, { title: 'Get revised quote in writing', done: false }],
    comments: [{ by: 'meera', text: '@Aarav can we keep the dal baati counter? Nani asked twice.', ago: '2h' }, { by: 'aarav', text: 'Yes, swapping it for the pasta station.', ago: '1h' }],
    activity: ['Meera moved this to Doing', 'Kabir was added as a watcher'],
  }),
  t('t2', 'Send Sangeet playlist to DJ Nikhil', ['aarav'], '2026-12-06', 'todo', 'high', '1-3 months', 'sangeet'),
  t('t3', 'Confirm mehendi artist for 60 hands', ['meera'], '2026-12-09', 'doing', 'medium', '1-3 months', 'mehendi', 'Vendors'),
  t('t4', 'Book dhol players for baraat', ['kabir'], '2026-12-18', 'todo', 'medium', '1-3 months', 'wedding', 'Vendors'),
  t('t5', "Finalise bride's side guest list v2", ['sushma'], '2026-12-05', 'done', 'medium', '1-3 months', 'wedding', 'Guests'),
  t('t6', 'Pay decorator 2nd instalment', ['aarav', 'meera'], '2026-12-07', 'todo', 'high', '1-3 months', 'wedding', 'Budget'),
  t('t7', 'Book airport pickups for elders', ['aarav'], '2026-12-11', 'todo', 'medium', '1-3 months', 'wedding', 'Logistics'),
  t('t8', 'Pick Haldi outfit colours', ['meera'], '2026-12-12', 'todo', 'low', '1-3 months', 'haldi', 'Shopping'),
  t('t9', 'Choose invitation design', ['aarav', 'meera'], '2026-12-13', 'todo', 'medium', '1-3 months', undefined, 'Planning'),
  t('t10', 'Shortlist Bali stays', ['aarav'], '2026-12-13', 'todo', 'low', '1-3 months', undefined, 'Honeymoon'),
  t('t11', 'Order Haldi favours (120)', ['meera'], '2027-01-04', 'todo', 'low', '1-3 months', 'haldi', 'Shopping'),
  t('t12', 'Reception outfit trial', ['aarav'], '2027-01-12', 'todo', 'low', '1-3 months', 'reception', 'Shopping'),
  t('t13', 'Brief the check-in desk volunteers', ['kabir'], '2027-01-29', 'todo', 'medium', 'Final month', undefined, 'Logistics'),
  t('t14', 'Confirm pandit timings for pheras', ['aarav'], '2027-01-20', 'todo', 'high', 'Final month', 'wedding'),
  t('t15', 'Pack emergency kit for the mandap', ['meera'], '2027-02-13', 'todo', 'low', 'Wedding week', 'wedding'),
  t('t16', 'Hand over cash envelopes to family leads', ['aarav'], '2027-02-13', 'todo', 'medium', 'Wedding week', 'wedding', 'Budget'),
  t('t17', 'Book venue', ['aarav', 'meera'], '2026-06-01', 'done', 'high', '6+ months', 'wedding', 'Vendors'),
  t('t18', 'Fix photographer shortlist', ['meera'], '2026-09-15', 'done', 'medium', '3-6 months', undefined, 'Vendors'),
];

// Budget: the user's Sheets template and sample values.
let pid = 0;
const pay = (spent: number, note = '', source = ''): T.Payment => ({ id: 'p' + (++pid), spent, note, source, custom: {} });
export const budgetCategories: T.BudgetCategory[] = [
  { id: 'c1', name: 'Fixation', budget: 75000, note: 'Rounded to ₹63,000', items: [
    { id: 'i1', name: 'Hotel advance', amount: 2000, payments: [pay(2000, 'Per plate ₹750 agreed', 'Salary')] },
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
  { id: 'c5', name: 'Body & Grooming', budget: 100000, items: [
    { id: 'i9', name: 'Gym PT', amount: 60000, payments: [pay(10200, 'September PT', 'Salary'), pay(10200, 'October PT', 'Salary'), pay(10200, 'November PT', 'Salary')] },
    { id: 'i10', name: 'Boxburn', amount: 16000, payments: [pay(16000, 'Valid till 11 January', 'Salary')] },
    { id: 'i11', name: 'GroomToBe', amount: 12000, payments: [pay(5000, '₹5K paid as of 1 Sept, on hold since 12 Sept', 'Salary')] },
    { id: 'i12', name: 'Haircut, colour, skincare', amount: 12000, payments: [pay(1688, 'Tata 1mg', 'Salary'), pay(1500, 'Till October', 'Salary'), pay(833, 'Tata 1mg', 'Salary')] },
  ] },
];
export const budgetColumns: T.BudgetColumn[] = [
  { key: 'amount', label: 'Amount', visible: true, custom: false },
  { key: 'spent', label: 'Amount spent', visible: true, custom: false },
  { key: 'total', label: 'Total', visible: true, custom: false },
  { key: 'note', label: 'Notes', visible: true, custom: false },
  { key: 'source', label: 'Source', visible: true, custom: false },
];
export const contributions: T.Contribution[] = [
  { source: 'Couple', amount: 600000 }, { source: "Bride's family", amount: 250000 }, { source: "Groom's family", amount: 145000 },
];
export const upcomingPayments: T.UpcomingPayment[] = [
  { id: 'u1', vendor: 'Marigold Decor', instalment: '2nd instalment of 3', amount: 120000, due: '2026-12-06' },
  { id: 'u2', vendor: 'Shahi Rasoi', instalment: 'Advance 2 of 3', amount: 100000, due: '2026-12-18' },
  { id: 'u3', vendor: 'Studio Lumière', instalment: 'Booking amount', amount: 60000, due: '2026-12-22' },
  { id: 'u4', vendor: 'Rambagh Palace', instalment: 'Room block deposit', amount: 40000, due: '2027-01-02' },
];

const R = (h: T.RSVP, m: T.RSVP, s: T.RSVP, w: T.RSVP, r: T.RSVP) => ({ haldi: h, mehendi: m, sangeet: s, wedding: w, reception: r });
export const guests: T.Guest[] = [
  { id: 'g1', name: 'Sushila Sharma', household: 'Sharma', headcount: 3, side: 'bride', relation: 'Nani', city: 'Delhi', tags: ['VIP', 'Elder'], diet: 'Veg', outOfTown: true, phone: '+91 98290 41xxx', rsvp: R('yes', 'yes', 'yes', 'yes', 'yes'), room: 'ITC-201', arrival: { mode: 'train', number: '12916 Ashram Exp', time: '7:15 AM', at: 'Jaipur Jn', date: '2027-02-07' } },
  { id: 'g2', name: 'Rohan Mehta', household: 'Mehta', headcount: 4, side: 'bride', relation: 'Cousin', city: 'Mumbai', tags: ['Kids'], diet: 'Jain', outOfTown: true, phone: '+91 98201 33xxx', rsvp: R('yes', 'yes', 'maybe', 'yes', 'pending'), room: 'ITC-202', arrival: { mode: 'flight', number: '6E 2134', time: '10:40 AM', at: 'JAI airport', date: '2027-02-07' } },
  { id: 'g3', name: 'Vikram Singh', household: 'Singh', headcount: 2, side: 'groom', relation: 'Uncle', city: 'Jaipur', tags: ['Elder'], diet: 'Veg', outOfTown: false, phone: '+91 94140 22xxx', rsvp: R('yes', 'yes', 'yes', 'yes', 'yes') },
  { id: 'g4', name: 'Ananya Rao', household: 'Rao', headcount: 1, side: 'friends', relation: 'College friend', city: 'Bengaluru', tags: [], diet: 'Vegan', outOfTown: true, phone: '+91 99000 12xxx', rsvp: R('pending', 'yes', 'yes', 'yes', 'no'), arrival: { mode: 'flight', number: 'AI 637', time: '1:05 PM', at: 'JAI airport', date: '2027-02-07' } },
  { id: 'g5', name: 'Lata Agarwal', household: 'Agarwal', headcount: 2, side: 'bride', relation: 'Aunt', city: 'Jaipur', tags: ['Elder'], diet: 'Veg', outOfTown: false, phone: '+91 94133 80xxx', rsvp: R('yes', 'yes', 'yes', 'yes', 'yes') },
  { id: 'g6', name: 'Kabir Malhotra', household: 'Malhotra', headcount: 1, side: 'groom', relation: 'Cousin', city: 'Delhi', tags: ['Helper'], diet: 'Non-veg', outOfTown: true, phone: '+91 98110 67xxx', rsvp: R('yes', 'yes', 'yes', 'yes', 'yes'), room: 'ITC-204' },
  { id: 'g7', name: 'Dr. Ashok Kapoor', household: 'Kapoor', headcount: 2, side: 'bride', relation: 'Family friend', city: 'Jaipur', tags: ['VIP'], diet: 'Veg', outOfTown: false, phone: '+91 94140 91xxx', rsvp: R('pending', 'pending', 'pending', 'yes', 'yes'), room: 'RB-11' },
  { id: 'g8', name: 'Neha Iyer', household: 'Iyer', headcount: 2, side: 'friends', relation: 'Friend', city: 'Pune', tags: [], diet: 'Non-veg', outOfTown: true, phone: '+91 98500 44xxx', rsvp: R('yes', 'maybe', 'yes', 'yes', 'pending'), arrival: { mode: 'flight', number: '6E 5281', time: '4:20 PM', at: 'JAI airport', date: '2027-02-07' } },
  { id: 'g9', name: 'Rohit & Tanvi Kapoor', household: 'Kapoor (Delhi)', headcount: 2, side: 'groom', relation: 'Cousin', city: 'Delhi', tags: [], diet: 'Non-veg', outOfTown: true, phone: '+91 98111 20xxx', rsvp: R('no', 'yes', 'yes', 'yes', 'yes') },
  { id: 'g10', name: 'Meenakshi Bose', household: 'Bose', headcount: 3, side: 'groom', relation: "Aarav's mother's friend", city: 'Kolkata', tags: ['Elder'], diet: 'Non-veg', outOfTown: true, phone: '+91 98300 51xxx', rsvp: R('pending', 'yes', 'yes', 'yes', 'yes'), arrival: { mode: 'train', number: '12958 Swarna Jayanti', time: '9:50 PM', at: 'Jaipur Jn', date: '2027-02-07' } },
  { id: 'g11', name: 'Priya Nair', household: 'Nair', headcount: 1, side: 'friends', relation: "Meera's colleague", city: 'Bengaluru', tags: [], diet: 'Veg', outOfTown: true, phone: '+91 99860 70xxx', rsvp: R('no', 'pending', 'yes', 'yes', 'yes') },
  { id: 'g12', name: 'Harish Mehta', household: 'Mehta (Jaipur)', headcount: 4, side: 'groom', relation: 'Chacha', city: 'Jaipur', tags: ['Elder', 'Kids'], diet: 'Jain', outOfTown: false, phone: '+91 94141 15xxx', rsvp: R('yes', 'yes', 'yes', 'yes', 'yes') },
];
export const guestSummary = { invited: 412, confirmed: 268, declined: 48, pending: 96, bySide: { bride: 196, groom: 164, friends: 52 }, outOfTown: 186 };

export const hotels: T.Hotel[] = [
  { id: 'ITC', name: 'ITC Rajputana', totalRooms: 40, rooms: ['201', '202', '203', '204', '205', '206', '207', '208', '209', '210', '211', '212'] },
  { id: 'RB', name: 'Rambagh Palace', totalRooms: 12, rooms: ['11', '12', '14', '15', '16', '18'] },
];
export const transport: T.Transport[] = [
  { guestId: 'g1', car: 'Innova', driver: 'Ramesh', status: 'en route' },
  { guestId: 'g2', car: 'Innova', driver: 'Suresh', status: 'assigned' },
  { guestId: 'g4', car: 'Dzire', driver: 'Mohan', status: 'assigned' },
  { guestId: 'g8', car: '', driver: '', status: 'unassigned' },
  { guestId: 'g10', car: '', driver: '', status: 'unassigned' },
];

export const vendors: T.Vendor[] = [
  { id: 'v1', category: 'Venue', name: 'Rambagh Palace', status: 'booked', quote: 900000, paid: 450000, rating: 5, contact: 'Events desk', functions: ['sangeet', 'wedding'], nextStep: 'Room block deposit · 2 Jan' },
  { id: 'v2', category: 'Catering', name: 'Shahi Rasoi', status: 'booked', quote: 720000, paid: 200000, rating: 5, contact: 'Imran Qureshi', phone: '+91 94140 12xxx', functions: ['mehendi', 'sangeet', 'wedding', 'reception'], nextStep: 'Tasting · Sat 12 Dec' },
  { id: 'v3', category: 'Decor', name: 'Marigold Decor', status: 'booked', quote: 480000, paid: 240000, rating: 4, functions: ['haldi', 'mehendi', 'sangeet', 'wedding'], nextStep: '2nd instalment overdue' },
  { id: 'v4', category: 'Photography', name: 'Studio Lumière', status: 'quote', quote: 480000, rating: 5, contact: 'Rohan Desai', phone: '+91 98201 55410', instagram: '@studiolumiere.in', functions: ['sangeet', 'wedding', 'reception'], nextStep: 'Decide by 20 Dec', inclusions: 'All 5 functions, drone at Sangeet', deliverables: '600 edited photos, 2 albums, 8-min film', note: "Meera loves their candid style. Ask if the drone fee can be waived since Rambagh restricts drones." },
  { id: 'v5', category: 'Photography', name: 'Candid Pheras', status: 'quote', quote: 360000, rating: 4, instagram: '@candidpheras', functions: ['wedding'], nextStep: 'Reception costs ₹60,000 extra', inclusions: 'Haldi to Wedding', deliverables: '450 photos, 1 album, 4-min film' },
  { id: 'v6', category: 'Photography', name: 'Wanderframe', status: 'quote', quote: 550000, rating: 4, instagram: '@wanderframe.co', functions: [], nextStep: 'Over budget', inclusions: 'All functions + pre-wedding shoot', deliverables: '800 photos, 3 albums, 12-min film' },
  { id: 'v7', category: 'Music', name: 'DJ Nikhil', status: 'contacted', quote: 120000, rating: 4, functions: ['sangeet', 'reception'], nextStep: 'Call on Thu' },
  { id: 'v8', category: 'Mehendi', name: 'Henna by Rukhsar', status: 'researching', rating: 4, functions: ['mehendi'], nextStep: 'Ask for quote' },
  { id: 'v9', category: 'Music', name: 'Jaipur Brass Band', status: 'researching', rating: 3, functions: ['wedding'], nextStep: 'Watch baraat videos' },
  { id: 'v10', category: 'Catering', name: 'Royal Feast Co.', status: 'rejected', quote: 910000, rating: 2, functions: [], nextStep: 'Too expensive' },
];

export const documents: T.Doc[] = [
  { id: 'd1', folder: 'Contracts', name: 'Rambagh Palace contract.pdf', size: '2.4 MB', added: '2026-07-02', owner: 'aarav', visibility: 'shared' },
  { id: 'd2', folder: 'Contracts', name: 'Shahi Rasoi agreement.pdf', size: '880 KB', added: '2026-10-11', owner: 'meera', visibility: 'shared' },
  { id: 'd3', folder: 'Contracts', name: 'Studio Lumière v2 (unsigned).pdf', size: '1.1 MB', added: '2026-12-02', owner: 'meera', visibility: 'shared' },
  { id: 'd4', folder: 'Receipts', name: 'Marigold Decor instalment 1.jpg', size: '420 KB', added: '2026-10-20', owner: 'aarav', visibility: 'shared' },
  { id: 'd5', folder: 'Receipts', name: 'Boxburn membership.pdf', size: '210 KB', added: '2026-09-12', owner: 'aarav', visibility: 'private' },
  { id: 'd6', folder: 'IDs', name: 'Aarav passport.pdf', size: '1.8 MB', added: '2026-08-01', owner: 'aarav', visibility: 'private' },
  { id: 'd7', folder: 'Registration', name: 'Notice of intended marriage.pdf', size: '640 KB', added: '2026-12-01', owner: 'aarav', visibility: 'shared' },
];
export const registration: T.Registration = {
  route: 'Special Marriage Act',
  office: 'Sub-Registrar office, Jaipur',
  steps: [
    { name: 'Notice filed', date: '2026-12-01', done: true },
    { name: '30-day notice period ends', date: '2026-12-31', done: false },
    { name: 'Registration appointment', date: '2027-01-08', done: false },
  ],
  documents: [
    { name: 'Age proof · both', uploaded: true }, { name: 'Address proof · both', uploaded: true },
    { name: 'Passport photos (4 each)', uploaded: false }, { name: 'Affidavit of marital status', uploaded: false },
  ],
  witnesses: ['Kabir Malhotra', 'Rhea Kapoor'],
};

export const challenge: T.Challenge = {
  owner: 'aarav', name: 'Forever Challenge', day: 17, length: 75, startDate: '2026-11-21', endDate: '2027-02-03', mode: 'Steady', graceLeft: 3,
  rules: [
    { id: 'r1', label: 'Workout', detail: '45 min · gym', kind: 'check' },
    { id: 'r2', label: 'Outdoor workout', detail: '45 min, any weather', kind: 'check' },
    { id: 'r3', label: 'Diet plan followed', detail: 'No refined sugar', kind: 'check' },
    { id: 'r4', label: 'No alcohol', detail: '', kind: 'check' },
    { id: 'r5', label: 'Read 10 pages', detail: 'Atomic Habits · p. 142', kind: 'check' },
    { id: 'r6', label: 'Progress photo', detail: 'Private to you', kind: 'photo' },
    { id: 'r7', label: 'Water', detail: '3.5 L', kind: 'water' },
  ],
  today: { r1: true, r3: true, r4: true },
  waterMl: 2250, waterTargetMl: 3500,
  history: Array.from({ length: 75 }, (_, i) => (i < 16 ? (i === 9 ? 'grace' : 'done') : i === 16 ? 'today' : 'future')),
  streak: 14, best: 14, restarts: 1,
  weightKg: [{ day: 1, kg: 81.4 }, { day: 4, kg: 81.0 }, { day: 7, kg: 80.3 }, { day: 10, kg: 79.9 }, { day: 13, kg: 79.4 }, { day: 17, kg: 78.6 }],
  partnerSummary: { member: 'meera', done: 5, total: 5 },
};

export const grooming = {
  routines: [
    { title: 'Facial', when: '10 days before Mehendi', owner: 'meera' },
    { title: 'Hair spa', when: 'Weekly until the wedding', owner: 'meera' },
    { title: 'Beard shaping', when: '3 days before Haldi', owner: 'aarav' },
    { title: 'Manicure & pedicure', when: '2 days before Mehendi', owner: 'aarav' },
  ] as T.GroomingRoutine[],
  appointments: [
    { title: 'Dermatologist', date: '2026-12-14', time: '11:30 AM', place: 'Skin Clinic, C-Scheme', owner: 'aarav' },
    { title: 'Makeup trial', date: '2027-01-23', time: '10:00 AM', place: 'Studio Aanya', owner: 'meera' },
    { title: 'Salon · haircut', date: '2027-02-06', time: '5:00 PM', place: 'Looks, MI Road', owner: 'aarav' },
  ] as T.Appointment[],
  outfits: [
    { functionId: 'haldi', owner: 'aarav', outfit: 'Yellow cotton kurta', accessories: 'Kolhapuri chappals', status: 'ready' },
    { functionId: 'sangeet', owner: 'aarav', outfit: 'Midnight blue bandhgala', accessories: 'Brooch, pocket square', fitting: '2027-01-09', status: 'fitting' },
    { functionId: 'wedding', owner: 'aarav', outfit: 'Ivory sherwani with gold zardozi', accessories: 'Safa, mojaris, kalgi', fitting: '2027-01-09', status: 'ordered' },
    { functionId: 'reception', owner: 'aarav', outfit: 'Black tuxedo', accessories: 'Bow tie, cufflinks', fitting: '2027-01-12', status: 'idea' },
  ] as T.OutfitPlan[],
};

export const habits: T.Habit[] = [
  { id: 'h1', owner: 'aarav', title: 'Sleep by 11 PM', streak: 6, week: [true, true, false, true, true, true, true] },
  { id: 'h2', owner: 'aarav', title: 'Read 10 pages', streak: 17, week: [true, true, true, true, true, true, true] },
  { id: 'h3', owner: 'aarav', title: 'Call parents', streak: 2, week: [false, true, false, false, true, true, false] },
];
export const goals: T.Goal[] = [
  { id: 'gl1', owner: 'aarav', title: 'Reach 76 kg', current: 78.6, target: 76, unit: 'kg', visibility: 'private', milestones: ['80 kg ✓', '78 kg', '76 kg'] },
  { id: 'gl2', owner: 'aarav', title: 'Learn the Sangeet routine', current: 3, target: 8, unit: 'sessions', visibility: 'private', milestones: [] },
  { id: 'gl3', owner: 'both', title: 'Save ₹5L for home', current: 320000, target: 500000, unit: '₹', visibility: 'shared', milestones: ['₹1L', '₹3L ✓', '₹5L'] },
  { id: 'gl4', owner: 'both', title: 'Learn our first dance', current: 4, target: 8, unit: 'sessions', visibility: 'shared', milestones: [] },
];
export const journal: T.JournalEntry[] = [
  { id: 'j1', owner: 'aarav', date: '2026-12-07', text: "Papa wants to add forty more people from the old Kanpur side and I said no before I'd even heard him out. Meera handled it better: she asked who actually mattered to him, and it was really six families. Note to self: listen first." },
  { id: 'j2', owner: 'aarav', date: '2026-12-03', text: 'Day 12 of the challenge. Outdoor workout in the rain. Felt ridiculous and great.' },
];

export const shopping: T.ShoppingItem[] = [
  { id: 's1', title: 'Ivory sherwani with zardozi', list: 'Outfits', forMember: 'aarav', functionId: 'wedding', price: 145000, status: 'ordered', tint: '#EFE4D3' },
  { id: 's2', title: 'Midnight blue bandhgala', list: 'Outfits', forMember: 'aarav', functionId: 'sangeet', price: 38000, status: 'altered', tint: '#1E3A5F' },
  { id: 's3', title: 'Reception lehenga', list: 'Outfits', forMember: 'meera', functionId: 'reception', price: 210000, status: 'shortlisted', tint: '#E8C7D2' },
  { id: 's4', title: 'Polki choker set', list: 'Jewellery', forMember: 'meera', functionId: 'wedding', price: 320000, status: 'bought', tint: '#D8C08A' },
  { id: 's5', title: 'Engraved watch for Meera', list: 'Gifts', forMember: 'meera', price: 42000, status: 'ordered', hiddenFrom: 'meera', tint: '#C9C3BA' },
  { id: 's6', title: 'Silver kada for Papa', list: 'Gifts', forMember: 'Papa', price: 18000, status: 'idea', tint: '#D9D9D9' },
  { id: 's7', title: 'Brass diyas (200)', list: 'Return gifts', forMember: 'Guests', functionId: 'wedding', price: 60000, status: 'shortlisted', tint: '#C9A15B' },
  { id: 's8', title: 'Silk sarees for aunts (6)', list: 'Trousseau', forMember: 'Family', price: 84000, status: 'bought', tint: '#7B4B7A' },
];
export const boards: T.Board[] = [
  { id: 'b1', title: 'Mehendi decor', functionId: 'mehendi', owner: 'both', images: [
    { id: 'm1', caption: 'Marigold canopy', tint: '#E0B23C', ratio: 1.3, reactions: { aarav: 'heart', meera: 'heart' } },
    { id: 'm2', caption: 'Floor cushions in pastels', tint: '#D98BA0', ratio: 0.8, reactions: { aarav: 'maybe', meera: 'heart' } },
    { id: 'm3', caption: 'Hanging glass lanterns', tint: '#7A8B6F', ratio: 1.1, reactions: { meera: 'heart' } },
    { id: 'm4', caption: 'Swing for the bride', tint: '#F3E6C8', ratio: 1.4, reactions: { aarav: 'no', meera: 'maybe' } },
    { id: 'm5', caption: 'Rajasthani puppets', tint: '#B5584A', ratio: 0.9, reactions: {} },
  ] },
  { id: 'b2', title: 'Sangeet stage', functionId: 'sangeet', owner: 'both', images: [
    { id: 'n1', caption: 'Amber wash lighting', tint: '#C77B2E', ratio: 0.75, reactions: { aarav: 'heart', meera: 'heart' } },
    { id: 'n2', caption: 'Mirror-work backdrop', tint: '#1E4D7A', ratio: 1.2, reactions: { aarav: 'heart' } },
    { id: 'n3', caption: 'Thrust stage with ramp', tint: '#2E2A26', ratio: 1, reactions: { meera: 'maybe' } },
  ] },
  { id: 'b3', title: 'Bridal jewellery', functionId: 'wedding', owner: 'meera', images: [
    { id: 'j1', caption: 'Polki choker', tint: '#D8C08A', ratio: 1, reactions: { meera: 'heart' } },
    { id: 'j2', caption: 'Maang tikka, uncut', tint: '#C9A15B', ratio: 1.3, reactions: { meera: 'heart' } },
  ] },
  { id: 'b4', title: 'Outfit reveal', owner: 'meera', hiddenFrom: 'aarav', hiddenUntil: '2027-02-14', images: [] },
];

export const memories: T.Memory[] = [
  { id: 'mm1', date: 'Mar 2022', place: 'Bengaluru', title: 'First met', story: "A friend's rooftop birthday in Indiranagar. Aarav spilled chai on Meera's sketchbook and offered to buy a new one.", tint: '#EFE4D8', hasPhoto: false },
  { id: 'mm2', date: 'Apr 2022', place: 'Church Street', title: 'First date', story: 'Two hours at Blossom Book House, then masala dosa at midnight.', tint: '#E6EBE1', hasPhoto: true },
  { id: 'mm3', date: 'Oct 2025', place: 'Udaipur', title: 'The proposal', story: 'Sunset boat on Lake Pichola. Meera said yes before Aarav finished the sentence.', tint: '#F3E7CC', hasPhoto: true },
  { id: 'mm4', date: '12 Mar 2026', place: 'Jaipur', title: 'Roka', story: "Both families, one very long lunch, and Nani's blessing.", tint: '#EDE3EC', hasPhoto: true },
  { id: 'mm5', date: 'Aug 2026', place: 'Jaipur', title: 'Engagement', story: 'Rings exchanged under fairy lights at the family home.', tint: '#E1ECEB', hasPhoto: false },
];
export const onThisDay = { year: 2023, text: 'Your first trip together, to Coorg. Meera got lost looking for filter coffee.' };

export const decisions: T.Decision[] = [
  { id: 'dc1', question: 'Where do we hold the wedding?', options: ['Rambagh Palace', 'ITC Rajputana', 'Samode Palace'], chosen: 0, decidedBy: ['aarav', 'meera'], date: '2026-06-01', reason: 'Lawns fit the Sangeet and the pheras; both families can stay nearby.', linked: 'Vendor · Rambagh Palace' },
  { id: 'dc2', question: 'Which caterer?', options: ['Shahi Rasoi', 'Royal Feast Co.'], chosen: 0, decidedBy: ['meera'], date: '2026-10-11', reason: '₹1.9L cheaper and the Jain menu was better at tasting.', linked: 'Vendor · Shahi Rasoi' },
  { id: 'dc3', question: 'Guest cut-off for the Wedding', options: ['350', '412', '500'], chosen: 1, decidedBy: ['aarav', 'meera'], date: '2026-11-20', reason: "Papa's six families added; no plus-ones for colleagues.", linked: 'Guests' },
  { id: 'dc4', question: 'Registration route', options: ['Special Marriage Act', 'Hindu Marriage Act'], chosen: 0, decidedBy: ['aarav', 'meera'], date: '2026-11-28', reason: 'Simpler paperwork for us; the ceremony stays traditional.', linked: 'Documents · Registration' },
];

export const trip: T.Trip = {
  destination: 'Bali', from: '2027-02-18', to: '2027-02-26', budget: 350000, booked: 215000,
  days: [
    { day: 'Thu 18 Feb', title: 'Fly to Denpasar', items: ['6E 1601 DEL → DPS, 11:40 PM', 'Private transfer to Ubud'] },
    { day: 'Fri 19 Feb', title: 'Ubud', items: ['Check in · Hanging Gardens', 'Campuhan Ridge walk at sunset'] },
    { day: 'Sat 20 Feb', title: 'Ubud', items: ['Tegallalang rice terraces', 'Couples spa'] },
    { day: 'Mon 22 Feb', title: 'Nusa Penida', items: ['Day boat · Kelingking beach', 'Snorkel at Crystal Bay'] },
    { day: 'Tue 23 Feb', title: 'Uluwatu', items: ['Check in · Alila Uluwatu', 'Kecak dance at the temple'] },
    { day: 'Fri 26 Feb', title: 'Fly home', items: ['DPS → DEL, 9:15 AM'] },
  ],
  packing: {
    mine: [{ item: 'Swimwear', packed: true }, { item: 'Linen shirts', packed: true }, { item: 'Sunscreen', packed: false }],
    partner: [{ item: 'Beach dresses', packed: true }, { item: 'Sun hat', packed: true }, { item: 'Sandals', packed: false }],
    shared: [{ item: 'Adapters', packed: false }, { item: 'Snorkel masks', packed: true }, { item: 'First-aid kit', packed: false }],
  },
  documents: [{ name: 'Passports (valid till 2031)', done: true }, { name: 'Visa on arrival fee (IDR 500,000 each)', done: false }, { name: 'Travel insurance', done: false }, { name: 'Hotel vouchers', done: true }],
};

export const notifications: T.Notification[] = [
  { id: 'n1', by: 'sushma', text: 'Confirmed 12 guests for the Wedding', ago: '12 min ago', read: false },
  { id: 'n2', by: 'meera', text: 'Added a quote from Studio Lumière (₹4,80,000)', ago: '1 h ago', read: false },
  { id: 'n3', by: 'kabir', text: "Completed 'Book dhol players shortlist'", ago: 'Yesterday', read: true },
];
export const activity: T.Activity[] = [
  { by: 'sushma', text: "confirmed 12 guests on the bride's side", ago: '2h ago' },
  { by: 'meera', text: 'added a quote from Studio Lumière', ago: '5h ago' },
  { by: 'kabir', text: "completed 'Book dhol players'", ago: 'Yesterday' },
  { by: 'aarav', text: 'logged ₹10,200 for November PT', ago: 'Yesterday' },
];
export const presence = { member: 'meera' as T.MemberId, module: 'Budget' };
export const insights: T.Insight[] = [
  { scope: 'events', severity: 'warn', text: 'The Sangeet is at 54% with the playlist task overdue.' },
  { scope: 'events', severity: 'warn', text: 'The Reception has no décor vendor booked yet.' },
  { scope: 'budget', severity: 'warn', text: 'Body & Grooming is fully allotted and 56% spent.' },
  { scope: 'budget', severity: 'info', text: 'Marriage Food has a ₹4,50,000 budget but no items yet.' },
  { scope: 'guests', severity: 'info', text: '96 guests are still pending; 41 on the bride\'s side.' },
];
export const readiness = { overall: 42, change: 6, modules: [
  { label: 'Venue & vendors', pct: 80 }, { label: 'Guests', pct: 55 }, { label: 'Outfits', pct: 30 }, { label: 'Documents', pct: 20 },
] };

export const ai: T.AISuggestion[] = [
  { prompt: "What's left before the Sangeet?", answer: "9 open tasks for the Sangeet; 2 are overdue. Three aren't in your plan yet, so I've drafted them and split them by who's carrying less this week.",
    tasks: [{ title: 'Print Sangeet running order for emcee', owner: 'aarav', due: '2027-02-05' }, { title: 'Confirm sound check slot with DJ Nikhil', owner: 'meera', due: '2027-02-08' }, { title: 'Collect costumes for family acts', owner: 'kabir', due: '2027-02-10' }],
    draft: { to: 'Studio Lumière', channel: 'WhatsApp', body: "Hi Rohan, thank you for the quote. We'd love to work with you for 10–15 Feb 2027 in Jaipur. Could you hold these dates until 20 Dec while we confirm the drone add-on for the Sangeet? — Aarav & Meera" } },
  { prompt: "Who hasn't RSVP'd for the Reception?", answer: "96 guests are still pending for the Reception: 41 on Meera's side, 38 on Aarav's, 17 friends. Meera's mother is following up on her side. Want me to draft a WhatsApp reminder for the other 55?" },
  { prompt: 'Split remaining tasks fairly', answer: "There are 23 open tasks this month. A fair split by effort puts 11 with Aarav, 9 with Meera and 3 shared. I'd move 'Confirm pandit timings' to Aarav, since Meera has three fittings next week." },
];

export const homeSpace: T.HomeSpace = {
  month: 'June 2027', householdBudget: 140000, spentThisMonth: 86400,
  bills: [{ name: 'Electricity · BESCOM', amount: 3240, due: '2027-06-20', auto: false }, { name: 'Broadband', amount: 1179, due: '2027-06-25', auto: true }, { name: 'Health insurance', amount: 28500, due: '2027-07-03', auto: false }],
  savings: [{ title: 'Save ₹5L for home', current: 320000, target: 500000 }, { title: 'Emergency fund · 6 months', current: 210000, target: 450000 }, { title: 'Japan, Nov 2027', current: 60000, target: 250000 }],
  dates: [{ title: "Sushma aunty's birthday", date: '2027-06-22', who: "Meera's mother" }, { title: "Kabir's birthday", date: '2027-08-09', who: 'Cousin' }, { title: 'First anniversary', date: '2028-02-14', who: 'Both' }],
  setup: [{ item: 'Joint bank account', done: true }, { item: 'Update address on Aadhaar', done: true }, { item: 'Marriage certificate copies (×5)', done: false }, { item: 'Add Meera as insurance nominee', done: false }, { item: 'Buy a sofa (shortlist of 3)', done: false }],
};
