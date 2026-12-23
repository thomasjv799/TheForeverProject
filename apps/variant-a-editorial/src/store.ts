import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import {
  tasks as seedTasks, calendar as seedEvents, budgetCategories, budgetColumns, guests as seedGuests,
  vendors as seedVendors, shopping as seedShopping, boards, challenge, habits as seedHabits, journal as seedJournal,
  trip as seedTrip, registration as seedReg, decisions as seedDecisions, notifications as seedNotifs, activity as seedActivity,
  upcomingPayments, goals as seedGoals, homeSpace, documents as seedDocs, grooming as seedGrooming, memories as seedMemories,
  functions as seedFunctions, runSheets as seedRunSheets, workspace as seedWorkspace, contributions as seedContributions, budgetTargets as seedTargets, sources as seedSources,
  hotels as seedHotels, transport as seedTransport, connections as seedConnections, alerts as seedAlerts, members as seedMembers, todayISO,
} from '@mock';
import type {
  Task, CalendarEvent, BudgetCategory, BudgetColumn, BudgetTargets, Guest, Vendor, ShoppingItem, MemberId, Habit, JournalEntry, Decision, Activity, Goal, Doc,
  ChallengeRule, DayLog, GroomingRoutine, Appointment, OutfitPlan, Memory, Trip, ResearchItem, Board,
  WeddingFunction, RunSheetItem, Workspace, Contribution, Source, Hotel, Transport, Connection, CalendarFeed, Alerts, AlertKind, AlertRecipient, SlackCheckin, SlackCode, Member, WeddingSide,
} from '@mock';
import { defaultPermissions } from './data/extra';
import { usesApi } from './data/source';
import { pickFile, prettySize } from './images';
import { sameTime, sortSheet } from './lib';
import * as tasksApi from '@data/tasksApi';
import * as calendarApi from '@data/calendarApi';
import * as budgetApi from '@data/budgetApi';
import * as guestsApi from '@data/guestsApi';
import * as logisticsApi from '@data/logisticsApi';
import * as vendorsApi from '@data/vendorsApi';
import * as documentsApi from '@data/documentsApi';
import * as shoppingApi from '@data/shoppingApi';
import * as myspaceApi from '@data/myspaceApi';
import * as decisionsApi from '@data/decisionsApi';
import * as journeyApi from '@data/journeyApi';
import * as connectionsApi from '@data/connectionsApi';
import * as calendarFeedApi from '@data/calendarFeedApi';
import * as slackApi from '@data/slackApi';
import * as alertsApi from '@data/alertsApi';
import * as onboardingApi from '@data/onboardingApi';
import { edited, loadMembers as fetchMembers, setWeddingSide as sendWeddingSide, slug, writing } from '@data/apiBase';
import { ApiProblem, type Schemas } from '@api/client';
import { useSession } from './session';
import { connect, markReady, need, reload, type Slice } from './loads';
import { addDaysISO } from './dates';

export const uid = (p = 'x') => p + Math.random().toString(36).slice(2, 8);

type Reaction = 'heart' | 'maybe' | 'no';
export type ChallengeDay = DayLog & { weightKg?: number | null };
export interface ChallengeState {
  mode: 'Flexible' | 'Steady' | 'Hard';
  rules: ChallengeRule[];
  log: ChallengeDay[];
  weeklyPhotos: { week: number; date: string; url?: string; uploaded: boolean }[];
  /** What the server computes from the logs (fixed in mock mode). */
  name: string; day: number; length: number; startDate: string; endDate: string;
  graceLeft: number; streak: number; best: number; restarts: number;
}
export interface GroomingState { routines: GroomingRoutine[]; appointments: Appointment[]; outfits: OutfitPlan[] }

/** Keys of list slices that hold `{ id }` items and can use the generic upsert/remove actions. */
export type ListKey = 'tasks' | 'events' | 'guests' | 'vendors' | 'shopping' | 'habits' | 'goals' | 'journal' | 'decisions' | 'memories' | 'docs';
type ListItem<K extends ListKey> = State[K] extends (infer U)[] ? U : never;

export interface State {
  theme: 'light' | 'dark';
  /** Who is looking: in api mode the signed-in member (from /me, set by loadMembers); in mock mode the demo's pick. */
  viewer: MemberId;
  /** The workspace's members: in api mode from /members (loadMembers), in mock mode the mock couple and family. */
  members: Member[];
  // In api mode a page loads what it shows with `Needs` (loads.ts, #56). These load<Slice> actions read it again after
  // a change, for the slices already loaded; in mock mode they do nothing.
  loadMembers: () => Promise<void>;
  /** Which side of the wedding a Partner is, or null for not said (#64). False if it wasn't saved. */
  setWeddingSide: (id: MemberId, side: WeddingSide | null) => Promise<boolean>;
  /** Step 5 of Onboarding (#39): where the other Partner is; inviting them by email, or cancelling that invite.
   * invitePartner throws a sentence the screen can show. */
  loadPartnerState: () => Promise<onboardingApi.PartnerState>;
  /** Invites not yet accepted, for Partners (#49); null until loaded. In api mode only the server keeps them. */
  invites: onboardingApi.Invite[] | null;
  /** Resolves false if they couldn't be loaded, so the screen can offer a retry. */
  loadInvites: () => Promise<boolean>;
  /** Invites someone in any role; throws a sentence the screen can show. */
  invite: (i: onboardingApi.InviteInput) => Promise<void>;
  invitePartner: (email: string) => Promise<onboardingApi.PartnerInvite>;
  revokeInvite: (id: string) => Promise<void>;
  onboarded: boolean;
  tasks: Task[];
  events: CalendarEvent[];
  /** Wedding functions and their run-sheets (by function id, in `sortSheet` order), and the workspace. */
  functions: WeddingFunction[];
  runSheets: Record<string, RunSheetItem[]>;
  workspace: Workspace;
  categories: BudgetCategory[];
  columns: BudgetColumn[];
  /** Where money comes from (#34); payments and contributions name one. */
  sources: Source[];
  contributions: Contribution[];
  /** The combined Target and each Partner's personal Target (#35). */
  budgetTargets: BudgetTargets;
  /** In api mode, the server's totals from the last load (null in mock mode, where the page adds up). */
  budgetTotals: budgetApi.Sheet['totals'] | null;
  /** What each source pledged and has paid, for a Coordinator, who has no `budgetTotals`; null until loaded. */
  sourceTotals: Record<string, budgetApi.SourceTotals> | null;
  paidPayments: Record<string, boolean>;
  guests: Guest[];
  hotels: Hotel[];
  transport: Transport[];
  arrived: Record<string, boolean>;
  /** Api mode: the check-in desk's list for each function opened there. */
  checkins: Record<string, logisticsApi.CheckinStatus>;
  setArrived: (functionId: string, householdId: string, arrived: boolean) => void;
  updatePickup: (t: Transport) => Promise<void>;
  addHotel: (h: { name: string; rooms: string[]; distance: string }) => Promise<void>;
  vendors: Vendor[];
  vendorSummary?: vendorsApi.VendorSummary;
  loadVendors: () => Promise<void>;
  saveVendor: (v: Vendor, isNew: boolean) => Promise<void>;
  setVendorStatus: (id: string, status: Vendor['status']) => Promise<boolean>;
  deleteVendor: (id: string) => void;
  addVendorPayment: (vendorId: string, p: vendorsApi.NewInstalment) => Promise<void>;
  setVendorPaymentPaid: (vendorId: string, paymentId: string, paidOn: string | null) => Promise<boolean>;
  deleteVendorPayment: (vendorId: string, paymentId: string) => void;
  shopping: ShoppingItem[];
  loadShopping: () => Promise<void>;
  saveShopping: (it: ShoppingItem, isNew: boolean) => Promise<void>;
  deleteShopping: (id: string) => void;
  reactions: Record<string, Partial<Record<MemberId, Reaction>>>;
  boards: Board[];
  chal: ChallengeState;
  /** The other partner's My space as numbers (api mode); null until loaded or with no partner. */
  partnerStatus: myspaceApi.PartnerStatus | null;
  /** The other partner's Visible goals, habits and grooming, read-only (api mode; ADR 0006). */
  partnerItems: myspaceApi.PartnerItems | null;
  loadMySpace: () => Promise<void>;
  saveHabit: (h: Habit, isNew: boolean) => Promise<void>;
  tickHabit: (h: Habit, date: string, done: boolean) => void;
  deleteHabit: (id: string) => void;
  saveGoal: (g: Goal, isNew: boolean) => Promise<void>;
  deleteGoal: (id: string) => void;
  addEntry: (text: string) => Promise<void>;
  saveEntry: (e: JournalEntry) => Promise<boolean>;
  deleteEntry: (id: string) => void;
  nudged: boolean;
  habits: Habit[];
  goals: Goal[];
  journal: JournalEntry[];
  grooming: GroomingState;
  decisions: Decision[];
  memories: Memory[];
  loadJourney: () => Promise<void>;
  loadDecisions: () => Promise<void>;
  /** `before`: the decision as the form opened it. Rejects if it wasn't saved. */
  saveDecision: (d: Decision, before?: Decision) => Promise<void>;
  deleteDecision: (id: string) => void;
  saveMemory: (m: Memory, isNew: boolean) => Promise<void>;
  deleteMemory: (id: string) => void;
  trip: journeyApi.TripX;
  regSteps: typeof seedReg.steps;
  regDocs: typeof seedReg.documents;
  notifs: typeof seedNotifs;
  activity: Activity[];
  /** The viewer's connected MCP clients, e.g. Claude Desktop (#20). */
  connections: Connection[];
  revokeConnection: (id: string) => Promise<void>;
  /** The viewer's private calendar feed link (#22); undefined until loaded. Its
   * url is there only right after it's made, and is never saved in this browser. */
  calendarFeed: CalendarFeed | null | undefined;
  /** Resolves false if the link couldn't be loaded, so the dialog can offer a retry. */
  loadCalendarFeed: () => Promise<boolean>;
  makeCalendarFeed: () => Promise<void>;
  revokeCalendarFeed: () => Promise<void>;
  /** The viewer's Slack check-in (#64); undefined until loaded. Its actions throw, so the section can say why. */
  slack: SlackCheckin | undefined;
  /** In mock mode, a code that was made counts as sent the next time this runs. */
  loadSlack: () => Promise<void>;
  makeSlackCode: () => Promise<SlackCode>;
  setSlackHour: (askHour: number) => Promise<void>;
  unlinkSlack: () => Promise<void>;
  /** Email alerts by whose they are (#64); read the viewer's with `myAlerts`. */
  alerts: Record<string, Alerts>;
  /** Shows at once, and comes back if it couldn't be saved. `said` is the word once it is. */
  saveAlerts: (change: Partial<Pick<Alerts, 'enabled' | 'days' | 'toSelf'>>, said: string) => void;
  /** Who else a Partner's alerts go to. These wait for the server, and reject with what to say. */
  addRecipient: (name: string, email: string) => Promise<AlertRecipient>;
  changeRecipient: (id: string, change: { name?: string; email?: string; paused?: boolean }) => Promise<AlertRecipient>;
  askRecipientAgain: (id: string) => Promise<AlertRecipient>;
  removeRecipient: (id: string) => Promise<void>;
  /** Other days for one item, or null for the usual ones: shows at once, and comes back if it couldn't be saved. */
  setItemAlert: (kind: AlertKind, itemId: string, days: number[] | null) => void;
  /** Rejects with what to say. */
  sendTestAlert: () => Promise<void>;
  permissions: Record<MemberId, Record<string, boolean>>;
  homeSetup: typeof homeSpace.setup;
  docs: Doc[];
  loadDocuments: () => Promise<void>;
  /** Resolves false when the file is kept for this session only (mock mode, too large to store). */
  addDocument: (file: File, folder: Doc['folder'], visibility: 'shared' | 'private') => Promise<boolean>;
  updateDocument: (d: Doc, change: { name?: string; folder?: Doc['folder']; visibility?: 'shared' | 'private' }) => Promise<boolean>;
  deleteDocument: (id: string) => void;
  // ui (not persisted)
  aiOpen: boolean;
  quickOpen: boolean;
  searchOpen: boolean;
  toast: string | null;
  // actions
  set: (p: Partial<State>) => void;
  say: (t: string) => void;
  /** Says a task was saved, unless that would wipe a failure about something else before it's read (#64). */
  sayDone: (t: string, about: string) => void;
  upsert: <K extends ListKey>(k: K, item: ListItem<K>) => void;
  remove: (k: ListKey, id: string) => void;
  // tasks: local in mock mode; through the API in api mode (data/source.ts)
  loadTasks: () => Promise<void>;
  loadCalendar: () => Promise<void>;
  /** Mark a function as The wedding (null: none is); the countdown follows it (#33). */
  markTheWedding: (functionId: string | null) => Promise<void>;
  /** Functions, as Onboarding sets them up (#37). Each resolves once saved (api mode: on the server), or to null/false after saying why not. */
  createFunction: (name: string, fields?: Omit<calendarApi.FunctionFields, 'name'>) => Promise<WeddingFunction | null>;
  updateFunction: (id: string, fields: calendarApi.FunctionFields) => Promise<boolean>;
  deleteFunction: (id: string) => Promise<boolean>;
  /** Run-sheet slots (#54). Each resolves once saved, to whether it was; a failure has been explained. A new slot, or one
   * given another time, goes last among those at its time. */
  saveSlot: (functionId: string, item: RunSheetItem, isNew: boolean) => Promise<boolean>;
  deleteSlot: (functionId: string, id: string) => Promise<boolean>;
  /** Moves a slot up (-1) or down (+1) among those at the same time; its time decides the rest. */
  moveSlot: (functionId: string, id: string, by: -1 | 1) => Promise<boolean>;
  toggleTask: (id: string) => void;
  /** Resolves once saved, to whether it was. A status that couldn't be saved goes back to the one before, and says so (#64). */
  patchTask: (id: string, p: Partial<Task>) => Promise<boolean>;
  /** The viewer's own unless `owners` says otherwise. Resolves once saved, to whether it was; a failure has been explained. */
  addTask: (t: Partial<Task> & { title: string }) => Promise<boolean>;
  deleteTask: (id: string) => void;
  addSubtask: (id: string, title: string) => void;
  toggleSubtask: (id: string, index: number) => void;
  addComment: (id: string, text: string) => void;
  saveEvent: (e: CalendarEvent) => Promise<boolean>;
  deleteEvent: (id: string) => void;
  /** `ownerId: null` makes the line shared again. */
  patchCategory: (id: string, p: Partial<Omit<BudgetCategory, 'ownerId'>> & { ownerId?: MemberId | null }) => void;
  /** The combined Target, and the viewer's own personal Target; null clears one. */
  setTargets: (p: { combined?: number | null; personal?: number | null }) => Promise<boolean>;
  deleteCategory: (id: string) => void;
  patchItem: (cid: string, iid: string, p: { name?: string; amount?: number }) => void;
  patchPayment: (cid: string, iid: string, pid: string, p: { spent?: number; note?: string; sourceId?: string | null; custom?: Record<string, string> }) => void;
  addItem: (cid: string, p?: { name?: string; amount?: number }) => string;
  deleteItem: (cid: string, iid: string) => void;
  addPayment: (cid: string, iid: string, p?: { spent?: number; note?: string; sourceId?: string | null; custom?: Record<string, string> }) => string;
  /** Adds a budget line ('New category' with nothing planned unless given) and returns its id. */
  addCategory: (p?: { name: string; budget: number; ownerId?: MemberId }) => string;
  deletePayment: (cid: string, iid: string, pid: string) => void;
  addColumn: (label: string) => Promise<boolean>;
  patchColumn: (key: string, p: { label?: string; visible?: boolean }) => Promise<boolean>;
  removeColumn: (key: string) => void;
  loadBudget: () => Promise<void>;
  /** Adds a source and returns its id, or null (after saying why) if the name is taken. */
  addSource: (name: string) => string | null;
  renameSource: (id: string, name: string) => void;
  /** Moves a source up (-1) or down (+1) the list. */
  moveSource: (id: string, by: -1 | 1) => void;
  /** Removes a source; refused, saying why, while payments or contributions use it. */
  removeSource: (id: string) => void;
  /** What a source pledged (its contribution); null while not known. */
  setPledge: (sourceId: string, amount: number | null) => void;
  /** Removes a contribution (a pledge), so its source can go. */
  removeContribution: (id: string) => void;
  /** Starts a save made of budget actions (Onboarding, #38): the function it returns resolves once every budget
   * write sent so far has landed and the sheet is reloaded, true if none failed since the start (always true in mock mode). */
  startBudgetSave: () => () => Promise<boolean>;
  /** Invites (RSVP pending) those of `ids` not yet invited to the function, leaving every reply as it is.
   * Resolves once saved, to how many were invited. */
  inviteGuests: (ids: string[], fid: string) => Promise<number>;
  /** In api mode, the server's guest summary (null in mock mode, where the page uses the mock's). */
  guestSummary: guestsApi.GuestSummary | null;
  loadGuests: () => Promise<void>;
  /** Add or save a guest from the drawer. Resolves once it's saved; in api mode, to the server's copy. */
  saveGuest: (g: Guest, isNew: boolean) => Promise<void>;
  deleteGuest: (id: string) => void;
  tagGuests: (ids: string[], tag: string) => Promise<boolean>;
  // challenge
  setChallengeMode: (m: ChallengeState['mode']) => void;
  /** Setup: the plan, then the new rules by label. Rejects if any of it wasn't saved. */
  saveChallenge: (plan: Partial<Pick<ChallengeState, 'length' | 'startDate' | 'mode'>>, rules: string[]) => Promise<void>;
  addRule: (label: string, detail: string) => Promise<boolean>;
  /** Shown at once; in api mode saved by commitRule (on blur), not per keystroke. */
  patchRule: (id: string, p: Partial<ChallengeRule>) => void;
  commitRule: (id: string) => void;
  removeRule: (id: string) => void;
  /** Changes a day from its latest values, so fast taps add up; `done` takes only the rules that changed.
   * save false: shown only, until commitDay (a note being typed). */
  patchDay: (date: string, change: (d: ChallengeDay) => DayEdit, save?: boolean) => void;
  commitDay: (date: string) => void;
  /** Today's weight, or null to clear it. Rejects if it wasn't saved. */
  logWeight: (kg: number | null) => Promise<void>;
  setWeeklyPhoto: (week: number, url: string | undefined) => void;
  // grooming
  upsertGrooming: <K extends keyof GroomingState>(k: K, item: GroomingState[K][number]) => Promise<boolean>;
  removeGrooming: (k: keyof GroomingState, id: string) => void;
  // honeymoon
  loadTrip: () => Promise<void>;
  /** The trip's own fields: destination, decided, dates, budget. */
  patchTrip: (p: Partial<Pick<Trip, 'destination' | 'decided' | 'from' | 'to' | 'budget'>>) => Promise<boolean>;
  upsertResearch: (r: ResearchItem) => Promise<boolean>;
  removeResearch: (id: string) => void;
  /** The same direction again clears the vote. */
  vote: (id: string, who: MemberId, dir: 'up' | 'down') => void;
  saveDay: (d: Trip['days'][number]) => Promise<boolean>;
  deleteDay: (id: string) => void;
  addPacking: (list: journeyApi.PackList, item: string) => Promise<boolean>;
  togglePacking: (list: journeyApi.PackList, i: number) => void;
  removePacking: (list: journeyApi.PackList, i: number) => void;
  addTripDoc: (name: string) => Promise<boolean>;
  toggleTripDoc: (i: number) => void;
  attachTripDoc: (i: number, file: File) => Promise<void>;
  removeTripDoc: (i: number) => void;
  resetAll: () => void;
}

