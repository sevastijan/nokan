import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync('src/app/styles/globals.css', 'utf8');

/**
 * @param marker - Start of the theme block.
 * @returns Colour tokens of the theme.
 */
function tokens(marker: string): Record<string, string> {
     const start = css.indexOf(marker);
     const block = css.slice(start, css.indexOf('\n}', start));
     return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2]]));
}

/**
 * @param hex - Colour as #rrggbb.
 * @returns WCAG relative luminance.
 */
function luminance(hex: string): number {
     const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
     return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * @param a - Colour.
 * @param b - Colour.
 * @returns WCAG contrast ratio.
 */
function contrast(a: string, b: string): number {
     const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
     return (hi + 0.05) / (lo + 0.05);
}

for (const [theme, marker] of [
     ['dark', ":root,\n[data-theme='dark']"],
     ['light', "[data-theme='light']"],
] as const) {
     test(`text colours are readable on every ground in the ${theme} theme`, () => {
          const t = tokens(marker);
          for (const ground of ['bg-app', 'bg-surface', 'bg-hover', 'bg-chrome-hover'])
               for (const text of ['fg', 'fg-muted', 'fg-subtle', 'warning', 'danger', 'info', 'accent-text']) {
                    const ratio = contrast(t[text], t[ground]);
                    assert.ok(ratio >= 4.5, `${text} on ${ground}: ${ratio.toFixed(2)}`);
               }
          assert.ok(contrast(t['accent-fg'], t.accent) >= 4.5);
          assert.ok(contrast(t['bg-surface'], t.fg) >= 4.5, 'ink button label');
          assert.ok(contrast(t['border-control'], t['bg-surface']) >= 3, 'control border');
     });
}
