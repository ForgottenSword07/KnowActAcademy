import {
  Hct,
  QuantizerCelebi,
  SchemeTonalSpot,
  Score,
  argbFromHex,
  argbFromRgb,
  hexFromArgb,
} from '@material/material-color-utilities';

export type ThemeColorMode = 'default' | 'system' | 'custom' | 'image';

export const DEFAULT_THEME_SEED = '#2b5ea7';

export interface ThemeColorPreset {
  id: string;
  label: string;
  hex: string;
}

export const THEME_COLOR_PRESETS: ThemeColorPreset[] = [
  { id: 'academic-blue', label: '学术蓝', hex: '#2b5ea7' },
  { id: 'teal', label: '青碧', hex: '#006a6a' },
  { id: 'forest', label: '森绿', hex: '#2e6b3e' },
  { id: 'amber', label: '琥珀', hex: '#9a5a00' },
  { id: 'crimson', label: '绛红', hex: '#a8383b' },
  { id: 'violet', label: '靛紫', hex: '#6d4c9f' },
  { id: 'rose', label: '玫粉', hex: '#9c3b68' },
  { id: 'slate', label: '石墨', hex: '#4e5d73' },
];

export const DYNAMIC_MD_TOKEN_KEYS = [
  '--md-primary',
  '--md-on-primary',
  '--md-primary-container',
  '--md-on-primary-container',
  '--md-secondary',
  '--md-on-secondary',
  '--md-secondary-container',
  '--md-on-secondary-container',
  '--md-tertiary',
  '--md-on-tertiary',
  '--md-tertiary-container',
  '--md-on-tertiary-container',
  '--md-surface',
  '--md-surface-dim',
  '--md-surface-bright',
  '--md-surface-container-lowest',
  '--md-surface-container-low',
  '--md-surface-container',
  '--md-surface-container-high',
  '--md-surface-container-highest',
  '--md-on-surface',
  '--md-on-surface-variant',
  '--md-outline',
  '--md-outline-variant',
  '--md-inverse-surface',
  '--md-inverse-on-surface',
  '--md-inverse-primary',
] as const;

export function normalizeHexColor(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const short = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
  if (short) {
    const [r, g, b] = short[1].split('');
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  const full = /^#([0-9a-fA-F]{6})$/.exec(trimmed);
  if (full) {
    return `#${full[1]}`.toLowerCase();
  }
  return null;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map(n => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

function parseComputedCssColor(raw: string): string | null {
  const s = raw.trim();
  const rgbMatch = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/i.exec(s);
  if (rgbMatch) {
    const alpha = rgbMatch[4];
    if (alpha === '0' || alpha === '0%') return null;
    return rgbToHex(Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3]));
  }
  const srgbMatch = /^color\(\s*srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+%?))?\s*\)$/i.exec(s);
  if (srgbMatch) {
    const alpha = srgbMatch[4];
    if (alpha === '0' || alpha === '0%') return null;
    return rgbToHex(
      Number(srgbMatch[1]) * 255,
      Number(srgbMatch[2]) * 255,
      Number(srgbMatch[3]) * 255,
    );
  }
  return normalizeHexColor(s);
}

/**
 * Probes the browser's CSS System Color `AccentColor`.
 * Returns a `#rrggbb` hex string when supported, or `null` otherwise.
 */
export function detectSystemAccentColor(): string | null {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return null;
  if (typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && !CSS.supports('color', 'AccentColor')) {
    return null;
  }
  const root = document.body || document.documentElement;
  if (!root) return null;

  const probe = document.createElement('span');
  probe.style.position = 'fixed';
  probe.style.visibility = 'hidden';
  probe.style.pointerEvents = 'none';
  probe.style.color = 'AccentColor';
  root.appendChild(probe);
  try {
    const computed = getComputedStyle(probe).color;
    return parseComputedCssColor(computed);
  } catch {
    return null;
  } finally {
    probe.remove();
  }
}

