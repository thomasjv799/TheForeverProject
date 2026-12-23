// Shared types for every UI variant. Mirrors docs/API.md.
// No backend yet: each app imports the mock data in ./data.ts and keeps its own client state.

export type ID = string;
export type ISODate = string; // "2027-01-30"
export type MemberId = 'thomas' | 'helena' | 'amma' | 'jerin';
export type Visibility = 'private' | 'shared';
/** A My space goal, habit or grooming item (ADR 0006): the other partner reads a Visible one, read-only; a Private one only counts in their status. */
export type MySpaceVisibility = 'visible' | 'private';
export type Side = 'bride' | 'groom' | 'friends';
export type WeddingSide = 'bride' | 'groom';
export type RSVP = 'yes' | 'no' | 'maybe' | 'pending';

export interface Member {
  id: MemberId;
  name: string;
  short: string;
  initials: string;
  color: string;
  role: 'owner' | 'family_coordinator' | 'helper';
  scope: string;
  /** A Partner's side of the wedding (#64); null or left out until said. It only names the parts of the budget. */
  weddingSide?: WeddingSide | null;
}

export interface Workspace {
  couple: [MemberId, MemberId];
  weddingDate: ISODate;
  weddingTime: string;          // "11:00" (24h, local IST) for live countdowns
  weddingDateTime: string | null; // ISO with offset, e.g. "2027-01-30T11:00:00+05:30"; derived from The wedding; null while it is unmarked or undated
  weddingFunctionId: ID | null; // the Function that is The wedding (its venue is the wedding's venue); null until the couple marks one
  place: string;                // "Poonthoppu, Alappuzha"
  today: ISODate;               // fixed "now" for date maths in the mockups
  tagline: string;
  tradition: string;            // "Kerala Christian (Latin Catholic)"
}

/** A wedding function or church milestone. guestEvent = guests are invited and RSVP to it. */
export interface WeddingFunction {
  id: ID;
  name: string;
  subtitle: string;             // e.g. "Manasammatham", "Holy Matrimony"
  date: ISODate | '';            // '' while it is not fixed yet
  time: string;                 // '' while it is not fixed yet
  venue: string;
  color: string;
  dressCode: string;
  swatches: [string, string, string];
  invited: number;
  confirmed: number;
  readiness: number;            // 0-100
  status: 'done' | 'upcoming';
  guestEvent: boolean;
}

export interface CalendarEvent {
  id: ID;
  title: string;
  date: ISODate;
  time?: string;
  place?: string;
  who: MemberId[];
  functionId?: ID;
}

/** Slots run in time order, untimed ones last; `position` orders those at the same time. */
export interface RunSheetItem { id: ID; position: number; time: string; segment: string; note: string; owner: MemberId | string; status: 'confirmed' | 'draft' | 'pending'; }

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
  /** `id` is set when the task comes from the API, which addresses subtasks and comments by id. */
  subtasks: { id?: ID; title: string; done: boolean }[];
  comments: { id?: ID; by: MemberId; text: string; ago: string }[];
  activity: string[];
  visibility: Visibility;
  /** When it was done: set with status `done`, gone when it's reopened. */
  completedAt?: string;
}

// Budget follows Thomas's Google Sheets template:
// Budget line | Budget | Expense / Item | Amount | Amount spent | Total | Notes | Source  (+ user-added columns)
/** `sourceId` names one of the workspace's Sources (#34), or none. */
export interface Payment { id: ID; spent: number; note: string; sourceId: ID | null; custom: Record<string, string>; }
export interface BudgetItem { id: ID; name: string; amount: number; payments: Payment[]; }
/** `budget` is the line's planned amount. `ownerId` makes it that Partner's personal budget (#35); still on the sheet and in every total. */
export interface BudgetCategory { id: ID; name: string; budget: number; note?: string; ownerId?: MemberId; items: BudgetItem[]; }
/** The combined Target and each Partner's personal Target (#35); null when not set. Planned amounts are summed from the lines. */
export interface BudgetTargets { combined: number | null; personal: Partial<Record<MemberId, number | null>>; }
export interface BudgetColumn { key: 'amount' | 'spent' | 'total' | 'note' | 'source' | string; label: string; visible: boolean; custom: boolean; /** Set when the column comes from the API. */ id?: ID; }
/** Where money comes from (#34). `side` links the seeded family sources to a coordinator's side, kept through renames. */
export interface Source { id: ID; name: string; side: 'bride' | 'groom' | null; }
/** What a Source pledged; `amount` is null while not known. */
export interface Contribution { id: ID; sourceId: ID; amount: number | null; }
export interface UpcomingPayment { id: ID; vendor: string; instalment: string; amount: number; due: ISODate; }