const seedChallenge = (): ChallengeState => ({
  mode: challenge.mode, rules: challenge.rules, log: challenge.log.map((d, i) => ({ ...d, weightKg: challenge.weightKg.find(w => w.day === i + 1)?.kg })), weeklyPhotos: challenge.weeklyPhotos,
  name: challenge.name, day: challenge.day, length: challenge.length, startDate: challenge.startDate, endDate: challenge.endDate,
  graceLeft: challenge.graceLeft, streak: challenge.streak, best: challenge.best, restarts: challenge.restarts,
});
const NO_CHALLENGE: ChallengeState = {
  mode: 'Flexible', rules: [], log: [], weeklyPhotos: [], name: '', day: 0, length: 0, startDate: '', endDate: '',
  graceLeft: 0, streak: 0, best: 0, restarts: 0,
};
const challengeFromApi = (c: myspaceApi.ApiChallenge): ChallengeState => ({
  mode: c.mode ?? 'Flexible', rules: c.rules.map(myspaceApi.ruleFromApi), log: c.log.map(myspaceApi.dayFromApi),
  weeklyPhotos: c.weeklyPhotos.map(w => ({ week: w.week, date: w.date, uploaded: w.uploaded, url: w.file?.url })),
  name: c.name ?? '', day: c.day, length: c.length ?? 0, startDate: c.startDate ?? '', endDate: c.endDate,
  graceLeft: c.graceLeft, streak: c.streak, best: c.best, restarts: c.restarts,
});

const initial = () => ({
  theme: 'light' as const,
  viewer: 'joel' as MemberId,
  members: usesApi ? [] : seedMembers,
  invites: (usesApi ? null : []) as onboardingApi.Invite[] | null,
  onboarded: false,
  // In api mode, tasks come only from the API (App loads them), never the seed.
  tasks: usesApi ? [] : seedTasks,
  events: usesApi ? [] : seedEvents,
  functions: usesApi ? [] : seedFunctions,
  runSheets: usesApi ? {} : seedRunSheets,
  // In api mode, an empty workspace until App loads the real one.
  workspace: usesApi ? calendarApi.workspaceFromApi({ name: '', weddingDateTime: null } as never) : seedWorkspace,
  categories: usesApi ? [] : budgetCategories,
  columns: usesApi ? [] : budgetColumns,
  sources: usesApi ? [] : seedSources,
  contributions: usesApi ? [] : seedContributions,
  budgetTargets: usesApi ? { combined: null, personal: {} } : seedTargets,
  budgetTotals: null as budgetApi.Sheet['totals'] | null,
  sourceTotals: null as Record<string, budgetApi.SourceTotals> | null,
  paidPayments: {} as Record<string, boolean>,
  guests: usesApi ? [] : seedGuests,
  hotels: usesApi ? [] : seedHotels,
  transport: usesApi ? [] : seedTransport,
  guestSummary: null as guestsApi.GuestSummary | null,
  arrived: {} as Record<string, boolean>,
  checkins: {} as Record<string, logisticsApi.CheckinStatus>,
  vendors: usesApi ? [] : seedVendors,
  shopping: usesApi ? [] : seedShopping,
  reactions: Object.fromEntries(boards.flatMap(b => b.images.map(i => [i.id, i.reactions]))) as Record<string, Partial<Record<MemberId, Reaction>>>,
  boards,
  chal: usesApi ? NO_CHALLENGE : seedChallenge(),
  partnerStatus: null as myspaceApi.PartnerStatus | null,
  partnerItems: null as myspaceApi.PartnerItems | null,
  nudged: false,
  habits: usesApi ? [] : seedHabits,
  goals: usesApi ? [] : seedGoals,
  journal: usesApi ? [] : seedJournal,
  grooming: (usesApi ? { routines: [], appointments: [], outfits: [] } : { routines: seedGrooming.routines, appointments: seedGrooming.appointments, outfits: seedGrooming.outfits }) as GroomingState,
  decisions: usesApi ? [] : seedDecisions,
  memories: usesApi ? [] : seedMemories,
  trip: usesApi ? EMPTY_TRIP : seedTrip,
  regSteps: usesApi ? [] : seedReg.steps,
  regDocs: usesApi ? [] : seedReg.documents,
  notifs: seedNotifs,
  activity: usesApi ? [] : seedActivity,
  connections: usesApi ? [] : seedConnections,
  calendarFeed: undefined,
  slack: undefined,
  alerts: usesApi ? { me: { ...seedAlerts.tara, available: false, email: '' } } : seedAlerts,
  permissions: defaultPermissions,
  homeSetup: homeSpace.setup,
  docs: usesApi ? [] : seedDocs,
});

let toastTimer: ReturnType<typeof setTimeout> | undefined;
/** While the message on screen is a failure: the task it's about (`add:` and its title for one not added), or '' for none in particular. */
let failing: string | undefined;

