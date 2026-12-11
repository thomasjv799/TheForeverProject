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
  return createClient<paths>({ baseUrl, credentials: 'include' });
}

/** Unwraps an openapi-fetch result: the data, or an ApiProblem. */
export async function must<T>(
  call: Promise<{ data?: T; error?: unknown; response: Response }>,
): Promise<T> {
  const { data, error, response } = await call;
  if (!response.ok) throw new ApiProblem(response.status, error as Schemas['Problem'] | undefined);
  return data as T;
}
