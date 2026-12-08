// Shared types for every UI variant. Mirrors docs/API.md.
// No backend yet: each app imports the mock data in ./data.ts and keeps its own client state.

export type ID = string;
export type ISODate = string; // "2027-02-14"
export type MemberId = 'aarav' | 'meera' | 'sushma' | 'kabir';
export type Visibility = 'private' | 'summary' | 'shared';
export type Side = 'bride' | 'groom' | 'friends';
export type RSVP = 'yes' | 'no' | 'maybe' | 'pending';

export interface Member {
  id: MemberId;
  name: string;
  short: string;
  initials: string;
  color: string;
  role: 'owner' | 'family_coordinator' | 'helper';
  scope: string;
}

export interface Workspace {
  couple: [MemberId, MemberId];
  weddingDate: ISODate;
  city: string;
  today: ISODate; // fixed "now" for the mockups
  tagline: string;
}

export interface WeddingFunction {
  id: ID;
  name: string;
  date: ISODate;
  time: string;
  venue: string;
  color: string;
  dressCode: string;
  swatches: [string, string, string];
  invited: number;
  confirmed: number;
  readiness: number; // 0-100
  status: 'done' | 'upcoming';
}

export interface CalendarEvent {
  id: ID;
  title: string;
  date: ISODate;
  time?: string;
  place?: string;
  who: MemberId[];
  functionId?: ID; // set when this is one of the wedding functions
}

export interface RunSheetItem { time: string; segment: string; note: string; owner: MemberId | string; status: 'confirmed' | 'draft' | 'pending'; }

export interface Task {
  id: ID;
  title: string;
  owners: MemberId[];
  functionId?: ID;
  due: ISODate;
  status: 'todo' | 'doing' | 'done';
  priority: 'high' | 'medium' | 'low';
  bucket: '6+ months' | '3-6 months' | '1-3 months' | 'Final month' | 'Wedding week';
  module: string;
  description?: string;
  subtasks: { title: string; done: boolean }[];
  comments: { by: MemberId; text: string; ago: string }[];
  activity: string[];
  visibility: Visibility;
}

// Budget follows Thomas's Google Sheets template:
// Budget line | Budget | Expense / Item | Amount | Amount spent | Total | Notes | Source  (+ user-added columns)
export interface Payment { id: ID; spent: number; note: string; source: string; custom: Record<string, string>; }
export interface BudgetItem { id: ID; name: string; amount: number; payments: Payment[]; }
export interface BudgetCategory { id: ID; name: string; budget: number; note?: string; items: BudgetItem[]; }
export interface BudgetColumn { key: 'amount' | 'spent' | 'total' | 'note' | 'source' | string; label: string; visible: boolean; custom: boolean; }
export interface Contribution { source: 'Couple' | "Bride's family" | "Groom's family"; amount: number; }
export interface UpcomingPayment { id: ID; vendor: string; instalment: string; amount: number; due: ISODate; }

export interface Guest {
  id: ID;
  name: string;
  household: string;
  headcount: number;
  side: Side;
  relation: string;
  city: string;
  tags: string[];
  diet: 'Veg' | 'Jain' | 'Vegan' | 'Non-veg';
  outOfTown: boolean;
  phone: string;
  rsvp: Record<string, RSVP>; // functionId -> RSVP
  room?: string;
  arrival?: { mode: 'train' | 'flight' | 'car'; number: string; time: string; at: string; date: ISODate };
}

export interface Hotel { id: ID; name: string; totalRooms: number; rooms: string[]; }
export interface Transport { guestId: ID; car: string; driver: string; status: 'assigned' | 'en route' | 'unassigned'; }

export interface Vendor {
  id: ID;
  category: string;
  name: string;
  status: 'researching' | 'contacted' | 'quote' | 'booked' | 'rejected';
  quote?: number;
  paid?: number;
  rating: number;
  contact?: string;
  phone?: string;
  instagram?: string;
  functions: ID[];
  nextStep: string;
  note?: string;
  inclusions?: string;
  deliverables?: string;
}