/** Everything on a guest is editable in the UI, including last-minute changes. */
export interface Guest {
  id: ID;
  name: string;
  household: string;
  headcount: number;
  side: Side;
  relation: string;
  parish?: string;
  city: string;
  tags: string[];
  diet: 'Non-veg' | 'Veg' | 'Vegan' | 'No beef' | 'No pork';
  allergies?: string;
  phone: string;
  rsvp: Record<string, RSVP>;   // functionId (guest events only) -> RSVP
  accommodation: { needed: false } | { needed: true; hotelId?: ID; room?: string; nights?: string; checkIn?: ISODate; checkOut?: ISODate };
  pickup: { needed: false } | { needed: true; mode: 'train' | 'flight' | 'bus' | 'car'; number?: string; date?: ISODate; time?: string; at?: string };
  notes?: string;
}

export interface Hotel { id: ID; name: string; totalRooms: number; rooms: string[]; distance: string; /** Rooms taken across every guest (the API's count). */ occupied?: number; }
export interface Transport { guestId: ID; car: string; driver: string; status: 'assigned' | 'en route' | 'unassigned' | 'done'; }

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
  /** The API's instalments, and its balance (quote − paid). */
  payments?: VendorPayment[];
  balance?: number;
}
export interface VendorPayment { id: ID; instalment?: string; amount: number; due: ISODate; paidOn: ISODate | null; }

export interface Doc { id: ID; folder: 'Contracts' | 'Receipts' | 'IDs' | 'Church' | 'Registration' | 'Other'; name: string; size: string; added: ISODate; owner: MemberId; visibility: Visibility; }
export interface Registration {
  route: string;
  parish: string;
  office: string;
  steps: { name: string; date: ISODate; done: boolean; note?: string }[];
  documents: { name: string; uploaded: boolean }[];
  witnesses: string[];
}

/** Forever Challenge. Mandatory rules are fixed for everyone; the rest are the user's own and fully editable. */
export interface ChallengeRule { id: ID; label: string; detail: string; kind: 'check' | 'water'; mandatory: boolean; }
export interface DayLog { date: ISODate; done: Record<ID, boolean>; waterMl: number; note?: string; status: 'done' | 'partial' | 'grace' | 'missed' | 'today' | 'future'; }
export interface Challenge {
  owner: MemberId;
  name: string;
  day: number;
  length: number;
  startDate: ISODate;
  endDate: ISODate;
  mode: 'Flexible' | 'Steady' | 'Hard';  // Flexible = no restarts; Steady = grace days; Hard = restart on a miss
  modeHelp: Record<'Flexible' | 'Steady' | 'Hard', string>;
  graceLeft: number;
  rules: ChallengeRule[];
  waterTargetMl: number;               // 2500, mandatory
  log: DayLog[];                       // one entry per challenge day (length = length); past days are clickable
  weeklyPhotos: { week: number; date: ISODate; url?: string; uploaded: boolean }[];
  streak: number;
  best: number;
  restarts: number;
  weightKg: { day: number; kg: number }[];
  partnerSummary: { member: MemberId; done: number; total: number };
}

export interface GroomingRoutine { id: ID; title: string; when: string; owner: MemberId; done?: boolean; visibility: MySpaceVisibility; }
export interface Appointment { id: ID; title: string; date: ISODate; time: string; place: string; owner: MemberId; visibility: MySpaceVisibility; }
export interface OutfitPlan { id: ID; functionId: ID; owner: MemberId; outfit: string; accessories: string; fitting?: ISODate; status: 'idea' | 'ordered' | 'trial' | 'alteration' | 'ready'; }

/** Habits and goals carry explicit periods and dates. */
export interface Habit { id: ID; owner: MemberId; title: string; cadence: 'daily' | 'weekly' | 'monthly'; startDate: ISODate; visibility: MySpaceVisibility; streak: number; history: { date: ISODate; done: boolean }[]; }
/** A Shared goal (owner 'both') has visibility 'shared'; every other goal is Visible or Private. */
export interface Goal { id: ID; owner: MemberId | 'both'; title: string; current: number; /** Null: tracked by milestones only. */ target: number | null; /** Where current was when the goal was set; null when not known. */ start?: number | null; unit: string; visibility: MySpaceVisibility | 'shared'; startDate: ISODate; targetDate: ISODate; period: string; milestones: { label: string; date: ISODate; done: boolean }[]; }
export interface JournalEntry { id: ID; owner: MemberId; date: ISODate; text: string; }

/**
 * Shopping. Stages run Idea -> Ordered -> Trial -> Alteration -> Ready (bought / collected).
 * Ready items move to their own "Bought" area. Rentals carry pickup and return dates.
 */
