/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** origin of the indexer read API (default http://127.0.0.1:8787) */
  readonly VITE_LIQSENTRY_API_URL?: string;
}
