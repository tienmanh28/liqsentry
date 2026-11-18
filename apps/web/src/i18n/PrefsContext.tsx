import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { browserStore, DEFAULT_PREFS, loadPrefs, savePrefs, type DisplayMode, type Lang, type Prefs } from './prefs.ts';
import { translate, type StringKey, type Vars } from './strings.ts';

type PrefsApi = Prefs & {
  readonly setMode: (m: DisplayMode) => void;
  readonly setLang: (l: Lang) => void;
  readonly t: (key: StringKey, vars?: Vars) => string;
};

const PrefsCtx = createContext<PrefsApi | undefined>(undefined);

/** Display-only preferences (Master Spec §3.M). Never pass these into transaction planning. */
export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs(browserStore()));

  useEffect(() => {
    savePrefs(browserStore(), prefs);
    try {
      document.documentElement.lang = prefs.lang;
    } catch {
      /* no document (non-browser render): nothing to update */
    }
  }, [prefs]);

  const setMode = useCallback((mode: DisplayMode) => setPrefs((p) => ({ ...p, mode })), []);
  const setLang = useCallback((lang: Lang) => setPrefs((p) => ({ ...p, lang })), []);
  const api = useMemo<PrefsApi>(
    () => ({ ...prefs, setMode, setLang, t: (key, vars) => translate(prefs.lang, key, vars) }),
    [prefs, setMode, setLang],
  );
  return <PrefsCtx.Provider value={api}>{children}</PrefsCtx.Provider>;
}

const FALLBACK: PrefsApi = { ...DEFAULT_PREFS, setMode: () => {}, setLang: () => {}, t: (key, vars) => translate(DEFAULT_PREFS.lang, key, vars) };

export function usePrefs(): PrefsApi {
  return useContext(PrefsCtx) ?? FALLBACK;
}

/** The single display switch at the top of the page: Easy / Expert, plus the VI/EN toggle. */
export function PrefsBar() {
  const { mode, lang, setMode, setLang, t } = usePrefs();
  return (
    <div className="prefs" data-testid="prefs-bar">
      <div className="seg seg-compact" role="radiogroup" aria-label={t('prefs.modeLabel')} data-testid="display-mode" data-mode={mode}>
        {(['easy', 'expert'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            className={mode === m ? 'seg-on' : ''}
            onClick={() => setMode(m)}
            data-testid={`display-${m}`}
          >
            {t(m === 'easy' ? 'prefs.easy' : 'prefs.expert')}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="btn-ghost lang-btn"
        onClick={() => setLang(lang === 'vi' ? 'en' : 'vi')}
        aria-label={t('prefs.switchLang')}
        data-testid="lang-toggle"
        data-lang={lang}
      >
        {t('prefs.langButton')}
      </button>
    </div>
  );
}
