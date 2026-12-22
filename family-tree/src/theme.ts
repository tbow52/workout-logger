import { useSyncExternalStore } from 'react';
import type { Line } from './model/kinship';

/**
 * Colour means one thing in this app: which grandparent someone descends from. The four hues stay
 * apart for colour-blind viewers in both themes. Position 0 is full strength and carries white text.
 * Later positions fade with each generation.
 */
const list = (s: string) => s.split(' ');
export const TINTS = {
  light: [
    list('#1b6ad4 #82b4fe #95c0ff #a2c8ff #aecefe #b6d3fe #bcd7ff #c1dafe #c6ddfe #c9dfff #cde1fe'),
    list('#228161 #4fcd9f #6dd5ac #81dbb6 #90e0be #9be3c4 #a4e6c9 #ace8cd #b2e9d1 #b7ebd4 #bcecd6'),
    list('#ad5010 #f59866 #faa77b #fdb28b #feba97 #fec1a2 #ffc7aa #feccb2 #fecfb8 #fed2bc #fed5c0'),
    list('#a53d9f #e193da #e8a2e1 #ecaee5 #efb7e9 #f1beeb #f3c3ed #f4c8ef #f5ccf0 #f6cff1 #f6d2f2'),
  ],
  dark: [
    list('#1b6ad4 #205196 #204a87 #20457c #204273 #203f6c #203c65 #203a60 #20385b #203757 #213554'),
    list('#228161 #016247 #015a41 #00543c #004f38 #014b35 #004833 #004531 #03432f #07412e #0c3f2e'),
    list('#ad5010 #853901 #7a3401 #703207 #69300c #622e0f #5d2d11 #582c13 #542c15 #512b16 #4e2b17'),
    list('#a53d9f #773473 #6c3168 #642f60 #5d2e5a #582c54 #532b50 #4f2a4c #4c2a49 #492946 #472944'),
  ],
};
/** For relatives outside the four lines, such as a cousin's other parent. */
export const NEUTRAL = {
  light: list('#5b5f68 #aeb3bd #b9bec8 #c1c6d0 #c7ccd6 #ccd1db #d0d5df #d3d8e3 #d6dbe5 #d8dde8 #dadfe9'),
  dark: list('#62666f #4f525b #484c54 #43464f #3f424b #3b3f47 #383c44 #363a42 #343840 #33363f #31353d'),
};
export const STRONG = TINTS.light.map((t) => t[0]);

export const INK = {
  light: { bg: '#ffffff', ink: '#16181d', quiet: '#565a63', line: '#dcdcd8', soft: '#f5f5f3' },
  dark: { bg: '#141518', ink: '#f2f2f0', quiet: '#a9adb6', line: '#33363d', soft: '#1c1e23' },
};

const system = typeof matchMedia === 'undefined' ? undefined : matchMedia('(prefers-color-scheme: dark)');
export const isDark = (): boolean => {
  const set = document.documentElement.dataset.theme;
  return set === 'dark' || (set !== 'light' && !!system?.matches);
};
const onTheme = (fn: () => void) => {
  const watch = new MutationObserver(fn);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  system?.addEventListener('change', fn);
  return () => {
    watch.disconnect();
    system?.removeEventListener('change', fn);
  };
};
export const useDark = (): boolean => useSyncExternalStore(onTheme, isDark);

export const calm = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A CSS background for someone's line. Parents, where two lines meet, get both. */
export function lineFill(line: Line | undefined): string {
  if (line === 'self') return 'var(--ink)';
  if (line === 'f') return `linear-gradient(120deg, ${STRONG[0]} 30%, ${STRONG[1]} 75%)`;
  if (line === 'm') return `linear-gradient(120deg, ${STRONG[2]} 30%, ${STRONG[3]} 75%)`;
  return line === undefined ? 'var(--none)' : STRONG[line];
}

/** Adds a person to counts by line: the four lines, people outside them, then people with all four. */
export function countLine(parts: number[], line: Line | undefined): void {
  if (line === 'f' || line === 'm') {
    const at = line === 'f' ? 0 : 2;
    parts[at] += 0.5;
    parts[at + 1] += 0.5;
  } else parts[line === 'self' ? 5 : (line ?? 4)]++;
}
export const partColors = (mode: 'light' | 'dark'): string[] => [...STRONG, NEUTRAL[mode][mode === 'dark' ? 0 : 1], INK[mode].ink];

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
function lab(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => toLinear(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
/** Mixes two colours the way eyes expect, without the grey middle that plain RGB gives. */
export function mix(a: string, b: string, t: number): string {
  const [x, y] = [lab(a), lab(b)];
  const [L, A, B] = x.map((v, i) => v + (y[i] - v) * t);
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  const rgb = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return `#${rgb.map((c) => Math.round(Math.min(1, Math.max(0, toGamma(Math.max(0, c)))) * 255).toString(16).padStart(2, '0')).join('')}`;
}
