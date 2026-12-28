import { uiPrefsStorageKey } from './app-base';

export type ThemeChoice = 'light' | 'dark' | 'system';
export type FontSize = 'normal' | 'large' | 'larger';
export type LineSpacing = 'normal' | 'relaxed';
export type MotionPreference = 'system' | 'reduced';

export interface StudySettings {
  fontSize: FontSize;
  lineSpacing: LineSpacing;
  focus: boolean;
  motion: MotionPreference;
  fullscreen: 'auto' | 'layout' | 'native';
}

export const defaultStudySettings = (): StudySettings => ({
  fontSize: 'normal',
  lineSpacing: 'normal',
  focus: false,
  motion: 'system',
  fullscreen: 'auto',
});

export function normalizeStudySettings(value: any): StudySettings {
  return {
    fontSize: ['normal', 'large', 'larger'].includes(value?.fontSize) ? value.fontSize : 'normal',
    lineSpacing: value?.lineSpacing === 'relaxed' ? 'relaxed' : 'normal',
    focus: value?.focus === true,
    motion: value?.motion === 'reduced' ? 'reduced' : 'system',
    fullscreen: ['layout', 'native'].includes(value?.fullscreen) ? value.fullscreen : 'auto',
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

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute('content', theme === 'dark' ? '#111318' : '#f8f9ff');

  for (const el of document.querySelectorAll<HTMLElement>('[data-theme-asset]')) {
    const src = el.dataset[theme === 'dark' ? 'darkSrc' : 'lightSrc'];
    const attr = el.tagName === 'LINK' ? 'href' : 'src';
    if (src && el.getAttribute(attr) !== src) el.setAttribute(attr, src);
  }

  try {
    localStorage.setItem(uiPrefsStorageKey, JSON.stringify({ theme: state.theme ?? 'system', motion: settings.motion }));
  } catch {
    /* Optional first-paint cache. */
  }
  return theme;
}