export interface Doc { id: ID; folder: 'Contracts' | 'Receipts' | 'IDs' | 'Registration' | 'Other'; name: string; size: string; added: ISODate; owner: MemberId; visibility: Visibility; }
export interface Registration {
  route: 'Special Marriage Act' | 'Hindu Marriage Act';
  office: string;
  steps: { name: string; date: ISODate; done: boolean }[];
  documents: { name: string; uploaded: boolean }[];
  witnesses: string[];
}

export interface ChallengeRule { id: ID; label: string; detail: string; kind: 'check' | 'water' | 'photo'; }
export interface Challenge {
  owner: MemberId;
  name: string;
  day: number;
  length: number;
  startDate: ISODate;
  endDate: ISODate;
  mode: 'Hard' | 'Steady';
  graceLeft: number;
  rules: ChallengeRule[];
  today: Record<ID, boolean>;
  waterMl: number;
  waterTargetMl: number;
  history: ('done' | 'grace' | 'missed' | 'today' | 'future')[]; // length 75
  streak: number;
  best: number;
  restarts: number;
  weightKg: { day: number; kg: number }[];
  partnerSummary: { member: MemberId; done: number; total: number };
}

export interface GroomingRoutine { title: string; when: string; owner: MemberId; }
export interface Appointment { title: string; date: ISODate; time: string; place: string; owner: MemberId; }
export interface OutfitPlan { functionId: ID; owner: MemberId; outfit: string; accessories: string; fitting?: ISODate; status: 'idea' | 'ordered' | 'fitting' | 'ready'; }

export interface Habit { id: ID; owner: MemberId; title: string; streak: number; week: boolean[]; }
export interface Goal { id: ID; owner: MemberId | 'both'; title: string; current: number; target: number; unit: string; visibility: Visibility; milestones: string[]; }
export interface JournalEntry { id: ID; owner: MemberId; date: ISODate; text: string; }

export interface ShoppingItem { id: ID; title: string; list: 'Outfits' | 'Jewellery' | 'Gifts' | 'Trousseau' | 'Return gifts'; forMember: MemberId | string; functionId?: ID; price: number; status: 'idea' | 'shortlisted' | 'ordered' | 'bought' | 'altered'; hiddenFrom?: MemberId; tint: string; }
export interface InspoImage { id: ID; caption: string; tint: string; ratio: number; reactions: Partial<Record<MemberId, 'heart' | 'maybe' | 'no'>>; }
export interface Board { id: ID; title: string; functionId?: ID; hiddenFrom?: MemberId; hiddenUntil?: ISODate; owner: MemberId | 'both'; images: InspoImage[]; }

export interface Memory { id: ID; date: string; place: string; title: string; story: string; tint: string; hasPhoto: boolean; }
export interface Decision { id: ID; question: string; options: string[]; chosen: number; decidedBy: MemberId[]; date: ISODate; reason: string; linked?: string; }
export interface Trip {
  destination: string; from: ISODate; to: ISODate; budget: number; booked: number;
  days: { day: string; title: string; items: string[] }[];
  packing: Record<'mine' | 'partner' | 'shared', { item: string; packed: boolean }[]>;
  documents: { name: string; done: boolean }[];
}

export interface Notification { id: ID; by: MemberId; text: string; ago: string; read: boolean; }
export interface Activity { by: MemberId; text: string; ago: string; }
export interface Insight { scope: 'events' | 'budget' | 'guests' | 'tasks'; severity: 'info' | 'warn'; text: string; }
export interface AISuggestion { prompt: string; answer: string; tasks?: { title: string; owner: MemberId; due: ISODate }[]; draft?: { to: string; channel: string; body: string }; }

export interface HomeSpace {
  month: string;
  householdBudget: number;
  spentThisMonth: number;
  bills: { name: string; amount: number; due: ISODate; auto: boolean }[];
  savings: { title: string; current: number; target: number }[];
  dates: { title: string; date: ISODate; who: string }[];
  setup: { item: string; done: boolean }[];
}
