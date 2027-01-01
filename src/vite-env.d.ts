/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_APP_EDITION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

// stamped by vite.config.ts at build time
declare const __BUILD_ID__: string;
declare const __BUILD_COMMIT__: string;
declare const __BUILD_AT__: string;
