/**
 * Display preferences: display mode (Easy / Expert) and language (vi / en).
 *
 * DISPLAY ONLY (Master Spec §3.M): nothing in src/app/** or packages/sdk may read these values;
 * they never reach calldata, limits, safety checks or warnings (enforced by test/ui-prefs.test.ts).
 *
 * Storage is best-effort: every access is wrapped, so a browser that blocks localStorage (private
 * mode, disabled site data, sandboxed iframe) still gets a working page with the defaults.
 */
export type DisplayMode = 'easy' | 'expert';
export type Lang = 'vi' | 'en';
export type Prefs = { readonly mode: DisplayMode; readonly lang: Lang };

/** First visit: Easy mode, Vietnamese (Owner 18/11/2026). */
export const DEFAULT_PREFS: Prefs = { mode: 'easy', lang: 'vi' };

export const PREF_KEYS = { mode: 'liqsentry.displayMode', lang: 'liqsentry.lang' } as const;

/** The subset of the Web Storage API used here. */
export type KeyValueStore = Pick<Storage, 'getItem' | 'setItem'>;

/** Returns the browser's localStorage, or undefined when it is missing or access throws. */
export function browserStore(): KeyValueStore | undefined {
  try {
    const s = (globalThis as { localStorage?: KeyValueStore }).localStorage;
    return s ?? undefined;
  } catch {
    return undefined;
  }
}

const isMode = (v: unknown): v is DisplayMode => v === 'easy' || v === 'expert';
const isLang = (v: unknown): v is Lang => v === 'vi' || v === 'en';

function safeGet(store: KeyValueStore | undefined, key: string): string | null {
  if (store === undefined) return null;
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

/** Reads saved preferences; unknown, missing or unreadable values fall back to the defaults. */
export function loadPrefs(store: KeyValueStore | undefined): Prefs {
  const mode = safeGet(store, PREF_KEYS.mode);
  const lang = safeGet(store, PREF_KEYS.lang);
  return { mode: isMode(mode) ? mode : DEFAULT_PREFS.mode, lang: isLang(lang) ? lang : DEFAULT_PREFS.lang };
}

/** Saves preferences; returns false (and changes nothing else) when the store refuses the write. */
export function savePrefs(store: KeyValueStore | undefined, p: Prefs): boolean {
  if (store === undefined) return false;
  try {
    store.setItem(PREF_KEYS.mode, p.mode);
    store.setItem(PREF_KEYS.lang, p.lang);
    return true;
  } catch {
    return false;
  }
}

/** The subset of the DOM that applyDocumentLang touches. */
export type LangDocument = { readonly documentElement: { lang: string } };

/**
 * Sets `<html lang>` to the chosen language (P7-6c-2), so screen readers, translation prompts and hyphenation follow the content.
 * The static index.html says "vi" (the default); this keeps it in step when the user switches. No document, or one that throws: nothing happens.
 */
export function applyDocumentLang(doc: LangDocument | undefined, lang: Lang): void {
  if (doc === undefined) return;
  try {
    doc.documentElement.lang = lang;
  } catch {
    /* no usable document (non-browser render): nothing to update */
  }
}
