import { uiPrefsStorageKey } from './app-base';
import { normalizeSchoolPreference } from '@/domain/schools';
import {
  DEFAULT_THEME_SEED,
  applyThemeColorTokens,
  normalizeHexColor,
  type ThemeColorMode,
} from './theme-color';

export type ThemeChoice = 'light' | 'dark' | 'system';
export type FontSize = 'normal' | 'large' | 'larger';
export type LineSpacing = 'normal' | 'relaxed';
export type MotionPreference = 'system' | 'reduced';
export type { ThemeColorMode };

export interface StudySettings {
  fontSize: FontSize;
  lineSpacing: LineSpacing;
  focus: boolean;
  motion: MotionPreference;
  fullscreen: 'auto' | 'layout' | 'native';
  themeColorMode: ThemeColorMode;
  themeSeedColor: string;
  school: string;
}

export const defaultStudySettings = (): StudySettings => ({
  fontSize: 'normal',
  lineSpacing: 'normal',
  focus: false,
  motion: 'system',
  fullscreen: 'auto',
  themeColorMode: 'default',
  themeSeedColor: DEFAULT_THEME_SEED,
  school: '',
});

export function normalizeStudySettings(value: any): StudySettings {
  const mode: ThemeColorMode = ['default', 'system', 'custom', 'image'].includes(value?.themeColorMode)
    ? value.themeColorMode
    : 'default';
  return {
    fontSize: ['normal', 'large', 'larger'].includes(value?.fontSize) ? value.fontSize : 'normal',
    lineSpacing: value?.lineSpacing === 'relaxed' ? 'relaxed' : 'normal',
    focus: value?.focus === true,
    motion: value?.motion === 'reduced' ? 'reduced' : 'system',
    fullscreen: ['layout', 'native'].includes(value?.fullscreen) ? value.fullscreen : 'auto',
    themeColorMode: mode,
    themeSeedColor: normalizeHexColor(value?.themeSeedColor) ?? DEFAULT_THEME_SEED,
    school: normalizeSchoolPreference(value?.school),
  };
}

export function resolvedTheme(theme: ThemeChoice | string | undefined, systemDark = false): 'light' | 'dark' {
  return theme === 'dark' || (theme === 'system' && systemDark) || (!theme && systemDark) ? 'dark' : 'light';
}

export function applyPreferences(state: { theme?: ThemeChoice; studySettings?: Partial<StudySettings> }): 'light' | 'dark' {
  const systemDark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  const systemReduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const theme = resolvedTheme(state.theme, systemDark);
  const settings = normalizeStudySettings(state.studySettings);

  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.motion = settings.motion === 'reduced' || systemReduced ? 'reduced' : 'full';
  document.documentElement.style.colorScheme = theme;
  document.body.classList.toggle('dark', theme === 'dark');
  document.body.classList.toggle('focus-study', settings.focus);
  document.body.dataset.fontSize = settings.fontSize;
  document.body.dataset.lineSpacing = settings.lineSpacing;

  const appliedColor = applyThemeColorTokens(settings.themeColorMode, settings.themeSeedColor, theme === 'dark');

  for (const metaTheme of document.querySelectorAll('meta[name="theme-color"]')) {
    metaTheme.setAttribute('content', appliedColor.surfaceColor);
  }

  for (const el of document.querySelectorAll<HTMLElement>('[data-theme-asset]')) {
    const src = el.dataset[theme === 'dark' ? 'darkSrc' : 'lightSrc'];
    const attr = el.tagName === 'LINK' ? 'href' : 'src';
    if (src && el.getAttribute(attr) !== src) el.setAttribute(attr, src);
  }

  try {
    localStorage.setItem(
      uiPrefsStorageKey,
      JSON.stringify({
        theme: state.theme ?? 'system',
        motion: settings.motion,
        colorTokensTheme: theme,
        colorTokens: appliedColor.tokens,
        surfaceColor: appliedColor.surfaceColor,
      }),
    );
  } catch {
    /* Optional first-paint cache. */
  }
  return theme;
}