export function buildMd3TokenMap(seedHex: string, dark: boolean): Record<string, string> {
  const safeHex = normalizeHexColor(seedHex) ?? DEFAULT_THEME_SEED;
  const hct = Hct.fromInt(argbFromHex(safeHex));
  const scheme = new SchemeTonalSpot(hct, dark, 0.0);

  return {
    '--md-primary': hexFromArgb(scheme.primary),
    '--md-on-primary': hexFromArgb(scheme.onPrimary),
    '--md-primary-container': hexFromArgb(scheme.primaryContainer),
    '--md-on-primary-container': hexFromArgb(scheme.onPrimaryContainer),
    '--md-secondary': hexFromArgb(scheme.secondary),
    '--md-on-secondary': hexFromArgb(scheme.onSecondary),
    '--md-secondary-container': hexFromArgb(scheme.secondaryContainer),
    '--md-on-secondary-container': hexFromArgb(scheme.onSecondaryContainer),
    '--md-tertiary': hexFromArgb(scheme.tertiary),
    '--md-on-tertiary': hexFromArgb(scheme.onTertiary),
    '--md-tertiary-container': hexFromArgb(scheme.tertiaryContainer),
    '--md-on-tertiary-container': hexFromArgb(scheme.onTertiaryContainer),
    '--md-surface': hexFromArgb(scheme.surface),
    '--md-surface-dim': hexFromArgb(scheme.surfaceDim),
    '--md-surface-bright': hexFromArgb(scheme.surfaceBright),
    '--md-surface-container-lowest': hexFromArgb(scheme.surfaceContainerLowest),
    '--md-surface-container-low': hexFromArgb(scheme.surfaceContainerLow),
    '--md-surface-container': hexFromArgb(scheme.surfaceContainer),
    '--md-surface-container-high': hexFromArgb(scheme.surfaceContainerHigh),
    '--md-surface-container-highest': hexFromArgb(scheme.surfaceContainerHighest),
    '--md-on-surface': hexFromArgb(scheme.onSurface),
    '--md-on-surface-variant': hexFromArgb(scheme.onSurfaceVariant),
    '--md-outline': hexFromArgb(scheme.outline),
    '--md-outline-variant': hexFromArgb(scheme.outlineVariant),
    '--md-inverse-surface': hexFromArgb(scheme.inverseSurface),
    '--md-inverse-on-surface': hexFromArgb(scheme.inverseOnSurface),
    '--md-inverse-primary': hexFromArgb(scheme.inversePrimary),
  };
}

export interface AppliedThemeColor {
  appliedSeed: string | null;
  surfaceColor: string;
  tokens: Record<string, string> | null;
}

export function clearThemeColorTokens(): void {
  if (typeof document === 'undefined') return;
  const style = document.documentElement.style;
  for (const key of DYNAMIC_MD_TOKEN_KEYS) {
    style.removeProperty(key);
  }
}

export function applyThemeColorTokens(
  mode: ThemeColorMode,
  seedColor: string | undefined,
  dark: boolean,
): AppliedThemeColor {
  const defaultSurface = dark ? '#111318' : '#f8f9ff';

  let resolvedSeed: string | null = null;
  if (mode === 'system') {
    resolvedSeed = detectSystemAccentColor();
  } else if (mode === 'custom' || mode === 'image') {
    resolvedSeed = normalizeHexColor(seedColor) ?? DEFAULT_THEME_SEED;
  }

  if (!resolvedSeed) {
    clearThemeColorTokens();
    return { appliedSeed: null, surfaceColor: defaultSurface, tokens: null };
  }

  const tokens = buildMd3TokenMap(resolvedSeed, dark);
  if (typeof document !== 'undefined') {
    const style = document.documentElement.style;
    for (const [key, value] of Object.entries(tokens)) {
      style.setProperty(key, value);
    }
  }

  return {
    appliedSeed: resolvedSeed,
    surfaceColor: tokens['--md-surface'] || defaultSurface,
    tokens,
  };
}

async function loadImageToCanvas(blob: Blob, maxSide = 128): Promise<ImageData> {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('当前浏览器不支持 Canvas 图像取色');
  }

  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    try {
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height, 1));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      canvas.width = w;
      canvas.height = h;
      ctx.drawImage(bitmap, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h);
    } finally {
      bitmap.close();
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('无法解码所选图片'));
      el.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight, 1));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(img, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Extracts top Material You seed colors from a local image using
 * Material Color Utilities (QuantizerCelebi + Score).
 */
export async function extractSeedColorsFromImage(blob: Blob, maxColors = 4): Promise<string[]> {
  const imageData = await loadImageToCanvas(blob, 128);
  const { data } = imageData;
  const pixels: number[] = [];

  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha < 128) continue;
    pixels.push(argbFromRgb(data[i], data[i + 1], data[i + 2]));
  }

  if (!pixels.length) {
    return [DEFAULT_THEME_SEED];
  }

  const quantized = QuantizerCelebi.quantize(pixels, 128);
  const ranked = Score.score(quantized, {
    desired: maxColors,
    fallbackColorARGB: argbFromHex(DEFAULT_THEME_SEED),
  });

  const unique: string[] = [];
  for (const argb of ranked) {
    const hex = hexFromArgb(argb).toLowerCase();
    if (!unique.includes(hex)) unique.push(hex);
  }
  return unique.length ? unique : [DEFAULT_THEME_SEED];
}
