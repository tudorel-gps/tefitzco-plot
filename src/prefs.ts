// Preferences kept in this browser (localStorage), never sent anywhere.
// Every access is wrapped in try/catch: storage can be blocked or full.

import type { Lang } from './i18n';

export type ThemePref = 'auto' | 'light' | 'dark';

export interface Prefs {
  lang?: Lang;
  theme: ThemePref;
}

// TODO(template): use your tool's own key so tools on the same domain do not mix their data.
export const PREFS_KEY = 'tefitzco-tool:prefs';

export function loadPrefs(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): Prefs {
  try {
    const v = JSON.parse(storage?.getItem(PREFS_KEY) ?? '{}') as Partial<Prefs>;
    const theme: ThemePref = v.theme === 'light' || v.theme === 'dark' ? v.theme : 'auto';
    return { lang: v.lang, theme };
  } catch {
    return { theme: 'auto' };
  }
}

/** Save; returns false if the browser refused. */
export function savePrefs(p: Prefs, storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage): boolean {
  try {
    storage?.setItem(PREFS_KEY, JSON.stringify(p));
    return true;
  } catch {
    return false;
  }
}

/** Apply the theme: no attribute follows the system, otherwise html[data-theme] forces it. */
export function applyTheme(root: HTMLElement, theme: ThemePref): void {
  if (theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = theme;
}
