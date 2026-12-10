/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DATA_BASE_URL?: string;
  readonly VITE_BASE?: string;
  /** Data mover overrides (src/move/protocol.ts), for local testing only. */
  readonly VITE_MOVE_FROM?: string;
  readonly VITE_MOVE_TO?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv & { readonly BASE_URL: string };
}
