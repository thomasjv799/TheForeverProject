/**
 * The Forever API, typed from docs/openapi.yaml (see schema.d.ts, generated).
 * Every app makes its client here so they all speak the same wire.
 */
import createClient from 'openapi-fetch';
import type { components, paths } from './schema';

export type Schemas = components['schemas'];
export type Api = ReturnType<typeof createApi>;

/** Field names whose own words wouldn't mean much on screen; the rest are split up ("nextStep": "next step"). */
const FIELD_WORDS: Record<string, string> = {
  at: 'pickup point', checkIn: 'check-in', checkOut: 'check-out', due: 'due date', forMember: 'for whom', from: 'from date', to: 'to date', label: 'name', photoFileId: 'photo',
  receiptFileId: 'receipt', return: 'return date', segment: 'what happens', startDate: 'start date', timeNote: 'time', totalNote: 'note', waterMl: 'water', weightKg: 'weight',
};
const words = (field: string) => FIELD_WORDS[field]
  ?? field.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/ id(s?)$/, '$1');
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "body.milestones.0.label" as "Milestone 1 name". */
function fieldName(path: string): string {
  const parts = path.split('.').slice(1).filter(p => p !== 'scope');  // the first says body, query or path
  const custom = parts.indexOf('custom');
  if (custom >= 0) return 'Custom column';  // what follows is the column's key
  return capital(parts.map((p, i) => /^\d+$/.test(p) ? String(Number(p) + 1)
    : /^\d+$/.test(parts[i + 1] ?? '') ? words(p).replace(/s$/, '') : words(p)).join(' '));
}

/** What the API's validator says about a field, in plain words. */
function fieldProblem({ field, message }: { field: string; message: string }): string {
  const name = fieldName(field);
  const limit = (re: RegExp) => re.exec(message)?.[1];
  if (/^Field required|at least 1 character/.test(message)) return `${name} can't be empty`;
  const chars = limit(/at most (\d+) character/);
  if (chars) return `${name} can be at most ${chars} characters`;
  const items = limit(/at most (\d+) item/);
  if (items) return `${name} can have at most ${items} entries`;
  if (/match pattern/.test(message)) return /time$/i.test(name) ? `${name} must be a clock time, like 5:00 PM` : `${name} isn't in the right format`;
  if (/valid date/.test(message)) return `${name} must be a date`;
  if (/valid (integer|number)/.test(message)) return `${name} must be a number`;
  const least = limit(/greater than or equal to (\S+)/), most = limit(/less than or equal to (\S+)/);
  if (least) return `${name} must be at least ${least}`;
  if (most) return `${name} must be at most ${most}`;
  const over = limit(/greater than (\S+)/), under = limit(/less than (\S+)/);
  if (over) return `${name} must be more than ${over}`;
  if (under) return `${name} must be less than ${under}`;
  const own = limit(/^Value error, (.+)/);
  return own ? `${name} ${own}` : `${name} isn't valid`;
}

/** A problem as a sentence a screen can show: a validation error names its fields in plain words (#53). */
export function problemMessage(problem: Schemas['Problem']): string {
  if (problem.type !== '/problems/validation') return problem.title;
  const fields = (problem.errors ?? []).filter(e => e.field.includes('.'));
  if (fields.length) return [...new Set(fields.map(fieldProblem))].slice(0, 3).join('. ');
  // The API's own sentences name fields as the wire does ("checkOut can't be before checkIn").
  return capital(problem.title.replace(/\b[a-z]+(?:[A-Z][a-z]+)+\b/g, words).replace("can't be null", "can't be empty"));
}

/** Thrown for any non-2xx answer; carries the RFC 9457 problem body. Its message is for the screen: match on `problem`. */
export class ApiProblem extends Error {
  constructor(readonly status: number, readonly problem: Schemas['Problem'] | undefined) {
    super(problem?.title ? problemMessage(problem) : `HTTP ${status}`);
  }
}

/**
 * `baseUrl` is the API's root, e.g. `/api/v1` behind a same-origin proxy.
 * The session is a cookie, so every request sends credentials.
 */
export function createApi(baseUrl = '/api/v1') {
  return createClient<paths>({ baseUrl, credentials: 'include', fetch: retryOverload() });
}

/** Methods safe to send twice: a POST cut off by the edge may still have saved. */
const RETRIED = new Set(['GET', 'HEAD', 'PUT', 'DELETE']);

/**
 * Cloudflare's own 503 (error 1102: the Worker ran out of CPU or memory) is
 * plain text; the API's 503s (database or storage down) are problem+json.
 */
export function isEdgeOverload(response: Response): boolean {
  return response.status === 503 && !(response.headers.get('content-type') ?? '').includes('problem+json');
}

/**
 * A fetch that sends a safe request once more, after a short pause, when the
 * edge answered it with an overload 503. Writes that create (POST) and edits
 * (PATCH) are not retried; their callers see the 503.
 */
export function retryOverload(
  base: typeof fetch = (input, init) => globalThis.fetch(input, init),
  pause = () => new Promise(resolve => setTimeout(resolve, 200 + Math.random() * 300)),
): typeof fetch {
  return async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    if (!RETRIED.has(request.method)) return base(request);
    const again = request.clone();
    const first = await base(request);
    if (!isEdgeOverload(first)) return first;
    await first.body?.cancel();  // an unread body keeps the request open
    await pause();
    return base(again);
  };
}

/** Unwraps an openapi-fetch result: the data, or an ApiProblem. */
export async function must<T>(
  call: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await call;
  if (!response.ok) throw new ApiProblem(response.status, error as Schemas['Problem'] | undefined);
  return data as T;
}
