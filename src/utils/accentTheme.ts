import type { AccentPresetId, ThemeMode } from '../types/music';

export interface AccentPresetDefinition {
  id: Exclude<AccentPresetId, 'custom'>;
  name: string;
  description: string;
  lightFillHex: string;
  darkFillHex: string;
  swatchHex: string;
}

export interface ResolvedAccentPalette {
  presetId: AccentPresetId;
  accentHex: string;
  hoverHex: string;
  inkHex: string;
  contrastHex: string;
  rgbTuple: string;
}

export const DEFAULT_ACCENT_PRESET_ID: AccentPresetId = 'amber-orange';
export const DEFAULT_CUSTOM_ACCENT_HEX = '#0D9488';

export const ACCENT_PRESETS: AccentPresetDefinition[] = [
  {
    id: 'amber-orange',
    name: 'Amber Orange',
    description: 'Warm studio vermilion',
    lightFillHex: '#D8492A',
    darkFillHex: '#D8492A',
    swatchHex: '#E85D3F',
  },
  {
    id: 'electric-teal',
    name: 'Electric Teal',
    description: 'Crisp acoustic cyan-teal',
    lightFillHex: '#0F766E',
    darkFillHex: '#0D8A7E',
    swatchHex: '#0D9488',
  },
  {
    id: 'ocean-blue',
    name: 'Ocean Blue',
    description: 'Cobalt reference blue',
    lightFillHex: '#2563EB',
    darkFillHex: '#2563EB',
    swatchHex: '#2563EB',
  },
  {
    id: 'emerald-green',
    name: 'Emerald Green',
    description: 'Balanced studio emerald',
    lightFillHex: '#047857',
    darkFillHex: '#05825E',
    swatchHex: '#059669',
  },
  {
    id: 'purple',
    name: 'Purple',
    description: 'Deep harmonic violet',
    lightFillHex: '#6D28D9',
    darkFillHex: '#7C3AED',
    swatchHex: '#7C3AED',
  },
  {
    id: 'rose-pink',
    name: 'Rose Pink',
    description: 'Vibrant magenta-rose',
    lightFillHex: '#BE123C',
    darkFillHex: '#D11A48',
    swatchHex: '#E11D48',
  },
  {
    id: 'crimson-red',
    name: 'Crimson Red',
    description: 'High-energy recording red',
    lightFillHex: '#B91C1C',
    darkFillHex: '#DC2626',
    swatchHex: '#DC2626',
  },
  {
    id: 'monochrome',
    name: 'Monochrome',
    description: 'Minimalist neutral contrast',
    lightFillHex: '#18181B',
    darkFillHex: '#F4F4F7',
    swatchHex: '#52525B',
  },
];

const VALID_PRESET_IDS = new Set<AccentPresetId>([
  'amber-orange',
  'electric-teal',
  'ocean-blue',
  'emerald-green',
  'purple',
  'rose-pink',
  'crimson-red',
  'monochrome',
  'custom',
]);

export function sanitizeHexColor(
  raw: unknown,
  fallback = DEFAULT_CUSTOM_ACCENT_HEX
): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const expanded = cleaned
      .split('')
      .map((ch) => ch + ch)
      .join('');
    return `#${expanded.toUpperCase()}`;
  }
  return fallback;
}

