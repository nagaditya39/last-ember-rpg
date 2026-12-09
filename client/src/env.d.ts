declare const __DEMO__: boolean;

interface ImportMetaEnv {
  /** Socket.IO backend (e.g. https://mid-game.duckdns.org). Unset = same origin, which the Vite proxy handles in dev. */
  readonly VITE_SERVER_URL?: string;
  /** Public root players open (e.g. https://user.github.io/last-ember-rpg). Unset = the page we are on. */
  readonly VITE_PUBLIC_URL?: string;
}
interface ImportMeta {
  readonly env: ImportMetaEnv;
}
