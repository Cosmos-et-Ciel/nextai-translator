/** Set by `vite.config.tauri.ts`; absent in the tests. */
declare const __BUILD__: { commit: string; date: string } | undefined

/** What this is: the version number never changes, the commit does. */
export const BUILD = typeof __BUILD__ === 'undefined' ? { commit: '', date: '' } : __BUILD__