/** API task edits waiting to go out, merged per task: typing a title sends one PATCH. */
const pendingTaskEdits = new Map<string, { fields: Partial<Task>; timer: ReturnType<typeof setTimeout>; heard: ((saved: boolean) => void)[] }>();
/** A task's status on the server while a change to it isn't saved yet: where its card returns if the save fails. */
const savedStatus = new Map<string, Pick<Task, 'status' | 'completedAt'>>();
const TASK_EDIT_DELAY = 400;
/** API calls under way per task. The screen keeps its optimistic copy until the
 * last one lands, then takes the server's, so no answer undoes a later edit. */
const tasksInFlight = new Map<string, number>();

/** Subtasks added in api mode, until their POST lands: local id -> the API's id. */
const newSubtaskIds = new Map<string, Promise<string>>();

const EMPTY_TRIP: journeyApi.TripX = {
  destination: '', decided: false, from: '', to: '', budget: 0, booked: 0,
  days: [], research: [], packing: { mine: [], partner: [], shared: [] }, documents: [],
};
/** Slices that, in api mode, live on the server and never in this browser. */
const API_SLICES = ['viewer', 'members', 'tasks', 'events', 'functions', 'runSheets', 'workspace', 'categories', 'columns', 'sources', 'contributions', 'budgetTargets', 'budgetTotals', 'sourceTotals', 'guests', 'guestSummary', 'hotels', 'transport', 'vendors', 'vendorSummary', 'docs', 'shopping', 'chal', 'partnerStatus', 'partnerItems', 'grooming', 'habits', 'goals', 'journal', 'memories', 'trip', 'decisions', 'activity', 'connections', 'calendarFeed', 'alerts', 'slack', 'invites', 'regSteps', 'regDocs', 'checkins'] as const;

/** The calendar loads this many days either side of today (the API serves at most 366):
 * the month calendar spans about two months back and the run-up to the wedding. */
export const CALENDAR_BEFORE = 60, CALENDAR_AFTER = 300;
/** Appointments added in api mode, until their POST lands: local id -> the API's copy. */
const newEvents = new Map<string, Promise<CalendarEvent>>();

/** Mock mode: the workspace's countdown fields from The wedding, as the API
 * derives them (its date at its clock time, else midnight; none if undated). */
function weddingFrom(f: WeddingFunction | undefined): Pick<Workspace, 'weddingFunctionId' | 'weddingDateTime' | 'weddingDate' | 'weddingTime'> {
  if (!f?.date) return { weddingFunctionId: f?.id ?? null, weddingDateTime: null, weddingDate: '', weddingTime: '' };
  const m = /^(\d{1,2}):(\d\d)\s*(AM|PM)?$/i.exec(f.time.trim());
  const h = !m ? 0 : !m[3] ? Number(m[1]) : (Number(m[1]) % 12) + (m[3].toUpperCase() === 'PM' ? 12 : 0);
  const clock = m ? `${String(h).padStart(2, '0')}:${m[2]}` : '00:00';
  return { weddingFunctionId: f.id, weddingDateTime: `${f.date}T${clock}:00+05:30`, weddingDate: f.date, weddingTime: clock };
}

/** Mock mode: a new Function as the API makes one, with only its name. */
const blankFunction: Omit<WeddingFunction, 'id' | 'name'> = {
  subtitle: '', date: '', time: '', venue: '', color: 'var(--gold)', dressCode: '—', swatches: [] as unknown as WeddingFunction['swatches'],
  invited: 0, confirmed: 0, readiness: 0, status: 'upcoming', guestEvent: false,
};

/** Mock mode: a Function with these fields set, as the API would (null clears one). */
const withFields = <F extends typeof blankFunction>(f: F, p: calendarApi.FunctionFields): F => ({
  ...f, ...Object.fromEntries((['subtitle', 'date', 'time', 'venue'] as const).filter(k => p[k] !== undefined).map(k => [k, p[k] ?? ''])),
  ...(p.guestEvent !== undefined && { guestEvent: p.guestEvent }),
});

/** An item without its link to a deleted Function. */
const unlinked = <T extends { functionId?: string }>(x: T, functionId: string): T => x.functionId === functionId ? { ...x, functionId: undefined } : x;

const replaceTask = (tasks: Task[], id: string, f: (t: Task) => Task) => tasks.map(t => t.id === id ? f(t) : t);
const mapCat = (s: State, cid: string, f: (c: BudgetCategory) => BudgetCategory) => ({ categories: s.categories.map(c => c.id === cid ? f(c) : c) });

/** Mock mode: a Slack code was made and nobody has checked on it since (loadSlack). */
let mockSlackCode = false;

/** Persist key and version. Bumped from v1 (previous data shape): old saved state is dropped on load.
 * The version goes up when the saved shape changes. */
export const PERSIST_KEY = 'tfp-variant-a-v2';
try { localStorage.removeItem('tfp-variant-a-v1'); } catch { /* storage unavailable */ }

/** localStorage that never throws (quota) and never saves in-memory blob: URLs. */
const safeStorage = createJSONStorage<Partial<State>>(() => ({
  getItem: k => { try { return localStorage.getItem(k); } catch { return null; } },
  setItem: (k, v) => { try { localStorage.setItem(k, v); } catch { /* quota exceeded: keep working in memory */ } },
  removeItem: k => { try { localStorage.removeItem(k); } catch { /* ignore */ } },
}), { replacer: (_k, v) => (typeof v === 'string' && v.startsWith('blob:') ? undefined : v) });

/** The viewer's own email alerts: all there is in API mode, one of the two Partners' in the demo. */
const alertsKey = (s: State) => usesApi ? 'me' : s.viewer;
export const myAlerts = (s: State) => s.alerts[alertsKey(s)];
const withAlerts = (s: State, p: Partial<Alerts>) => ({ alerts: { ...s.alerts, [alertsKey(s)]: { ...myAlerts(s), ...p } } });
let alertWrites: Promise<unknown> = Promise.resolve(), alertsWaiting = 0, alertsRefused = false;
/** Saves one change to the alerts after the ones before it, so the last choice is the one kept. What
 * the server has comes back only when none is waiting, or it would undo what was chosen meanwhile. */
function writeAlerts(write: () => Promise<unknown>, said?: string) {
  alertsWaiting++;
  alertWrites = alertWrites.then(write)
    .then(() => { if (said) useStore.getState().say(said); }, e => { alertsRefused = true; useStore.getState().say(`Couldn't save the alert: ${(e as Error).message}`); })
    .then(() => { if (--alertsWaiting === 0 && alertsRefused) { alertsRefused = false; return reload('alerts'); } });
}
/** One that's gone stays gone: a late answer about someone just removed doesn't bring them back. */
const withRecipient = (s: State, r: AlertRecipient) => withAlerts(s, { recipients: myAlerts(s).recipients.map(x => x.id === r.id ? r : x) });
export const NOT_ON_LIST = "They're no longer on your list; they may have been removed in another tab.";
const recipientProblem = (e: unknown) => !(e instanceof ApiProblem) ? "Couldn't reach the server. Check your connection and try again."
  : e.status === 404 ? NOT_ON_LIST : e.problem?.title ? e.message : "Couldn't save that. Try again.";
/** One change to who gets the alerts. Refused, the list may be out of date (someone confirmed, say), so it's fetched again. */
async function recipientCall<T>(call: () => Promise<T>): Promise<T> {
  try { return await call(); }
  catch (e) { if (alertsWaiting === 0) void reload('alerts'); throw new Error(recipientProblem(e)); }
}
/** The demo's confirmation: nothing is sent, so it waits. */
const demoAsked = () => ({ state: 'waiting' as const, paused: false, confirmBy: new Date(Date.parse(`${todayISO()}T09:00:00+05:30`) + 7 * 864e5).toISOString() });
/** Shows a message; a failure stays up longer, as it has to be read. */
function show(text: string, failed?: string) {
  failing = failed;
  useStore.setState({ toast: text });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { failing = undefined; useStore.setState({ toast: null }); }, failed === undefined ? 2600 : 6500);
}

/** Why a call failed, in words for the screen: the API's own, or what to do when there was no answer or none to read. */
const reason = (e: unknown) => e instanceof TypeError ? 'Check your connection and try again.'
  : e instanceof ApiProblem && !e.problem?.title ? 'Try again in a moment.' : (e as Error).message || 'Try again in a moment.';

/** An API call failed: say why, then reload so the screen shows what's saved. If the reload fails too, the first reason is the one to read. */
function apiFailed(e: unknown, about = '') {
  const why = e instanceof TypeError || (e instanceof ApiProblem && !e.problem?.title) ? `That wasn't saved. ${reason(e)}` : reason(e);
  show(why, about);
  void useStore.getState().loadTasks().then(() => { if (useStore.getState().toast?.startsWith("Couldn't refresh")) show(why, about); });
}

/** The moment a task is done, on the day the app counts from (the mock's fixed one in mock mode). */
const doneNow = () => `${todayISO()}T${new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata' })}+05:30`;
const STATUS_LABEL: Record<Task['status'], string> = { todo: 'To do', doing: 'Doing', done: 'Done' };

// The writes below resolve to whether the change was saved (always, in mock mode), so a form
// can stay open with what was typed. They have already said why when it wasn't.
const SAVED = Promise.resolve(true);

/** Send a budget write after the ones before it; once none is left, show the
 * server's sheet and totals. A failure says why and reloads. */
function budgetWrite(write: () => Promise<unknown>): Promise<boolean> {
  if (!usesApi) return SAVED;
  edited();
  return budgetApi.enqueue(write)
    .then(idle => { if (idle) void useStore.getState().loadBudget(); return true; })
    .catch(e => { useStore.getState().say((e as Error).message || 'Something went wrong'); void useStore.getState().loadBudget(); return false; });
}

const refreshSummary = () => reload('guestSummary');

const ROLE: Record<Schemas['Role'], Member['role']> = { partner: 'owner', coordinator: 'family_coordinator', helper: 'helper' };
/** An API member as the screens show one: their slug, names, colour and role (a Partner is an owner). */
function memberFromApi(m: Schemas['Member']): Member {
  const name = m.name ?? m.email;
  const short = m.short ?? name.split(' ')[0];
  return {
    id: slug(m.id), name, short, initials: m.initials ?? short[0]?.toUpperCase() ?? '?', color: m.color ?? 'var(--faint)',
    role: ROLE[m.role ?? 'helper'], scope: m.role === 'partner' ? 'Everything in Our space' : m.scope?.note ?? '', weddingSide: m.weddingSide,
  };
}

/** The /me routes return only the caller's own items (and shared goals), so in
 * api mode they belong to the viewer, as grooming does: whichever Partner is
 * signed in sees theirs as their own (#39, the invited Partner's prep goals). */
function own<T extends { owner: string }>(x: T): T {
  return x.owner === 'both' ? x : { ...x, owner: useStore.getState().viewer };
}

/** Goes up when a write to the challenge starts and when it ends: a read that spans either is out of date (#51). */
let challengeWrites = 0;

/** A My space write in api mode: afterwards (or on failure, after saying so),
 * everything is read back, since the server computes statuses and streaks. */
function mySpaceWrite(write: () => Promise<unknown>): Promise<boolean> {
  challengeWrites++;
  return write().then(() => true, e => { useStore.getState().say((e as Error).message || 'Something went wrong'); return false; })
    .finally(() => { challengeWrites++; void useStore.getState().loadMySpace(); });
}

export type DayEdit = Partial<Pick<ChallengeDay, 'done' | 'waterMl' | 'note' | 'weightKg'>>;
const withEdit = <D extends DayEdit>(d: D, p: DayEdit): D => ({ ...d, ...p, ...(p.done && { done: { ...d.done, ...p.done } }) });
/** Api mode: what each day shows that the server hasn't confirmed. One save runs at a time per day; edits made
 * meanwhile wait and go together in the next. */
const dayEdits = new Map<string, { sending: DayEdit; waiting: DayEdit; now?: Promise<void>; next?: Promise<void> }>();

function editDay(date: string, p: DayEdit) {
  const e = dayEdits.get(date) ?? { sending: {}, waiting: {} };
  e.waiting = withEdit(e.waiting, p);
  dayEdits.set(date, e);
}

