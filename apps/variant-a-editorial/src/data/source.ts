/**
 * Where Variant A's data comes from: `mock` (the default; works offline, saved
 * in localStorage) or `api` (the Forever API, module by module; Tasks first).
 * Set with VITE_DATA_SOURCE at dev or build time; see README.
 */
export type DataSource = 'mock' | 'api';

export const dataSource: DataSource = import.meta.env.VITE_DATA_SOURCE === 'api' ? 'api' : 'mock';
export const usesApi = dataSource === 'api';
