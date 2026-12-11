/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `api` to use the Forever API (see src/data/source.ts); anything else is mock. */
  readonly VITE_DATA_SOURCE?: string;
}
interface ImportMeta { readonly env: ImportMetaEnv }