/** Save a day's waiting edits. Rejects if they weren't saved. */
function sendDay(date: string): Promise<void> {
  const e = dayEdits.get(date);
  if (!e || (!e.next && !Object.keys(e.waiting).length)) return Promise.resolve();
  return e.next ??= (e.now ?? Promise.resolve()).catch(() => undefined).then(() => {
    e.next = undefined; e.sending = e.waiting; e.waiting = {};
    challengeWrites++;
    return e.now = myspaceApi.logDay(date, e.sending).then(() => undefined, err => {
      if (e.sending.note !== undefined) e.waiting = { note: e.sending.note, ...e.waiting };  // never lose what was written
      throw err;
    }).finally(() => {
      e.sending = {}; challengeWrites++;
      if (!e.next) void useStore.getState().loadMySpace();
    });
  });
}

/** Mock mode: the challenge on new dates. Days it already has keep their logs. */
function replanned(c: ChallengeState, startDate: string, length: number): ChallengeState {
  const today = todayISO(), days = Array.from({ length }, (_, i) => addDaysISO(startDate, i));
  return {
    ...c, startDate, length, endDate: days[length - 1],
    log: days.map(date => c.log.find(d => d.date === date) ?? { date, done: {}, waterMl: 0, status: date > today ? 'future' : date === today ? 'today' : 'missed' }),
    weeklyPhotos: Array.from({ length: Math.ceil(length / 7) }, (_, i) => ({ ...(c.weeklyPhotos[i] ?? { uploaded: false }), week: i + 1, date: days[i * 7] })),
  };
}

/** Api mode: what's typed in a rule and not saved yet, so a reload can't overwrite it. */
const ruleEdits = new Map<string, Partial<ChallengeRule>>();

/** The challenge as read, with the edits still on their way on top. */
const withEdits = (c: ChallengeState): ChallengeState => ({ ...c, rules: c.rules.map(r => ({ ...r, ...ruleEdits.get(r.id) } as ChallengeRule)), log: c.log.map(d => {
  const e = dayEdits.get(d.date);
  return e ? withEdit(withEdit(d, e.sending), e.waiting) : d;
}) });

/** A honeymoon write in api mode: afterwards (or on failure, after saying so),
 * the trip is read back, since the server sums what's booked and counts the
 * partner's packing. */
function tripWrite(write: () => Promise<unknown>): Promise<boolean> {
  return write().then(() => true, e => { useStore.getState().say((e as Error).message || 'Something went wrong'); return false; })
    .finally(() => void useStore.getState().loadTrip());
}

/** A write in api mode that shows its own result: on failure, say so and reload. */
function apiWrite(write: () => Promise<unknown>, again: () => Promise<void>): Promise<boolean> {
  return write().then(() => true, e => { useStore.getState().say((e as Error).message || 'Something went wrong'); void again(); return false; });
}

/** Vendors and the summary again from the server: paid and balance are its sums. */
const refreshVendors = () => reload('vendors', 'vendorSummary');

/** A vendor write in api mode: reload after it, and after a failure too. */
function vendorWrite(write: () => Promise<unknown>): Promise<boolean> {
  return write().then(() => { void refreshVendors(); return true; },
    e => { useStore.getState().say((e as Error).message || 'Something went wrong'); void refreshVendors(); return false; });
}

/** A guest write in api mode: refresh the summary after, reload the list if it fails. */

function guestWrite(write: () => Promise<unknown>): Promise<boolean> {
  return write().then(() => { void refreshSummary(); return true; },
    e => { useStore.getState().say((e as Error).message || 'Something went wrong'); void useStore.getState().loadGuests(); return false; });
}

/** Changes a function's run-sheet, then shows the server's copy of it (a failure says why). Resolves to whether it was saved. */
async function slotWrite(fid: string, write: (sheet: RunSheetItem[]) => Promise<RunSheetItem[]>): Promise<boolean> {
  const show = (sheet: RunSheetItem[]) => useStore.setState(s => ({ runSheets: { ...s.runSheets, [fid]: sortSheet(sheet) } }));
  let saved = true;
  try { if (usesApi) await need(`sheet:${fid}`); show(await write(useStore.getState().runSheets[fid] ?? [])); }
  catch (e) { saved = false; useStore.getState().say(`Couldn't save the run-sheet: ${(e as Error).message}`); }
  if (usesApi) try { show(await calendarApi.loadRunSheet(fid)); } catch { /* what's shown stays until the next load */ }
  return saved;
}

function calendarFailed(e: unknown) {
  useStore.getState().say((e as Error).message || 'Something went wrong');
  void useStore.getState().loadCalendar();
}

/** Saves a task's edited fields. If a new status isn't saved, the task goes back to its old one here, without waiting for
 * a reload that may fail as well. */
async function sendTaskEdit(id: string, fields: Partial<Task>) {
  const newer = () => pendingTaskEdits.get(id)?.fields.status !== undefined;
  try {
    const { status, completedAt } = await tasksApi.updateTask(id, fields);
    if (fields.status === undefined) return;
    savedStatus.set(id, { status, completedAt });  // until sync finds nothing else on its way
  } catch (e) {
    const was = savedStatus.get(id), t = useStore.getState().tasks.find(x => x.id === id);
    if (!was || !t || fields.status === undefined || t.status !== fields.status || newer()) throw e;
    savedStatus.delete(id);
    useStore.setState(s => ({ tasks: replaceTask(s.tasks, id, x => ({ ...x, status: was.status, completedAt: was.completedAt })) }));
    throw new Error(`Couldn't move “${t.title}”, so it's back in ${STATUS_LABEL[was.status]}. ${reason(e)}`);
  }
}

/** Sends a task's waiting edits now. */
function sendPending(id: string) {
  const pending = pendingTaskEdits.get(id);
  if (!pending) return;
  clearTimeout(pending.timer);
  pendingTaskEdits.delete(id);
  const call = sendTaskEdit(id, pending.fields);
  sync(id, call);
  void call.then(() => true, () => false).then(ok => pending.heard.forEach(f => f(ok)));
}
// Leaving the page, or a phone putting it away, mustn't lose a card just dropped: nothing would say so.
if (usesApi) {
  const leaving = () => [...pendingTaskEdits.keys()].forEach(sendPending);
  window.addEventListener('pagehide', leaving);
  document.addEventListener('visibilitychange', () => { if (document.hidden) leaving(); });
}

/** Send one change to a task. When the last call for it lands and no edit is
 * waiting, show the server's copy (ids for new subtasks, mentions, times). */