export type ShoppingStage = 'idea' | 'ordered' | 'trial' | 'alteration' | 'ready';
export interface ShoppingItem {
  id: ID;
  title: string;
  list: 'Outfits' | 'Jewellery' | 'Gifts' | 'Church & ceremony' | 'Return gifts';
  forMember: MemberId | string;
  functionId?: ID;
  price: number;
  stage: ShoppingStage;
  store?: string;
  photo?: string;             // data URL or URL; tint is the fallback
  tint: string;
  hiddenFrom?: MemberId;
  receipt?: { name: string; url?: string; amount?: number };
  pickupDate?: ISODate;
  trialDate?: ISODate;
  rental?: { pickup: ISODate; return: ISODate; deposit?: number };
  /** The day a surprise shows (API). */
  hiddenUntil?: ISODate;
  /** Who added it (API); only they can make it a surprise. */
  createdBy?: MemberId;
}

export interface InspoImage { id: ID; caption: string; tint: string; ratio: number; reactions: Partial<Record<MemberId, 'heart' | 'maybe' | 'no'>>; }
export interface Board { id: ID; title: string; functionId?: ID; hiddenFrom?: MemberId; hiddenUntil?: ISODate; owner: MemberId | 'both'; images: InspoImage[]; }

export interface Memory { id: ID; date: string; place: string; title: string; story: string; tint: string; photo?: string; }
export type DecisionLinkType = 'vendor' | 'function' | 'task' | 'budgetCategory';
export interface DecisionOption { id: ID; label: string; }
export interface Decision {
  id: ID; question: string; options: DecisionOption[];
  /** The option they chose, by id; null while the decision is open. A date goes with it. */
  chosenOptionId: ID | null; date: ISODate | null;
  /** The Partners who decide it. */
  deciders: MemberId[]; reason: string;
  /** What it is about; the API sends the item's name as `label`. */
  link: { type: DecisionLinkType; id: ID; label?: string } | null;
  /** From the API: when it last changed, so an edit made from an older copy can be refused. */
  updatedAt?: string;
}

export interface ResearchItem { id: ID; title: string; kind: 'destination' | 'stay' | 'activity' | 'flight' | 'other'; link?: string; notes: string; price?: number; status: 'idea' | 'shortlisted' | 'booked' | 'dropped'; votes: Partial<Record<MemberId, 'up' | 'down'>>; }
export interface Trip {
  destination: string; decided: boolean; from: ISODate; to: ISODate; budget: number; booked: number;
  days: { id: ID; date: ISODate; title: string; items: string[] }[];
  research: ResearchItem[];
  packing: Record<'mine' | 'partner' | 'shared', { item: string; packed: boolean }[]>;
  documents: { name: string; done: boolean }[];
}

export interface Notification { id: ID; by: MemberId; text: string; ago: string; read: boolean; }
/** `via`: the MCP client a change came through ("Claude Desktop"); absent for changes made in the app (#20). */
export interface Activity { by: MemberId; text: string; ago: string; via?: string; }
/** An MCP client a member connected (docs/api/mcp.md); the caller's own only. */
export type McpScope = 'workspace:read' | 'workspace:write' | 'myspace' | 'files:write' | 'workspace:delete';
export interface Connection { id: ID; clientName: string; scopes: McpScope[]; connectedAt: string; lastUsedAt: string | null; }
/** A member's private calendar feed link (#22). `url` is only there right after it's made: the server keeps just a hash. */
export interface CalendarFeed { createdAt: string; lastFetchedAt: string | null; url?: string; }
/** The Slack check-in for the Forever Challenge (#64). `available`: the server has its Slack app; `askHour` is 0-23 in India. */
export interface SlackCheckin { available: boolean; link: { askHour: number; linkedAt: string } | null; }
/** A one-time code to link Slack with: the person sends `message` to the bot before `expiresAt`. Shown only when it's made. */
export interface SlackCode { code: string; message: string; expiresAt: string; }
/** A member's email alerts (#64): how many days before a date of each kind, and other days for single items. */
export type AlertKind = 'task' | 'vendor_payment' | 'function' | 'shopping';
export type AlertDays = Record<AlertKind, number[]>;
/** Someone a Partner added to their alerts. `confirmBy`: until when the link in their latest confirmation email works; null if none is out. */
export interface AlertRecipient { id: ID; name: string; email: string; state: 'waiting' | 'receiving' | 'paused' | 'unsubscribed'; paused: boolean; confirmBy: string | null; }
/** `available`: the server is set up to send. `kinds`: what the member's role can be alerted about. `toSelf`: their own address gets them too. */
export interface Alerts { available: boolean; email: string; kinds: AlertKind[]; enabled: boolean; days: AlertDays; items: { kind: AlertKind; itemId: ID; days: number[] }[]; toSelf: boolean; recipients: AlertRecipient[]; }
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
