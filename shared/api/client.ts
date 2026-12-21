/**
 * The Forever API, typed from docs/openapi.yaml (see schema.d.ts, generated).
 * Every app makes its client here so they all speak the same wire.
 */
import createClient from 'openapi-fetch';
import type { components, paths } from './schema';

export type Schemas = components['schemas'];
export type Api = ReturnType<typeof createApi>;

/** Thrown for any non-2xx answer; carries the RFC 9457 problem body. */
export class ApiProblem extends Error {
  constructor(readonly status: number, readonly problem: Schemas['Problem'] | undefined) {
    super(problem?.title ?? `HTTP ${status}`);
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