function sync(id: string, call: Promise<unknown>) {
  tasksInFlight.set(id, (tasksInFlight.get(id) ?? 0) + 1);
  /** Whether that was the last one. Then the next change of status starts from what the screen shows. */
  const landed = () => {
    const left = (tasksInFlight.get(id) ?? 1) - 1;
    if (left > 0) { tasksInFlight.set(id, left); return false; }
    tasksInFlight.delete(id);
    if (pendingTaskEdits.get(id)?.fields.status === undefined) savedStatus.delete(id);
    return true;
  };
  call.then(async () => {
    if (!landed() || pendingTaskEdits.has(id)) return;  // a waiting PATCH will sync again
    try {
      const saved = await tasksApi.getTask(id);
      if (!tasksInFlight.has(id) && !pendingTaskEdits.has(id)) useStore.setState(s => ({ tasks: replaceTask(s.tasks, id, () => saved) }));
    } catch { void useStore.getState().loadTasks(); }  // the change is saved; only its copy is missing
  }, e => { landed(); apiFailed(e, id); });
}

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      ...initial(),
      aiOpen: false,
      quickOpen: false,
      searchOpen: false,
      toast: null,
      set: p => set(p),
      say: t => show(t),
      sayDone: (t, about) => { if (failing === undefined || failing === about) show(t); },
      upsert: (k, item) => set(s => {
        const list = s[k] as unknown as { id: string }[]; const it = item as unknown as { id: string };
        return { [k]: list.some(x => x.id === it.id) ? list.map(x => x.id === it.id ? it : x) : [...list, it] } as Partial<State>;
      }),
      remove: (k, id) => set(s => ({ [k]: (s[k] as unknown as { id: string }[]).filter(x => x.id !== id) }) as Partial<State>),
      loadMembers: () => reload('members'),
      setWeddingSide: async (id, side) => {
        const put = (to: WeddingSide | null) => set(s => ({ members: s.members.map(m => m.id === id ? { ...m, weddingSide: to } : m) }));
        const before = get().members.find(m => m.id === id)?.weddingSide ?? null;
        put(side);
        if (!usesApi) return true;
        try { await sendWeddingSide(id, side); return true; } catch (e) { put(before); get().say((e as Error).message || 'Something went wrong'); return false; }
      },
      loadPartnerState: async () => {
        const me = useSession.getState().me?.member.id;
        if (!usesApi || !me) return { kind: 'none' };
        try { return await onboardingApi.partnerState(me); } catch { return { kind: 'none' }; }
      },
      invitePartner: async email => usesApi ? onboardingApi.invitePartner(email) : { id: uid('inv'), email },
      loadInvites: async () => {
        if (!usesApi) return true;
        try { set({ invites: await onboardingApi.loadInvites() }); return true; } catch { return false; }
      },
      invite: async i => {
        const made = usesApi ? await onboardingApi.invite(i) : { ...i, id: uid('inv') };
        set(s => ({ invites: [...(s.invites ?? []), made] }));
      },
      revokeInvite: async id => {
        if (usesApi) { try { await onboardingApi.revokeInvite(id); } catch { throw new Error("Couldn't cancel that invite. Try again."); } }
        set(s => ({ invites: s.invites && s.invites.filter(i => i.id !== id) }));
      },
      loadTasks: () => reload('tasks'),
      loadCalendar: () => reload('workspace', 'functions', 'events'),
      markTheWedding: async functionId => {
        if (usesApi) {
          try { set({ workspace: await calendarApi.markTheWedding(functionId) }); }
          catch (e) { get().say(`Couldn't mark the wedding: ${(e as Error).message}`); }
          return;
        }
        const f = get().functions.find(x => x.id === functionId);
        set(s => ({ workspace: { ...s.workspace, ...weddingFrom(f) } }));
      },
      createFunction: async (name, fields = {}) => {
        try {
          const f = usesApi ? await calendarApi.createFunction(name, fields)
            : { ...withFields(blankFunction, fields), id: `fn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, name };
          set(s => ({ functions: [...s.functions, f] }));
          return f;
        } catch (e) { get().say(`Couldn't add ${name}: ${(e as Error).message}`); return null; }
      },
      updateFunction: async (id, fields) => {
        try {
          const old = get().functions.find(f => f.id === id);
          if (!old) return false;
          const f = usesApi ? await calendarApi.updateFunction(id, fields) : {
            ...withFields(old, fields), ...(fields.name !== undefined && { name: fields.name }),
          };
          set(s => ({ functions: s.functions.map(x => x.id === id ? f : x) }));
          if (get().workspace.weddingFunctionId === id) {
            if (usesApi) set({ workspace: await calendarApi.loadWorkspace() });
            else set(s => ({ workspace: { ...s.workspace, ...weddingFrom(f) } }));
          }
          return true;
        } catch (e) { get().say(`Couldn't save the function: ${(e as Error).message}`); return false; }
      },
      deleteFunction: async id => {
        try {
          if (usesApi) await calendarApi.deleteFunction(id);
          set(s => ({
            functions: s.functions.filter(f => f.id !== id),
            runSheets: Object.fromEntries(Object.entries(s.runSheets).filter(([f]) => f !== id)),
            // What the API unlinks or deletes with it; api mode reloads these.
            ...(!usesApi && {
              events: s.events.filter(e => !(e.functionId === id && e.id === id)).map(e => unlinked(e, id)),
              tasks: s.tasks.map(t => unlinked(t, id)), shopping: s.shopping.map(x => unlinked(x, id)), boards: s.boards.map(b => unlinked(b, id)),
              vendors: s.vendors.map(v => ({ ...v, functions: v.functions.filter(f => f !== id) })),
              guests: s.guests.map(g => ({ ...g, rsvp: Object.fromEntries(Object.entries(g.rsvp).filter(([f]) => f !== id)) })),
            }),
            ...(s.workspace.weddingFunctionId === id && { workspace: { ...s.workspace, ...weddingFrom(undefined) } }),
          }));
          return true;
        } catch (e) { get().say(`Couldn't remove the function: ${(e as Error).message}`); return false; }
      },
      saveSlot: (fid, item, isNew) => slotWrite(fid, async sheet => {
        const before = sheet.find(x => x.id === item.id);
        const others = sheet.filter(x => x.id !== item.id && sameTime(x, item));
        const position = before && sameTime(before, item) ? before.position : Math.max(-1, ...others.map(x => x.position)) + 1;
        const slot = { ...item, position };
        const saved = usesApi ? await calendarApi.saveRunSheetItem(fid, slot, isNew) : slot;
        return [...sheet.filter(x => x.id !== item.id), saved];
      }),
      deleteSlot: (fid, id) => slotWrite(fid, async sheet => {
        if (usesApi) await calendarApi.deleteRunSheetItem(id);
        return sheet.filter(x => x.id !== id);
      }),
      moveSlot: (fid, id, by) => slotWrite(fid, async sheet => {
        const slot = sheet.find(x => x.id === id);
        const group = slot ? sheet.filter(x => sameTime(x, slot)) : [];
        const from = group.findIndex(x => x.id === id), to = from + by;
        if (from < 0 || to < 0 || to >= group.length) return sheet;
        group.splice(to, 0, ...group.splice(from, 1));
        // Positions may tie (they start at 0), so the whole group is numbered.
        if (usesApi) for (const [i, x] of group.entries()) if (x.position !== i) await calendarApi.moveRunSheetItem(x.id, i);
        return sheet.map(x => { const i = group.findIndex(g => g.id === x.id); return i < 0 ? x : { ...x, position: i }; });
      }),
      toggleTask: id => {
        const t = get().tasks.find(x => x.id === id);
        if (t) get().patchTask(id, { status: t.status === 'done' ? 'todo' : 'done' });
      },
      patchTask: (id, p) => {
        const was = get().tasks.find(t => t.id === id);
        const done = p.status && p.status !== was?.status ? { completedAt: p.status === 'done' ? doneNow() : undefined } : {};
        set(s => ({ tasks: replaceTask(s.tasks, id, t => ({ ...t, ...p, ...done })) }));
        if (!usesApi) return SAVED;
        edited();
        if (was && p.status && !savedStatus.has(id)) savedStatus.set(id, { status: was.status, completedAt: was.completedAt });
        const pending = pendingTaskEdits.get(id);
        if (pending) clearTimeout(pending.timer);
        const fields = { ...pending?.fields, ...p }, heard = pending?.heard ?? [];
        const timer = setTimeout(() => sendPending(id), TASK_EDIT_DELAY);
        pendingTaskEdits.set(id, { fields, timer, heard });
        return new Promise(r => heard.push(r));
      },
      addTask: async t => {
        if (usesApi) {
          try { const saved = await tasksApi.createTask({ owners: [get().viewer], ...t }); set(s => ({ tasks: [saved, ...s.tasks] })); return true; }
          catch (e) { apiFailed(new Error(`Couldn't add “${t.title}”. ${reason(e)}`), `add:${t.title}`); return false; }
        }
        set(s => ({
          tasks: [{ id: uid('t'), owners: [s.viewer], due: '2026-12-20', status: 'todo', priority: 'medium', bucket: '1-3 months', module: 'Planning', subtasks: [], comments: [], activity: [], visibility: 'shared', ...(t.status === 'done' && { completedAt: doneNow() }), ...t }, ...s.tasks],
        }));
        return true;
      },
      deleteTask: id => {
        const pending = pendingTaskEdits.get(id);
        if (pending) { clearTimeout(pending.timer); pendingTaskEdits.delete(id); pending.heard.forEach(f => f(false)); }
        savedStatus.delete(id);
        set(s => ({ tasks: s.tasks.filter(t => t.id !== id) }));
        if (usesApi) tasksApi.deleteTask(id).catch(apiFailed);
      },
      addSubtask: (id, title) => {
        // Shown at once under a local id; ticks wait for the API's id.
        const local = uid('sub');
        set(s => ({ tasks: replaceTask(s.tasks, id, t => ({ ...t, subtasks: [...t.subtasks, { id: local, title, done: false }] })) }));
        if (!usesApi) return;
        const saved = tasksApi.addSubtask(id, title).then(apiId => {
          // From now on the subtask carries the API's id; the map is only for ticks before this.
          set(s => ({ tasks: replaceTask(s.tasks, id, t => ({ ...t, subtasks: t.subtasks.map(x => x.id === local ? { ...x, id: apiId } : x) })) }));
          return apiId;
        });
        newSubtaskIds.set(local, saved);
        sync(id, saved.finally(() => newSubtaskIds.delete(local)));
      },
      toggleSubtask: (id, index) => {
        const sub = get().tasks.find(t => t.id === id)?.subtasks[index];
        if (!sub) return;
        const done = !sub.done;
        set(s => ({ tasks: replaceTask(s.tasks, id, t => ({ ...t, subtasks: t.subtasks.map((x, j) => j === index ? { ...x, done } : x) })) }));
        if (!usesApi || !sub.id) return;
        const apiId = newSubtaskIds.get(sub.id) ?? Promise.resolve(sub.id);
        sync(id, apiId.then(subtaskId => tasksApi.setSubtaskDone(id, subtaskId, done)));
      },
      addComment: (id, text) => {
        set(s => ({ tasks: replaceTask(s.tasks, id, t => ({ ...t, comments: [...t.comments, { by: s.viewer, text, ago: 'now' }] })) }));
        if (usesApi) sync(id, tasksApi.addComment(id, text));
      },
      saveEvent: async e => {
        const isNew = !get().events.some(x => x.id === e.id);
        // In api mode an edit shows once it's saved: a new date shown early would move the event off the day its form is open on.
        if (isNew || !usesApi) set(s => ({ events: isNew ? [...s.events, e] : s.events.map(x => x.id === e.id ? e : x) }));
        if (!usesApi || calendarApi.isFunctionRow(e)) return true;
        const created = newEvents.get(e.id);
        const call = isNew ? calendarApi.createEvent(e)
          : created ? created.then(c => calendarApi.updateEvent({ ...e, id: c.id }))  // edited before its POST landed
          : calendarApi.updateEvent(e);
        if (isNew) newEvents.set(e.id, call);
        try { const saved = await call; set(s => ({ events: s.events.map(x => x.id === e.id || x.id === saved.id ? saved : x) })); return true; }
        catch (err) {
          if (isNew) set(s => ({ events: s.events.filter(x => x.id !== e.id) }));  // so another try adds it, not edits it
          calendarFailed(err); return false;
        } finally { if (isNew) newEvents.delete(e.id); }
      },
      deleteEvent: id => {
        const e = get().events.find(x => x.id === id);
        set(s => ({ events: s.events.filter(x => x.id !== id) }));
        if (!usesApi || !e || calendarApi.isFunctionRow(e)) return;
        const created = newEvents.get(id);
        (created ? created.then(c => calendarApi.deleteEvent(c.id)) : calendarApi.deleteEvent(id)).catch(calendarFailed);
      },
      patchCategory: (id, p) => {
        set(s => mapCat(s, id, c => ({ ...c, ...p, ownerId: p.ownerId === undefined ? c.ownerId : p.ownerId ?? undefined })));
        const { name, budget, note, ownerId } = p;
        budgetWrite(() => budgetApi.patchCategory(id, Object.fromEntries(Object.entries({ name, budget, note, ownerId }).filter(([, v]) => v !== undefined))));
      },
      setTargets: p => {
        set(s => ({ budgetTargets: {
          combined: p.combined === undefined ? s.budgetTargets.combined : p.combined,
          personal: p.personal === undefined ? s.budgetTargets.personal : { ...s.budgetTargets.personal, [s.viewer]: p.personal },
        } }));
        return budgetWrite(() => budgetApi.setTargets(p));
      },
      deleteCategory: id => { set(s => ({ categories: s.categories.filter(c => c.id !== id) })); budgetWrite(() => budgetApi.deleteCategory(id)); },
      patchItem: (cid, iid, p) => {
        set(s => mapCat(s, cid, c => ({ ...c, items: c.items.map(i => i.id === iid ? { ...i, ...p } : i) })));
        budgetWrite(() => budgetApi.patchItem(iid, p));
      },
      patchPayment: (cid, iid, pid, p) => {
        set(s => mapCat(s, cid, c => ({ ...c, items: c.items.map(i => i.id !== iid ? i : { ...i, payments: i.payments.map(x => x.id === pid ? { ...x, ...p, custom: p.custom ? { ...x.custom, ...p.custom } : x.custom } : x) }) })));
        budgetWrite(() => budgetApi.patchPayment(pid, p));
      },
      addItem: (cid, p = {}) => {
        const id = uid('i'); const item = { id, name: p.name || 'New item', amount: p.amount ?? 0, payments: [] };
        set(s => mapCat(s, cid, c => ({ ...c, items: [...c.items, item] })));
        budgetWrite(() => budgetApi.addItem(cid, id, { name: item.name, amount: item.amount }));
        return id;
      },
      deleteItem: (cid, iid) => { set(s => mapCat(s, cid, c => ({ ...c, items: c.items.filter(i => i.id !== iid) }))); budgetWrite(() => budgetApi.deleteItem(iid)); },
      addPayment: (cid, iid, p = {}) => {
        const id = uid('p');
        set(s => mapCat(s, cid, c => ({ ...c, items: c.items.map(i => i.id !== iid ? i : { ...i, payments: [...i.payments, { id, spent: 0, note: '', sourceId: null, custom: {}, ...p }] }) })));
        budgetWrite(() => budgetApi.addPayment(iid, id, p));
        return id;
      },
      addCategory: (p = { name: 'New category', budget: 0 }) => {
        const id = uid('c');
        set(s => ({ categories: [...s.categories, { id, name: p.name, budget: p.budget, ownerId: p.ownerId, items: [] }] }));
        budgetWrite(() => budgetApi.addCategory(id, p));
        return id;
      },
      deletePayment: (cid, iid, pid) => {
        set(s => mapCat(s, cid, c => ({ ...c, items: c.items.map(i => i.id !== iid ? i : { ...i, payments: i.payments.filter(p => p.id !== pid) }) })));
        budgetWrite(() => budgetApi.deletePayment(pid));
      },
      addColumn: label => {
        const key = uid('c_');
        set(s => ({ columns: [...s.columns, { key, label, visible: true, custom: true }] }));
        return budgetWrite(() => budgetApi.addColumn(key, label));
      },
      patchColumn: (key, p) => {
        const column = get().columns.find(c => c.key === key);
        set(s => ({ columns: s.columns.map(c => c.key === key ? { ...c, ...p } : c) }));
        return column ? budgetWrite(() => budgetApi.patchColumn(column, p)) : SAVED;
      },
      removeColumn: key => {
        const column = get().columns.find(c => c.key === key);
        set(s => ({ columns: s.columns.filter(c => c.key !== key) }));
        if (column) budgetWrite(() => budgetApi.deleteColumn(column));
      },
      addSource: name => {
        const taken = get().sources.find(x => x.name.trim().toLowerCase() === name.trim().toLowerCase());
        if (taken) { get().say(`There is already a source called ${taken.name}`); return null; }
        const id = uid('s');
        set(s => ({ sources: [...s.sources, { id, name: name.trim(), side: null }] }));
        budgetWrite(() => budgetApi.addSource(id, name.trim()));
        return id;
      },
      renameSource: (id, name) => {
        const taken = get().sources.find(x => x.id !== id && x.name.trim().toLowerCase() === name.trim().toLowerCase());
        if (taken) { get().say(`There is already a source called ${taken.name}`); return; }
        set(s => ({ sources: s.sources.map(x => x.id === id ? { ...x, name: name.trim() } : x) }));
        budgetWrite(() => budgetApi.patchSource(id, { name: name.trim() }));
      },
      moveSource: (id, by) => {
        const list = [...get().sources]; const from = list.findIndex(x => x.id === id); const to = from + by;
        if (from < 0 || to < 0 || to >= list.length) return;
        const other = list[to].id;
        list.splice(to, 0, ...list.splice(from, 1));
        set({ sources: list });
        // A Coordinator's list leaves sources out, so its places aren't the server's.
        budgetWrite(() => mayRead('budget') ? budgetApi.patchSource(id, { position: to }) : budgetApi.moveSourcePast(id, other, by));
      },
      removeSource: id => {
        const s = get(); const source = s.sources.find(x => x.id === id);
        if (!source) return;
        const payments = s.categories.flatMap(c => c.items.flatMap(i => i.payments)).filter(p => p.sourceId === id).length;
        const contributions = s.contributions.filter(c => c.sourceId === id).length;
        if (payments || contributions) {
          const n = (k: number, w: string) => `${k} ${w}${k === 1 ? '' : 's'}`;
          s.say(`${source.name} is still used by ${n(payments, 'payment')} and ${n(contributions, 'contribution')}. Move or clear them first.`);
          return;
        }
        set(st => ({ sources: st.sources.filter(x => x.id !== id) }));
        budgetWrite(() => budgetApi.deleteSource(id));
      },
      setPledge: (sourceId, amount) => {
        const existing = get().contributions.find(c => c.sourceId === sourceId);
        if (existing) {
          set(s => ({ contributions: s.contributions.map(c => c === existing ? { ...c, amount } : c) }));
          budgetWrite(() => budgetApi.patchContribution(existing.id, amount));
        } else {
          const id = uid('k');
          set(s => ({ contributions: [...s.contributions, { id, sourceId, amount }] }));
          budgetWrite(() => budgetApi.addContribution(id, sourceId, amount));
        }
      },
      removeContribution: id => {
        set(s => ({ contributions: s.contributions.filter(c => c.id !== id) }));
        budgetWrite(() => budgetApi.deleteContribution(id));
      },
      startBudgetSave: () => {
        const failedBefore = budgetApi.writesFailed();
        return async () => {
          if (!usesApi) return true;
          await budgetApi.settled();
          await get().loadBudget();
          return budgetApi.writesFailed() === failedBefore;
        };
      },
      loadBudget: () => reload('budget', 'sources'),
      inviteGuests: async (ids, fid) => {
        // Fresh from the server first: the other partner may have recorded a reply since this page loaded.
        if (usesApi) set({ guests: await guestsApi.loadGuests() });
        const invite = get().guests.filter(g => ids.includes(g.id) && !g.rsvp[fid]);
        if (usesApi) {
          try { await Promise.all(invite.map(async g => get().upsert('guests', await guestsApi.setRsvp(g.id, fid, 'pending')))); }
          finally { void refreshSummary(); }
        } else set(s => ({ guests: s.guests.map(g => invite.some(x => x.id === g.id) ? { ...g, rsvp: { ...g.rsvp, [fid]: 'pending' } } : g) }));
        return invite.length;
      },
      loadGuests: () => reload('guests', 'guestSummary', 'hotels', 'pickups'),
      saveGuest: async (g, isNew) => {
        if (!usesApi) { get().upsert('guests', g); return; }
        await need('functions'); // RSVPs are kept only for functions known to invite guests
        const before = isNew ? undefined : get().guests.find(x => x.id === g.id);
        const guestFunctions = new Set(get().functions.filter(f => f.guestEvent).map(f => f.id));
        const saved = await guestsApi.saveGuest(g, before, guestFunctions);
        get().upsert('guests', saved);
        void refreshSummary();
        // The hotels' occupancy is the server's, across every side.
        if (JSON.stringify(before?.accommodation) !== JSON.stringify(g.accommodation)) set({ hotels: await logisticsApi.loadHotels() });
        // A new or changed pickup shows in the pickup list.
        if (JSON.stringify(before?.pickup) !== JSON.stringify(g.pickup)) set({ transport: await logisticsApi.loadTransport() });
      },
      deleteGuest: id => {
        get().remove('guests', id);
        if (usesApi) guestWrite(() => guestsApi.deleteGuest(id));
      },
      addHotel: async h => {
        const made = usesApi ? await logisticsApi.addHotel(h) : { id: uid('h'), totalRooms: h.rooms.length, ...h };
        set(s => ({ hotels: [...s.hotels, made] }));
      },
      loadVendors: () => refreshVendors(),
      saveVendor: async (v, isNew) => {
        if (!usesApi) { get().upsert('vendors', v); return; }
        const saved = await vendorsApi.saveVendor(v, isNew ? undefined : get().vendors.find(x => x.id === v.id));
        if (isNew) set(s => ({ vendors: [...s.vendors, saved] })); else get().upsert('vendors', saved);
        void refreshVendors();
      },
      setVendorStatus: (id, status) => {
        set(s => ({ vendors: s.vendors.map(v => v.id === id ? { ...v, status } : v) }));
        return usesApi ? vendorWrite(() => vendorsApi.setStatus(id, status)) : SAVED;
      },
      deleteVendor: id => {
        get().remove('vendors', id);
        if (usesApi) vendorWrite(() => vendorsApi.deleteVendor(id));
      },
      addVendorPayment: async (vendorId, p) => {
        if (!usesApi) return;  // mock vendors have a computed schedule, not instalments
        await vendorsApi.addPayment(vendorId, p);
        await refreshVendors();
      },
      setVendorPaymentPaid: (vendorId, paymentId, paidOn) => {
        set(s => ({ vendors: s.vendors.map(v => v.id !== vendorId ? v : { ...v, payments: v.payments?.map(p => p.id === paymentId ? { ...p, paidOn } : p) }) }));
        return usesApi ? vendorWrite(() => vendorsApi.setPaid(paymentId, paidOn)) : SAVED;
      },
      deleteVendorPayment: (vendorId, paymentId) => {
        set(s => ({ vendors: s.vendors.map(v => v.id !== vendorId ? v : { ...v, payments: v.payments?.filter(p => p.id !== paymentId) }) }));
        if (usesApi) vendorWrite(() => vendorsApi.deletePayment(paymentId));
      },
      loadShopping: () => reload('shopping'),
      saveShopping: async (it, isNew) => {
        if (!usesApi) { get().upsert('shopping', it); return; }
        const saved = await shoppingApi.saveItem(it, isNew ? undefined : get().shopping.find(x => x.id === it.id));
        if (isNew) set(s => ({ shopping: [...s.shopping, saved] })); else get().upsert('shopping', saved);
      },
      deleteShopping: id => {
        get().remove('shopping', id);
        if (usesApi) apiWrite(() => shoppingApi.deleteItem(id), () => get().loadShopping());
      },
      loadDocuments: () => reload('documents'),
      addDocument: async (file, folder, visibility) => {
        if (usesApi) {
          const doc = await documentsApi.addDocument(file, folder, visibility);
          set(s => ({ docs: [...s.docs, doc] }));
          return true;
        }
        const r = await pickFile(file);
        const doc: documentsApi.DocX = { id: uid('d'), folder, name: file.name, size: prettySize(file.size), added: seedWorkspace.today, owner: get().viewer, visibility, url: r.url };
        set(s => ({ docs: [...s.docs, doc] }));
        return r.persisted;
      },
      updateDocument: (d, change) => {
        get().upsert('docs', { ...d, ...change });
        return usesApi ? apiWrite(() => documentsApi.updateDocument(d.id, change), () => get().loadDocuments()) : SAVED;
      },
      deleteDocument: id => {
        get().remove('docs', id);
        if (usesApi) apiWrite(() => documentsApi.deleteDocument(id), () => get().loadDocuments());
      },
      setArrived: (fid, householdId, arrived) => {
        set(s => ({ checkins: { ...s.checkins, [fid]: { ...s.checkins[fid], households: s.checkins[fid]?.households?.map(h => h.householdId === householdId ? { ...h, arrived } : h) } } }));
        logisticsApi.setArrived(fid, householdId, arrived).then(now => set(s => ({ checkins: { ...s.checkins, [fid]: now } })),
          e => { get().say((e as Error).message); void reload(`checkin:${fid}`); });
      },
      updatePickup: async t => {
        const saved = usesApi ? await logisticsApi.updatePickup(t) : t;
        set(s => ({ transport: [...s.transport.filter(x => x.guestId !== t.guestId), saved] }));
      },
      tagGuests: async (ids, tag) => {
        const tagged = get().guests.filter(g => ids.includes(g.id) && !g.tags.includes(tag)).map(g => ({ ...g, tags: [...g.tags, tag] }));
        tagged.forEach(g => get().upsert('guests', g));
        return !usesApi || (await Promise.all(tagged.map(g => guestWrite(() => guestsApi.setTags(g.id, g.tags))))).every(Boolean);
      },
      // In api mode each change is shown at once, then the challenge is read
      // back: statuses, streak, grace and restarts are the server's to compute.
      setChallengeMode: m => {
        set(s => ({ chal: { ...s.chal, mode: m } }));
        if (usesApi) mySpaceWrite(() => myspaceApi.updateChallenge({ mode: m }));
      },
      saveChallenge: async (plan, rules) => {
        if (!usesApi) {
          set(s => ({ chal: { ...replanned(s.chal, plan.startDate ?? s.chal.startDate, plan.length ?? s.chal.log.length), mode: plan.mode ?? s.chal.mode } }));
          rules.forEach(r => get().addRule(r, ''));
          return;
        }
        challengeWrites++;
        try {
          if (Object.keys(plan).length) await myspaceApi.updateChallenge(plan);
          for (const r of rules) {
            const made = myspaceApi.ruleFromApi(await myspaceApi.addRule(r, ''));
            set(s => ({ chal: { ...s.chal, rules: [...s.chal.rules, made] } }));  // so trying again won't add it twice
          }
        } finally { challengeWrites++; await get().loadMySpace(); }
      },
      addRule: (label, detail) => {
        if (usesApi) return mySpaceWrite(() => myspaceApi.addRule(label, detail));
        set(s => ({ chal: { ...s.chal, rules: [...s.chal.rules, { id: uid('r'), label, detail, kind: 'check', mandatory: false }] } }));
        return SAVED;
      },
      patchRule: (id, p) => {
        edited();
        if (usesApi) ruleEdits.set(id, { ...ruleEdits.get(id), ...p });
        set(s => ({ chal: { ...s.chal, rules: s.chal.rules.map(r => r.id === id && !r.mandatory ? { ...r, ...p, mandatory: false } : r) } }));
      },
      commitRule: id => {
        const r = get().chal.rules.find(x => x.id === id), edit = ruleEdits.get(id);
        if (!edit || !r || r.mandatory) return;
        // Kept if the save fails, or if more was typed meanwhile.
        void mySpaceWrite(() => myspaceApi.updateRule(id, { label: r.label.trim() || 'Untitled rule', detail: r.detail }).then(() => { if (ruleEdits.get(id) === edit) ruleEdits.delete(id); }));
      },
      removeRule: id => {
        ruleEdits.delete(id);
        set(s => ({ chal: { ...s.chal, rules: s.chal.rules.filter(r => r.id !== id || r.mandatory) } }));
        if (usesApi) mySpaceWrite(() => myspaceApi.deleteRule(id));
      },
      patchDay: (date, change, save = true) => {
        const day = get().chal.log.find(d => d.date === date);
        if (!day) return;
        const p = change(day);
        set(s => ({ chal: { ...s.chal, log: s.chal.log.map(d => d.date === date ? withEdit(d, p) : d) } }));
        if (usesApi) editDay(date, p);
        if (save) get().commitDay(date);
      },
      commitDay: date => {
        if (usesApi) sendDay(date).catch(e => get().say((e as Error).message || 'Something went wrong'));
      },
      logWeight: async kg => {
        const date = todayISO();
        get().patchDay(date, () => ({ weightKg: kg }), false);
        if (usesApi) await sendDay(date);
      },
      setWeeklyPhoto: (week, url) => {
        set(s => ({ chal: { ...s.chal, weeklyPhotos: s.chal.weeklyPhotos.map(w => w.week === week ? { ...w, url, uploaded: !!url } : w) } }));
        if (usesApi) mySpaceWrite(() => myspaceApi.setWeeklyPhoto(week, url));
      },
      loadMySpace: () => reload('challenge', 'grooming', 'goals', 'habits', 'journal'),
      saveHabit: async (h, isNew) => {
        if (!usesApi) { get().upsert('habits', h); return; }
        const saved = own(isNew ? await myspaceApi.createHabit(h) : await myspaceApi.updateHabit(h));
        set(s => ({ habits: isNew ? [...s.habits, saved] : s.habits.map(x => x.id === h.id ? saved : x) }));
      },
      tickHabit: (h, date, done) => {
        const has = h.history.some(x => x.date === date);
        const history = has ? h.history.map(x => x.date === date ? { ...x, done } : x) : [...h.history, { date, done }].sort((a, b) => a.date.localeCompare(b.date));
        get().upsert('habits', { ...h, history });
        if (usesApi) mySpaceWrite(() => myspaceApi.logHabit(h.id, date, done));
      },
      deleteHabit: id => {
        get().remove('habits', id);
        if (usesApi) mySpaceWrite(() => myspaceApi.deleteHabit(id));
      },
      saveGoal: async (g, isNew) => {
        if (!usesApi) {
          const firstTarget = g.target !== null && (get().goals.find(x => x.id === g.id)?.target ?? null) === null;
          get().upsert('goals', firstTarget ? { ...g, start: g.start ?? g.current } : g);
          return;
        }
        const saved = own(isNew ? await myspaceApi.createGoal(g) : await myspaceApi.updateGoal(g));
        set(s => ({ goals: isNew ? [...s.goals, saved] : s.goals.map(x => x.id === g.id ? saved : x) }));
      },
      deleteGoal: id => {
        get().remove('goals', id);
        if (usesApi) mySpaceWrite(() => myspaceApi.deleteGoal(id));
      },
      addEntry: async text => {
        const entry = usesApi ? await myspaceApi.createEntry(text) : { id: uid('j'), owner: get().viewer, date: seedWorkspace.today, text };
        set(s => ({ journal: [entry, ...s.journal].sort((a, b) => b.date.localeCompare(a.date)) }));
      },
      saveEntry: e => {
        get().upsert('journal', e);
        return usesApi ? mySpaceWrite(() => myspaceApi.updateEntry(e)) : SAVED;
      },
      deleteEntry: id => {
        get().remove('journal', id);
        if (usesApi) mySpaceWrite(() => myspaceApi.deleteEntry(id));
      },
      upsertGrooming: (k, item) => {
        const it = item as unknown as { id: string };
        const isNew = !(get().grooming[k] as unknown as { id: string }[]).some(x => x.id === it.id);
        // In api mode a new item waits for the server's id, so trying again after a failure still adds it.
        if (!(usesApi && isNew)) set(s => {
          const list = s.grooming[k] as unknown as { id: string }[];
          return { grooming: { ...s.grooming, [k]: isNew ? [...list, it] : list.map(x => x.id === it.id ? it : x) } };
        });
        // Outfit plans have no API (shopping items cover them): mock mode only; the page hides them in api mode.
        if (usesApi && k !== 'outfits') {
          const body = myspaceApi.groomingBody(k as 'routines' | 'appointments', item as GroomingRoutine | Appointment);
          return mySpaceWrite(() => isNew ? myspaceApi.createGrooming(body) : myspaceApi.updateGrooming(it.id, body));
        }
        return SAVED;
      },
      removeGrooming: (k, id) => {
        set(s => ({ grooming: { ...s.grooming, [k]: (s.grooming[k] as unknown as { id: string }[]).filter(x => x.id !== id) } }));
        if (usesApi && k !== 'outfits') mySpaceWrite(() => myspaceApi.deleteGrooming(id));
      },
      revokeConnection: async id => {
        const gone = get().connections.find(c => c.id === id);
        set(s => ({ connections: s.connections.filter(c => c.id !== id) }));
        if (!usesApi) { get().say(`Disconnected ${gone?.clientName ?? 'the app'}`); return; }
        try { await connectionsApi.revokeConnection(id); get().say(`Disconnected ${gone?.clientName ?? 'the app'}`); }
        catch (e) { if (gone) set(s => ({ connections: [gone, ...s.connections] })); get().say(`Couldn't disconnect: ${(e as Error).message}`); }
      },
      loadCalendarFeed: async () => {
        if (!usesApi) { set(s => ({ calendarFeed: s.calendarFeed ?? null })); return true; }
        try { set({ calendarFeed: await calendarFeedApi.loadCalendarFeed() }); return true; }
        catch (e) { get().say(`Couldn't load your calendar link: ${(e as Error).message}`); return false; }
      },
      makeCalendarFeed: async () => {
        if (!usesApi) {
          set({ calendarFeed: { createdAt: new Date().toISOString(), lastFetchedAt: null, url: `https://<your API>/api/v1/calendar/feed/${uid('demo')}.ics` } });
          return;
        }
        try { set({ calendarFeed: await calendarFeedApi.makeCalendarFeed() }); }
        catch (e) { get().say(`Couldn't make a calendar link: ${(e as Error).message}`); }
      },
      revokeCalendarFeed: async () => {
        if (usesApi) {
          try { await calendarFeedApi.revokeCalendarFeed(); }
          catch (e) { get().say(`Couldn't revoke the calendar link: ${(e as Error).message}`); return; }
        }
        set({ calendarFeed: null });
        get().say('Calendar link revoked');
      },
      loadSlack: async () => {
        if (usesApi) { set({ slack: await slackApi.loadSlack() }); return; }
        const link = mockSlackCode ? { askHour: 21, linkedAt: new Date().toISOString() } : get().slack?.link ?? null;
        mockSlackCode = false;
        set({ slack: { available: true, link } });
      },
      makeSlackCode: async () => {
        if (usesApi) return slackApi.makeSlackCode();
        mockSlackCode = true;
        return { code: 'K7QM2XWP', message: 'link K7QM2XWP', expiresAt: new Date(Date.now() + 15 * 60_000).toISOString() };
      },
      setSlackHour: async askHour => {
        if (usesApi) { set({ slack: await slackApi.setSlackHour(askHour) }); return; }
        set(s => ({ slack: s.slack?.link ? { ...s.slack, link: { ...s.slack.link, askHour } } : s.slack }));
      },
      unlinkSlack: async () => {
        if (usesApi) await slackApi.unlinkSlack();
        set(s => ({ slack: { available: s.slack?.available ?? true, link: null } }));
      },
      saveAlerts: (change, said) => {
        set(s => withAlerts(s, change));
        const { enabled, days, toSelf } = myAlerts(get());
        if (usesApi) writeAlerts(() => alertsApi.saveAlerts(enabled, days, toSelf), said); else get().say(said);
      },
      addRecipient: async (name, email) => {
        if (!usesApi && [myAlerts(get()).email, ...myAlerts(get()).recipients.map(r => r.email)].includes(email)) throw new Error('That address is on the list already');
        const made = usesApi ? await recipientCall(() => alertsApi.addRecipient(name, email)) : { id: uid('ar'), name, email, ...demoAsked() };
        set(s => withAlerts(s, { recipients: [...myAlerts(s).recipients.filter(r => r.id !== made.id), made] }));
        return made;
      },
      changeRecipient: async (id, change) => {
        const now = myAlerts(get()).recipients.find(r => r.id === id);
        if (!usesApi && change.email && [myAlerts(get()).email, ...myAlerts(get()).recipients.filter(r => r.id !== id).map(r => r.email)].includes(change.email)) throw new Error('That address is on the list already');
        const saved: AlertRecipient = usesApi || !now ? await recipientCall(() => alertsApi.changeRecipient(id, change))
          : { ...now, ...change, ...(change.email && change.email !== now.email ? demoAsked()
            : change.paused !== undefined && (now.state === 'receiving' || now.state === 'paused') && { state: change.paused ? 'paused' as const : 'receiving' as const }) };
        set(s => withRecipient(s, saved));
        return saved;
      },
      askRecipientAgain: async id => {
        const now = myAlerts(get()).recipients.find(r => r.id === id);
        const asked = usesApi || !now ? await recipientCall(() => alertsApi.askRecipientAgain(id)) : { ...now, ...demoAsked(), state: now.state };
        set(s => withRecipient(s, asked));
        return asked;
      },
      removeRecipient: async id => {
        if (usesApi) await recipientCall(() => alertsApi.removeRecipient(id));
        set(s => withAlerts(s, { recipients: myAlerts(s).recipients.filter(r => r.id !== id) }));
      },
      setItemAlert: (kind, itemId, days) => {
        set(s => withAlerts(s, { items: [...myAlerts(s).items.filter(i => !(i.kind === kind && i.itemId === itemId)), ...(days ? [{ kind, itemId, days }] : [])] }));
        if (usesApi) writeAlerts(() => alertsApi.setItemAlert(kind, itemId, days));
      },
      sendTestAlert: async () => { if (usesApi) await alertsApi.sendTestAlert(); },
      loadJourney: () => reload('memories'),
      saveMemory: async (m, isNew) => {
        if (!usesApi) { get().upsert('memories', m); return; }
        const saved = await journeyApi.saveMemory(m, isNew ? undefined : get().memories.find(x => x.id === m.id));
        if (isNew) set(s => ({ memories: [...s.memories, saved] })); else get().upsert('memories', saved);
        void get().loadJourney();  // the server keeps them oldest first
      },
      deleteMemory: id => {
        get().remove('memories', id);
        if (usesApi) apiWrite(() => journeyApi.deleteMemory(id), () => get().loadJourney());
      },
      loadDecisions: () => reload('decisions'),
      saveDecision: async (d, before) => {
        // Refused because it changed or went meanwhile: show what it is now.
        const saved = usesApi ? await decisionsApi.saveDecision(d, before).catch(e => { if (before) void get().loadDecisions(); throw e; }) : d;
        if (before) get().upsert('decisions', saved); else set(s => ({ decisions: [saved, ...s.decisions] }));
        void get().loadDecisions();  // the server lists them open first, then by date
      },
      deleteDecision: id => {
        get().remove('decisions', id);
        if (usesApi) apiWrite(() => decisionsApi.deleteDecision(id), () => get().loadDecisions());
      },
      loadTrip: () => reload('trip'),
      patchTrip: p => {
        set(s => ({ trip: { ...s.trip, ...p } }));
        return usesApi ? tripWrite(() => journeyApi.patchTrip(p)) : SAVED;
      },
      upsertResearch: r => {
        const isNew = !get().trip.research.some(x => x.id === r.id);
        // A new item waits for the server's id (votes need it); an edit shows at once.
        if (usesApi && isNew) return tripWrite(() => journeyApi.saveResearch(r, true));
        set(s => ({ trip: { ...s.trip, research: isNew ? [...s.trip.research, r] : s.trip.research.map(x => x.id === r.id ? r : x) } }));
        return usesApi ? tripWrite(() => journeyApi.saveResearch(r, isNew)) : SAVED;
      },
      removeResearch: id => {
        set(s => ({ trip: { ...s.trip, research: s.trip.research.filter(x => x.id !== id) } }));
        if (usesApi) tripWrite(() => journeyApi.deleteResearch(id));
      },
      vote: (id, who, dir) => {
        const now = get().trip.research.find(r => r.id === id)?.votes[who] === dir ? undefined : dir;
        set(s => ({ trip: { ...s.trip, research: s.trip.research.map(r => r.id !== id ? r : { ...r, votes: { ...r.votes, [who]: now } }) } }));
        if (usesApi) tripWrite(() => journeyApi.vote(id, now ?? null));
      },
      saveDay: d => {
        const isNew = !get().trip.days.some(x => x.id === d.id);
        if (usesApi && isNew) return tripWrite(() => journeyApi.saveDay(d, true));
        set(s => ({ trip: { ...s.trip, days: isNew ? [...s.trip.days, d] : s.trip.days.map(x => x.id === d.id ? d : x) } }));
        return usesApi ? tripWrite(() => journeyApi.saveDay(d, isNew)) : SAVED;
      },
      deleteDay: id => {
        set(s => ({ trip: { ...s.trip, days: s.trip.days.filter(x => x.id !== id) } }));
        if (usesApi) tripWrite(() => journeyApi.deleteDay(id));
      },
      addPacking: (list, item) => {
        // In api mode the new item waits for its id; the other partner's list is never ours to add to.
        if (usesApi) return list === 'partner' ? Promise.resolve(false) : tripWrite(() => journeyApi.addPacking(item, list));
        set(s => ({ trip: { ...s.trip, packing: { ...s.trip.packing, [list]: [...s.trip.packing[list], { item, packed: false }] } } }));
        return SAVED;
      },
      togglePacking: (list, i) => {
        const p = get().trip.packing[list][i];
        if (!p) return;
        set(s => ({ trip: { ...s.trip, packing: { ...s.trip.packing, [list]: s.trip.packing[list].map((x, j) => j === i ? { ...x, packed: !x.packed } : x) } } }));
        if (usesApi && p.id) { const id = p.id; tripWrite(() => journeyApi.setPacked(id, !p.packed)); }
      },
      removePacking: (list, i) => {
        const p = get().trip.packing[list][i];
        set(s => ({ trip: { ...s.trip, packing: { ...s.trip.packing, [list]: s.trip.packing[list].filter((_, j) => j !== i) } } }));
        if (usesApi && p?.id) { const id = p.id; tripWrite(() => journeyApi.deletePacking(id)); }
      },
      addTripDoc: name => {
        if (usesApi) return tripWrite(() => journeyApi.addTripDocument(name));
        set(s => ({ trip: { ...s.trip, documents: [...s.trip.documents, { name, done: false }] } }));
        return SAVED;
      },
      toggleTripDoc: i => {
        const d = get().trip.documents[i];
        if (!d) return;
        set(s => ({ trip: { ...s.trip, documents: s.trip.documents.map((x, j) => j === i ? { ...x, done: !x.done } : x) } }));
        if (usesApi && d.id) { const id = d.id; tripWrite(() => journeyApi.setTripDocumentDone(id, !d.done)); }
      },
      attachTripDoc: async (i, file) => {
        const d = get().trip.documents[i];
        if (!d) return;
        if (usesApi) { if (d.id) { const id = d.id; tripWrite(() => journeyApi.attachTripDocument(id, file)); } return; }
        const r = await pickFile(file);
        set(s => ({ trip: { ...s.trip, documents: s.trip.documents.map((x, j) => j === i ? { ...x, file: { name: file.name, url: r.url } } : x) } }));
      },
      removeTripDoc: i => {
        const d = get().trip.documents[i];
        set(s => ({ trip: { ...s.trip, documents: s.trip.documents.filter((_, j) => j !== i) } }));
        if (usesApi && d?.id) { const id = d.id; tripWrite(() => journeyApi.deleteTripDocument(id)); }
      },
      resetAll: () => { set({ ...initial() }); void get; },
    }),
    {
      name: PERSIST_KEY,
      version: 6, // 6: the demo couple is Joel & Tara; 5: decisions' options have ids (#64); 4: weights are in the day logs, goals have a start (#50, #52); 3: Sources (#34), visible or private (#36)
      storage: safeStorage,
      migrate: old => { const theme = (old as Partial<State> | null)?.theme; return (theme ? { theme } : {}) as Partial<State>; },  // the look outlives the old data
      // In api mode, never bring back server data a mock-mode session saved here.
      merge: (saved, current) => {
        const keep = usesApi ? [...API_SLICES] : [];
        const old = Object.values((saved as Partial<State> | undefined)?.alerts ?? {}).some(a => !a.recipients);
        if (old) keep.push('alerts');  // saved before anyone could be added (#70)
        return { ...current, ...(saved as Partial<State>), ...Object.fromEntries(keep.map(k => [k, current[k as keyof State]])) };
      },
      partialize: s => Object.fromEntries(Object.entries(s).filter(([k, v]) => typeof v !== 'function' && !['aiOpen', 'quickOpen', 'searchOpen', 'toast', ...(usesApi ? API_SLICES : [])].includes(k))) as Partial<State>,
    },
  ),
);
/** A slice's name in a sentence, the access area (Me.can) that lets a member read it, and its load. */
const SLICES: Record<Exclude<Slice, `${string}:${string}`>, [name: string, area: string, fetch: () => Promise<Partial<State> | ((s: State) => Partial<State>) | null>]> = {
  members: ['the members', 'members', async () => {
    const members = (await fetchMembers()).map(memberFromApi), me = useSession.getState().me?.member.id;
    return { members, ...(me && { viewer: slug(me) }) };
  }],
  workspace: ['the wedding date', 'workspace', async () => ({ workspace: await calendarApi.loadWorkspace() })],
  functions: ['the functions', 'functions', async () => ({ functions: await calendarApi.loadFunctions() })],
  events: ['the calendar', 'calendar', async () => ({ events: await calendarApi.loadEvents(calendarApi.istDay(-CALENDAR_BEFORE), calendarApi.istDay(CALENDAR_AFTER)) })],
  tasks: ['tasks', 'tasks', async () => ({ tasks: await tasksApi.loadTasks() })],
  budget: ['the budget', 'budget', async () => {
    const before = budgetApi.writesStarted();
    const b = await budgetApi.loadBudget();
    // An edit made while this was loading wins: its own write reloads when it lands.
    if (budgetApi.writesStarted() !== before) return null;
    return { categories: b.categories, columns: b.columns, sources: b.sources, contributions: b.contributions, budgetTargets: b.targets, budgetTotals: b.totals };
  }],
  // A Coordinator's part of it: their sides' sources, with nothing else from the sheet.
  sources: ['the contributions', 'contributions', async () => {
    const before = budgetApi.writesStarted();
    const got = await budgetApi.loadSources();
    return budgetApi.writesStarted() === before ? got : null;
  }],
  guests: ['guests', 'guests', async () => ({ guests: await guestsApi.loadGuests() })],
  guestSummary: ['guests', 'guests', async () => ({ guestSummary: await guestsApi.loadSummary() })],
  hotels: ['hotels', 'logistics', async () => ({ hotels: await logisticsApi.loadHotels() })],
  pickups: ['pickups', 'logistics', async () => ({ transport: await logisticsApi.loadTransport() })],
  vendors: ['vendors', 'vendors', async () => ({ vendors: await vendorsApi.loadVendors() })],
  vendorSummary: ['vendors', 'vendors', async () => ({ vendorSummary: await vendorsApi.loadSummary() })],
  shopping: ['shopping', 'shopping', async () => ({ shopping: await shoppingApi.loadShopping() })],
  documents: ['documents', 'documents', async () => ({ docs: await documentsApi.loadDocuments() })],
  challenge: ['your challenge', 'mySpace', async () => {
    const writes = challengeWrites;
    const c = await myspaceApi.loadChallenge();
    // A challenge read before the latest write is dropped: every write is followed by a read of its own (#51).
    return writes === challengeWrites ? () => ({ chal: withEdits(challengeFromApi(c)) }) : null;
  }],
  grooming: ['your grooming plan', 'mySpace', async () => {
    const g = await myspaceApi.loadGrooming(useStore.getState().viewer);
    return s => ({ grooming: { ...g, outfits: s.grooming.outfits } });
  }],
  goals: ['your goals', 'mySpace', async () => ({ goals: (await myspaceApi.loadGoals()).map(own) })],
  habits: ['your habits', 'mySpace', async () => ({ habits: (await myspaceApi.loadHabits()).map(own) })],
  journal: ['your journal', 'mySpace', async () => ({ journal: await myspaceApi.loadJournal() })],
  // With no other partner yet the API answers 404, so these aren't asked for.
  partnerStatus: ["your partner's progress", 'partnerStatus', async () => ({ partnerStatus: otherPartner() ? await myspaceApi.loadPartnerStatus() : null })],
  partnerGoals: ["your partner's goals", 'partnerStatus', async () => withPartner(otherPartner() && await myspaceApi.loadPartnerGoals())],
  partnerGrooming: ["your partner's grooming plan", 'partnerStatus', async () => {
    const other = otherPartner();
    return withPartner(other && await myspaceApi.loadPartnerGrooming(other.id));
  }],
  activity: ['the activity', 'workspace', async () => ({ activity: await connectionsApi.loadActivity() })],
  connections: ['connected apps', 'workspace', async () => ({ connections: await connectionsApi.loadConnections() })],
  alerts: ['your email alerts', 'workspace', async () => ({ alerts: { me: await alertsApi.loadAlerts() } })],
  memories: ['Our Journey', 'journey', async () => ({ memories: await journeyApi.loadMemories() })],
  decisions: ['the decisions', 'decisions', async () => ({ decisions: await decisionsApi.loadDecisions() })],
  trip: ['the honeymoon', 'honeymoon', async () => {
    const other = otherPartner();
    return { trip: await journeyApi.loadTrip({ me: useStore.getState().viewer, partner: other && { id: other.id, short: other.short } }) };
  }],
};
const otherPartner = () => { const s = useStore.getState(); return s.members.find(m => m.role === 'owner' && m.id !== s.viewer); };
const withPartner = (items: Partial<myspaceApi.PartnerItems> | undefined) => (s: State): Partial<State> =>
  ({ partnerItems: items ? { goals: [], habits: [], routines: [], appointments: [], ...s.partnerItems, ...items } : null });

