#!/usr/bin/env node
// Compiles the web design tokens (src/styles/tokens/*.css) into a typed theme
// for React Native, which cannot parse oklch() or color-mix().
//
//   node scripts/build-tokens.mjs        (run from mobile/, also `npm run tokens`)
//
// Reads palette.css (literals), semantic.css (:root = light, .dark = dark) and
// primitives.css (radii, motion), resolves every --lume-* role to an sRGB hex
// or rgba() string, and writes src/theme/tokens.generated.ts. Never edit the
// output by hand: change the CSS, then rerun this script.

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const tokensDir = resolve(here, '../../src/styles/tokens');
const outFile = resolve(here, '../src/theme/tokens.generated.ts');

const read = (f) => readFileSync(resolve(tokensDir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');

/** Collects `--name: value;` declarations inside the first block opened by `selector {`. */
function block(css, selector) {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`selector not found: ${selector}`);
  let depth = 0;
  let i = css.indexOf('{', start);
  const from = i + 1;
  for (; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) break;
  }
  const body = css.slice(from, i);
  const out = {};
  for (const m of body.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) out[m[1]] = m[2].trim().replace(/\s+/g, ' ');
  return out;
}

// ── OKLCH → sRGB ──────────────────────────────────────────────────────────
function oklchToRgb(L, C, H) {
  const h = (H * Math.PI) / 180;
  const a = C * Math.cos(h);
  const b = C * Math.sin(h);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  const lin = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return lin.map((c) => {
    const v = c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;
    return Math.round(Math.min(1, Math.max(0, v)) * 255);
  });
}

const hex = ([r, g, b]) => '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
const rgba = ([r, g, b], a) => (a >= 1 ? hex([r, g, b]) : `rgba(${r}, ${g}, ${b}, ${+a.toFixed(3)})`);

/** Resolves a CSS color expression to { rgb, a }. */
function resolveColor(expr, vars, seen = new Set()) {
  expr = expr.trim();
  let m;
  if ((m = expr.match(/^var\((--[a-z0-9-]+)\)$/i))) {
    if (seen.has(m[1])) throw new Error(`cycle at ${m[1]}`);
    const v = vars[m[1]];
    if (v === undefined) throw new Error(`unknown var ${m[1]}`);
    return resolveColor(v, vars, new Set([...seen, m[1]]));
  }
  if ((m = expr.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)\s*(?:\/\s*([\d.]+)(%?))?\s*\)$/i))) {
    const L = m[2] ? +m[1] / 100 : +m[1];
    const a = m[5] === undefined ? 1 : m[6] ? +m[5] / 100 : +m[5];
    return { rgb: oklchToRgb(L, +m[3], +m[4]), a };
  }
  if ((m = expr.match(/^#([0-9a-f]{6})$/i))) {
    const n = parseInt(m[1], 16);
    return { rgb: [(n >> 16) & 255, (n >> 8) & 255, n & 255], a: 1 };
  }
  if (/^(white)$/i.test(expr)) return { rgb: [255, 255, 255], a: 1 };
  if (/^(black)$/i.test(expr)) return { rgb: [0, 0, 0], a: 1 };
  // color-mix(in oklab, X N%, transparent) is X at N% alpha.
  if ((m = expr.match(/^color-mix\(in oklab,\s*(.+?)\s+([\d.]+)%,\s*transparent\s*\)$/i))) {
    const c = resolveColor(m[1], vars, seen);
    return { rgb: c.rgb, a: c.a * (+m[2] / 100) };
  }
  return null; // gradients, shadows and other non-color values are skipped
}

const palette = block(read('palette.css'), '@theme');
const semantic = read('semantic.css');
const light = block(semantic, ':root');
const dark = block(semantic, '.dark');

function theme(roles) {
  const vars = { ...palette, ...light, ...roles };
  const out = {};
  for (const name of Object.keys({ ...light, ...roles })) {
    if (!name.startsWith('--lume-')) continue;
    const c = resolveColor(vars[name], vars);
    if (!c) continue;
    const key = name.slice('--lume-'.length).replace(/-([a-z0-9])/g, (_, ch) => ch.toUpperCase());
    out[key] = rgba(c.rgb, c.a);
  }
  return out;
}

const lightTheme = theme(light);
const darkTheme = theme(dark);

// Brand ramps, for the few places a role does not cover (e.g. a salon tint).
const ramp = (prefix) =>
  Object.fromEntries(
    Object.entries(palette)
      .filter(([k]) => k.startsWith(prefix))
      .map(([k, v]) => [k.slice(prefix.length), rgba(resolveColor(v, palette).rgb, 1)]),
  );

const primitives = block(read('primitives.css'), '@theme');
const rem = (v) => (v === '0' ? 0 : v.endsWith('rem') ? Math.round(parseFloat(v) * 16) : v.endsWith('px') ? parseFloat(v) : null);
const pick = (prefix) =>
  Object.fromEntries(
    Object.entries(primitives)
      .filter(([k]) => k.startsWith(prefix))
      .map(([k, v]) => [k.slice(prefix.length), rem(v) ?? (v.endsWith('ms') ? parseFloat(v) : v)]),
  );

const banner = `// GENERATED by mobile/scripts/build-tokens.mjs from src/styles/tokens/*.css.
// Do not edit: change the CSS tokens and run \`npm run tokens\` in mobile/.
`;

const body = `${banner}
export const lightColors = ${JSON.stringify(lightTheme, null, 2)} as const;

export const darkColors: { [K in keyof typeof lightColors]: string } = ${JSON.stringify(darkTheme, null, 2)};

export const indigo = ${JSON.stringify(ramp('--color-brand-primary-'), null, 2)} as const;

export const radius = ${JSON.stringify(pick('--radius-'), null, 2)} as const;

export const duration = ${JSON.stringify(pick('--duration-'), null, 2)} as const;
`;

writeFileSync(outFile, body);
console.log(`tokens: ${Object.keys(lightTheme).length} roles → ${outFile}`);
