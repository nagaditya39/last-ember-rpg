/// <reference types="vite/client" />

declare const __DEMO__: boolean;

interface ImportMetaEnv {
  readonly VITE_SERVER_URL?: string;
  readonly VITE_PUBLIC_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