/** Whether the viewer's role lets them read an area of the workspace (docs/access.md, Me.can); mock mode is a Partner's. */
export const mayRead = (area: string) => !usesApi || !['none', undefined].includes(useSession.getState().me?.can[area]);
/** Whether they may change what they see of an area. Only for functions and run-sheets: `scoped` means less elsewhere
 * (a Coordinator can't change appointments, a Helper only ticks tasks). */
export const mayChange = (area: 'functions' | 'runSheets') => !usesApi || ['full', 'scoped'].includes(useSession.getState().me?.can[area] ?? '');

/** Whose guests the viewer may add: a Coordinator's are on their sides. */
export const mySides = (): Guest['side'][] => {
  const m = useSession.getState().me?.member;
  return m?.role === 'coordinator' ? m.scope?.sides ?? [] : m?.role === 'helper' ? [] : ['bride', 'groom', 'friends'];
};
/** Whether the viewer has a source to manage: only the two families' sources belong to a side. */
export const mayManageSources = () => mayRead('contributions') && mySides().some(s => s !== 'friends');
/** Whether the viewer sees the whole function. A Coordinator gets the others only as labels for RSVP columns. */
export const inMyScope = (f: { id: string }) => {
  const m = useSession.getState().me?.member;
  return m?.role !== 'coordinator' || !!m.scope?.functionIds?.includes(f.id);
};