export function isValidHexInput(raw: string): boolean {
  const cleaned = raw.trim().replace(/^#/, '');
  return /^[0-9a-fA-F]{6}$/.test(cleaned) || /^[0-9a-fA-F]{3}$/.test(cleaned);
}

export function sanitizeAccentSettings(
  presetId: unknown,
  customHex: unknown
): { accentPresetId: AccentPresetId; customAccentHex: string } {
  const validId =
    typeof presetId === 'string' && VALID_PRESET_IDS.has(presetId as AccentPresetId)
      ? (presetId as AccentPresetId)
      : DEFAULT_ACCENT_PRESET_ID;
  return {
    accentPresetId: validId,
    customAccentHex: sanitizeHexColor(customHex, DEFAULT_CUSTOM_ACCENT_HEX),
  };
}

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: string): RgbColor {
  const safe = sanitizeHexColor(hex, '#D8492A').slice(1);
  return {
    r: parseInt(safe.slice(0, 2), 16),
    g: parseInt(safe.slice(2, 4), 16),
    b: parseInt(safe.slice(4, 6), 16),
  };
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const clampByte = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${clampByte(r)}${clampByte(g)}${clampByte(b)}`;
}

function mixRgb(a: RgbColor, b: RgbColor, t: number): RgbColor {
  const clamped = Math.max(0, Math.min(1, t));
  return {
    r: a.r + (b.r - a.r) * clamped,
    g: a.g + (b.g - a.g) * clamped,
    b: a.b + (b.b - a.b) * clamped,
  };
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const brighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (brighter + 0.05) / (darker + 0.05);
}

export function pickContrastTextColor(bgHex: string): '#FFFFFF' | '#111114' {
  const whiteContrast = contrastRatio(bgHex, '#FFFFFF');
  const darkContrast = contrastRatio(bgHex, '#111114');
  return darkContrast > whiteContrast ? '#111114' : '#FFFFFF';
}

function ensureButtonFillContrast(baseHex: string): {
  fillHex: string;
  contrastHex: '#FFFFFF' | '#111114';
} {
  let fillHex = sanitizeHexColor(baseHex);
  let contrastHex = pickContrastTextColor(fillHex);
  if (contrastRatio(fillHex, contrastHex) >= 4.5) {
    return { fillHex, contrastHex };
  }

  // Edge mid-luminance custom colors near L ~ 0.18..0.20 may dip to ~4.4;
  // gently shift toward the better-contrasting pole until >= 4.5:1 is guaranteed.
  const rgb = hexToRgb(fillHex);
  const darkTarget: RgbColor = { r: 0, g: 0, b: 0 };
  const lightTarget: RgbColor = { r: 255, g: 255, b: 255 };
  for (let step = 1; step <= 24; step++) {
    const t = step / 24;
    const darkerCandidate = rgbToHex(mixRgb(rgb, darkTarget, t * 0.45));
    const darkerContrast = pickContrastTextColor(darkerCandidate);
    if (contrastRatio(darkerCandidate, darkerContrast) >= 4.5) {
      return { fillHex: darkerCandidate, contrastHex: darkerContrast };
    }
    const lighterCandidate = rgbToHex(mixRgb(rgb, lightTarget, t * 0.45));
    const lighterContrast = pickContrastTextColor(lighterCandidate);
    if (contrastRatio(lighterCandidate, lighterContrast) >= 4.5) {
      return { fillHex: lighterCandidate, contrastHex: lighterContrast };
    }
  }
  return { fillHex, contrastHex };
}

export function tuneInkColorForSurface(
  baseHex: string,
  themeMode: ThemeMode,
  minContrast = 4.5
): string {
  const surfaceHex = themeMode === 'dark' ? '#16161B' : '#FFFFFF';
  const safeBase = sanitizeHexColor(baseHex);
  if (contrastRatio(safeBase, surfaceHex) >= minContrast) {
    return safeBase;
  }

  const baseRgb = hexToRgb(safeBase);
  const targetRgb: RgbColor =
    themeMode === 'dark'
      ? { r: 244, g: 244, b: 247 }
      : { r: 17, g: 17, b: 20 };

  let low = 0;
  let high = 1;
  let best = rgbToHex(targetRgb);

  for (let i = 0; i < 16; i++) {
    const mid = (low + high) / 2;
    const candidate = rgbToHex(mixRgb(baseRgb, targetRgb, mid));
    if (contrastRatio(candidate, surfaceHex) >= minContrast) {
      best = candidate;
      high = mid;
    } else {
      low = mid;
    }
  }
  return best;
}

function computeHoverHex(fillHex: string, themeMode: ThemeMode): string {
  const rgb = hexToRgb(fillHex);
  const lum = relativeLuminance(fillHex);
  // Dark fills lighten slightly on hover; light fills darken slightly on hover
  if (lum < 0.08 || (themeMode === 'dark' && lum < 0.35)) {
    return rgbToHex(mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.12));
  }
  return rgbToHex(mixRgb(rgb, { r: 0, g: 0, b: 0 }, 0.14));
}

export function resolveAccentPalette(
  presetId: AccentPresetId = DEFAULT_ACCENT_PRESET_ID,
  customHex: string = DEFAULT_CUSTOM_ACCENT_HEX,
  themeMode: ThemeMode = 'dark'
): ResolvedAccentPalette {
  const sanitized = sanitizeAccentSettings(presetId, customHex);
  let rawBaseHex: string;

  if (sanitized.accentPresetId === 'custom') {
    rawBaseHex = sanitized.customAccentHex;
  } else {
    const preset =
      ACCENT_PRESETS.find((p) => p.id === sanitized.accentPresetId) ??
      ACCENT_PRESETS[0];
    rawBaseHex = themeMode === 'dark' ? preset.darkFillHex : preset.lightFillHex;
  }

  const { fillHex, contrastHex } = ensureButtonFillContrast(rawBaseHex);
  const hoverHex = computeHoverHex(fillHex, themeMode);
  const inkHex = tuneInkColorForSurface(rawBaseHex, themeMode, 4.5);
  const { r, g, b } = hexToRgb(fillHex);

  return {
    presetId: sanitized.accentPresetId,
    accentHex: fillHex,
    hoverHex,
    inkHex,
    contrastHex,
    rgbTuple: `${r}, ${g}, ${b}`,
  };
}

export function applyAccentThemeToDocument(
  themeMode: ThemeMode,
  presetId: AccentPresetId = DEFAULT_ACCENT_PRESET_ID,
  customHex: string = DEFAULT_CUSTOM_ACCENT_HEX
): ResolvedAccentPalette {
  const palette = resolveAccentPalette(presetId, customHex, themeMode);
  if (typeof document !== 'undefined') {
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--accent', palette.accentHex);
    rootStyle.setProperty('--accent-hover', palette.hoverHex);
    rootStyle.setProperty('--accent-ink', palette.inkHex);
    rootStyle.setProperty('--accent-contrast', palette.contrastHex);
    rootStyle.setProperty('--accent-rgb', palette.rgbTuple);
  }
  return palette;
}