/** A slice of its own for each function: its run-sheet, its check-in list. */
const perFunction = (s: Slice, fid: string): (typeof SLICES)['members'] => s.startsWith('sheet:')
  ? ['the run-sheet', 'runSheets', async () => { const sheet = sortSheet(await calendarApi.loadRunSheet(fid)); return x => ({ runSheets: { ...x.runSheets, [fid]: sheet } }); }]
  : ['the check-in list', 'checkin', async () => { const now = await logisticsApi.loadCheckin(fid); return x => ({ checkins: { ...x.checkins, [fid]: now } }); }];
const sliceOf = (s: Slice) => s.includes(':') ? perFunction(s, s.slice(s.indexOf(':') + 1)) : SLICES[s as keyof typeof SLICES];
connect({
  name: s => sliceOf(s)[0],
  allowed: s => mayRead(sliceOf(s)[1]),
  fetch: async s => { const got = await sliceOf(s)[2](); return got && (() => useStore.setState(got)); },
  busy: () => writing() || budgetApi.unsaved() || pendingTaskEdits.size > 0,
  say: t => useStore.getState().say(t),
});

// The Workspace comes with /me, so the countdown is known before anything else is asked for.
if (usesApi) useSession.subscribe((now, was) => {
  if (!now.me || now.me.workspace === was.me?.workspace) return;
  useStore.setState({ workspace: calendarApi.workspaceFromApi(now.me.workspace) });
  markReady('workspace');
});

export { upcomingPayments };


export interface DuePayment { id: string; vendorId?: string; vendor: string; instalment: string; amount: number; due: string; paid: boolean }

/** Payments to vendors still to make: the vendors' unpaid instalments in api
 * mode (and ones paid today, so a tick doesn't vanish), the mock's otherwise. */
export function useDuePayments(): { list: DuePayment[]; markPaid: (p: DuePayment) => Promise<boolean> } {
  const vendors = useStore(s => s.vendors); const paidPayments = useStore(s => s.paidPayments);
  const today = todayISO();
  const list = usesApi
    ? vendors.flatMap(v => (v.payments ?? []).filter(p => !p.paidOn || p.paidOn >= today).map(p => ({
        id: p.id, vendorId: v.id, vendor: v.name, instalment: p.instalment ?? 'Instalment', amount: p.amount, due: p.due, paid: !!p.paidOn,
      }))).sort((a, b) => a.due.localeCompare(b.due))
    : upcomingPayments.map(p => ({ ...p, paid: !!paidPayments[p.id] }));
  const markPaid = (p: DuePayment) => {
    if (p.vendorId) return useStore.getState().setVendorPaymentPaid(p.vendorId, p.id, today);
    useStore.setState(st => ({ paidPayments: { ...st.paidPayments, [p.id]: true } }));
    return SAVED;
  };
  return { list, markPaid };
}
