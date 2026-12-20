---
name: Lume
description: The quiet salon. Software for Italian hair and barber salons that earns its keep by feeling effortless.
colors:
  lamplight-indigo: "oklch(0.620 0.190 275)"
  lamplight-indigo-hover: "oklch(0.540 0.210 275)"
  lamplight-indigo-active: "oklch(0.470 0.190 275)"
  lamplight-indigo-soft: "oklch(0.970 0.020 275)"
  brass-amber: "oklch(0.785 0.160 80)"
  brass-amber-soft: "oklch(0.980 0.020 80)"
  graphite-50: "oklch(0.985 0.002 265)"
  graphite-100: "oklch(0.967 0.003 265)"
  graphite-200: "oklch(0.902 0.005 265)"
  graphite-400: "oklch(0.692 0.010 265)"
  graphite-600: "oklch(0.421 0.011 265)"
  graphite-900: "oklch(0.171 0.005 265)"
  graphite-950: "oklch(0.106 0.004 265)"
  pure-white: "#FFFFFF"
  pure-black: "oklch(0 0 0)"
  overlay-hover: "color-mix(in oklab, oklch(0.106 0.004 265) 4%, transparent)"
  overlay-active: "color-mix(in oklab, oklch(0.106 0.004 265) 7%, transparent)"
  overlay-strong: "color-mix(in oklab, oklch(0.106 0.004 265) 10%, transparent)"
  line: "color-mix(in oklab, oklch(0.106 0.004 265) 8%, transparent)"
  edge: "color-mix(in oklab, oklch(0.106 0.004 265) 12%, transparent)"
  edge-hover: "color-mix(in oklab, oklch(0.106 0.004 265) 22%, transparent)"
  midnight-shell: "oklch(0.148 0.007 265)"
  midnight-surface: "oklch(0.192 0.008 265)"
  midnight-panel: "oklch(0.210 0.006 285.885)"
  midnight-raised: "oklch(0.232 0.009 265)"
  midnight-hover: "oklch(0.285 0.010 265)"
  midnight-border: "oklch(0.295 0.010 265)"
  midnight-text: "oklch(0.965 0.004 265)"
  midnight-text-secondary: "oklch(0.780 0.010 265)"
  midnight-text-muted: "oklch(0.605 0.012 265)"
  midnight-overlay: "oklch(0.050 0 0)"
  info-blue: "oklch(0.600 0.180 245)"
  success-green: "oklch(0.650 0.170 148)"
  warning-yellow: "oklch(0.820 0.165 95)"
  danger-red: "oklch(0.640 0.200 25)"
  danger-red-soft: "oklch(0.970 0.020 25)"
  danger-red-ink: "oklch(0.480 0.190 25)"
  aqua: "oklch(0.669 0.141 162)"
  receipt-paper: "oklch(0.985 0.005 95)"
typography:
  display:
    fontFamily: "'Geist', 'Helvetica Neue', sans-serif"
    fontSize: "clamp(2.5rem, 1.4rem + 4.4vw, 4.5rem)"
    fontWeight: 500
    lineHeight: 1.02
    letterSpacing: "-0.035em"
  headline:
    fontFamily: "'Geist', 'Helvetica Neue', sans-serif"
    fontSize: "1.75rem"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  title:
    fontFamily: "'Geist', 'Helvetica Neue', sans-serif"
    fontSize: "1.125rem"
    fontWeight: 500
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  body:
    fontFamily: "'Geist', 'Helvetica Neue', sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  body-sm:
    fontFamily: "'Geist', 'Helvetica Neue', sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.43
    letterSpacing: "normal"
  control:
    fontFamily: "'Geist', 'Helvetica Neue', sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "normal"
  figure:
    fontFamily: "'Geist', 'Helvetica Neue', sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.35
    letterSpacing: "normal"
    fontFeature: "'tnum'"
  label:
    fontFamily: "'Geist', 'Helvetica Neue', sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "normal"
  caption:
    fontFamily: "'Geist', 'Helvetica Neue', sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 500
    lineHeight: 1.35
    letterSpacing: "normal"
  mono:
    fontFamily: "'Geist Mono', 'Menlo', monospace"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
rounded:
  none: "0"
  sm: "0.25rem"
  md: "0.5rem"
  lg: "0.75rem"
  xl: "1rem"
  2xl: "1.5rem"
  full: "9999px"
spacing:
  unit: "0.25rem"
  control-px-sm: "0.5rem"
  control-px-md: "0.75rem"
  control-px-lg: "1.125rem"
  card: "1.5rem"
  cell-x: "1rem"
  cell-y: "0.5rem"
components:
  button-primary:
    backgroundColor: "{colors.lamplight-indigo}"
    textColor: "{colors.pure-white}"
    typography: "{typography.control}"
    rounded: "{rounded.lg}"
    height: "2.25rem"
    padding: "0 0.75rem"
  button-primary-hover:
    backgroundColor: "{colors.lamplight-indigo-hover}"
    textColor: "{colors.pure-white}"
  button-primary-active:
    backgroundColor: "{colors.lamplight-indigo-active}"
    textColor: "{colors.pure-white}"
  button-secondary:
    backgroundColor: "{colors.pure-white}"
    textColor: "{colors.graphite-950}"
    typography: "{typography.control}"
    rounded: "{rounded.lg}"
    height: "2.25rem"
    padding: "0 0.75rem"
  button-secondary-hover:
    backgroundColor: "{colors.graphite-100}"
    textColor: "{colors.graphite-950}"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.graphite-600}"
    typography: "{typography.control}"
    rounded: "{rounded.lg}"
    height: "2.25rem"
    padding: "0 0.75rem"
  button-ghost-hover:
    backgroundColor: "{colors.overlay-hover}"
    textColor: "{colors.graphite-950}"
  button-ghost-destructive:
    backgroundColor: "transparent"
    textColor: "{colors.graphite-600}"
    typography: "{typography.control}"
    rounded: "{rounded.lg}"
    height: "2.25rem"
    padding: "0 0.75rem"
  button-ghost-destructive-hover:
    backgroundColor: "{colors.danger-red-soft}"
    textColor: "{colors.danger-red-ink}"
  button-destructive:
    backgroundColor: "{colors.danger-red}"
    textColor: "{colors.pure-white}"
    typography: "{typography.control}"
    rounded: "{rounded.lg}"
    height: "2.25rem"
    padding: "0 0.75rem"
  button-pressed:
    backgroundColor: "{colors.overlay-active}"
    textColor: "{colors.graphite-950}"
  input:
    backgroundColor: "{colors.pure-white}"
    textColor: "{colors.graphite-950}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.lg}"
    height: "2.25rem"
    padding: "0 0.75rem"
  card:
    backgroundColor: "{colors.pure-white}"
    rounded: "{rounded.xl}"
    padding: "1.5rem"
  float:
    backgroundColor: "{colors.pure-white}"
    textColor: "{colors.graphite-950}"
    rounded: "{rounded.lg}"
  dialog:
    backgroundColor: "{colors.pure-white}"
    textColor: "{colors.graphite-950}"
    rounded: "{rounded.xl}"
  list-row:
    textColor: "{colors.graphite-600}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
    height: "2.25rem"
    padding: "0.375rem 0.75rem"
  list-row-selected:
    backgroundColor: "{colors.overlay-active}"
    textColor: "{colors.graphite-950}"
  nav-item:
    textColor: "{colors.graphite-600}"
    typography: "{typography.body-sm}"
    rounded: "{rounded.md}"
    height: "2.25rem"
  nav-item-active:
    backgroundColor: "{colors.overlay-active}"
    textColor: "{colors.graphite-950}"
  tag:
    backgroundColor: "{colors.overlay-active}"
    textColor: "{colors.graphite-600}"
    typography: "{typography.caption}"
    rounded: "{rounded.sm}"
    height: "1.25rem"
    padding: "0 0.375rem"
  tooltip:
    backgroundColor: "{colors.graphite-950}"
    textColor: "{colors.graphite-50}"
    typography: "{typography.label}"
    rounded: "{rounded.md}"
    padding: "0.25rem 0.5rem"
  table-header:
    textColor: "{colors.graphite-600}"
    typography: "{typography.label}"
    height: "2.5rem"
    padding: "0.5rem 1rem"
  empty-state:
    backgroundColor: "{colors.overlay-hover}"
    rounded: "{rounded.xl}"
    padding: "4rem 1.5rem"
---

# Design System: Lume

## 1. Overview

**Creative North Star: "The Quiet Salon"**

A salon is already loud. The phone rings, scissors snap, the radio plays, two
clients want to talk at once. Lume is the still point in that room. Every
screen is generous with space, quiet with color, and direct with its words.
The operator should feel a small drop in shoulder tension when they look at
the screen, not the small spike they get from the incumbent's gray-on-gray
clutter.

The system has four layers, each built only from the one below:

1. **Palette** ([palette.css](src/styles/tokens/palette.css)): perceptually
   uniform OKLCH scales (hue 265 cool graphite, hue 275 lamplight indigo, hue
   80 brass amber, four status hues) and a few named single-role colors. The
   only file that holds color literals.
2. **Primitives** ([primitives.css](src/styles/tokens/primitives.css)):
   theme-independent values. A 4px spacing unit, seven radii, the control
   height ladder, the type scale, shadow geometry, motion and the z-index
   tiers.
3. **Semantic roles** ([semantic.css](src/styles/tokens/semantic.css)): the
   `--lume-*` tokens that swap between a near-white light mode and an
   indigo-tinted graphite dark mode, written only as palette references or a
   `color-mix()` of one. [globals.css](src/app/globals.css) exposes the most
   used ones as Tailwind utilities (`bg-hover`, `border-line`,
   `bg-danger-soft`, `text-danger-strong`).
4. **Recipes** ([components.css](src/styles/components.css)): each look
   written once (`control`, `surface-card`, `surface-float`, `selected`,
   `list-row`), composed by the components in
   [shared/ui](src/lib/components/shared/ui/README.md). Screens compose
   components.

`npm run ds:check` holds the code to these layers. It fails on raw colors,
palette steps read from components, unknown tokens, raw durations and sizes,
numeric z-index, floating layers outside `<Portal>`, and native elements a
component replaces. It runs inside `npm run check` and as a Claude Code Stop
hook; [scripts/ds/README.md](scripts/ds/README.md) has the rules.

The system rejects four families by name, the same four PRODUCT.md lists.
The incumbent salon software (Treatwell Connect, Stiv, Area Salon,
Imaginsalon): cluttered Windows-era forms, dropdowns nested four deep, gray
gradients, tiny grid lines, every pixel filled with controls. The "salon
software" aesthetic: pink and gold gradients, scissor icons, stock photos of
women with foils, script display fonts, cream-and-gold "luxury" palettes.
The previous Lume identity: Cormorant Garamond, "Synergia della Bellezza",
the gold and cream `--salon-*` tokens, all retired. And generic SaaS
templates: pastel illustrations of people high-fiving, hero metrics with
gradient sparklines, "trusted by 1000+ teams" bars, out-of-the-box
shadcn-card-on-cream.

**Key Characteristics:**

- **Quietly exact.** Borrowed from EDL's tool work (edl.dk, edl-docs):
  control edges are 1px inset rings, hover and selection are translucent
  overlays of the text color, one highlight glides between items, a press
  shrinks the control a hair. Every interaction confirms itself without
  theatrics: no lift, no glow, no bouncy elastic, no shimmer passes.
- **Indigo means act.** Lamplight Indigo marks what the operator can do and
  where focus is: primary buttons, the focus ring, the calendar's now line, a
  valid drop target. Selected nav items, tabs, segments, rows and chips are a
  neutral overlay with full-strength text. A screen with three indigo
  elements is a screen with a bug.
- **Size and space carry hierarchy.** Headings are weight 500 with tight
  tracking; size and spacing do the rest. Numbers use tabular figures
  wherever they appear, in the UI font.
- **Two themes, both first-class.** Light mode is the default for daytime
  reception PCs. Dark mode is built on its own terms, not inverted: a
  four-step elevation ramp (shell, surface, panel, raised) lifted off pure
  black, hue 265 carried through for indigo-tinted graphite, status borders
  that keep their hue, shadow alpha pushed to 0.55 so depth stays visible.
- **Italian throughout.** Geist Sans with tabular figures, dates and
  currency in Italian formatting (1.234,56 €, lunedì 1 maggio). No English
  where Italian works.

## 2. Colors: The Lamplight Palette

The palette is narrow on purpose: one accent, one warm complement, one cool
neutral family, a dark-mode family named by role, four status hues and one
deliberate off-palette surface. Every value is OKLCH except Pure White.

### Primary

- **Lamplight Indigo** (`oklch(0.620 0.190 275)`, about `#6366F1`): the
  only brand accent. It marks actions and focus: primary buttons, the focus
  ring, the calendar's now line and time pill, a valid drop target while an
  appointment is dragged, an accent count badge. Hue 275 leans slightly
  toward violet, which gives it a warmer lamp glow than a true indigo. In
  light mode hover and press step darker (Lamplight Indigo Hover, then
  Active); in dark mode they step lighter (the 400, then the 300 step) so the
  button stays bright on midnight surfaces, and the focus ring moves to the
  400 step.
- **Lamplight Indigo Soft** (`oklch(0.970 0.020 275)`, the 950 step in
  dark): the first stop of the hero gradient and the rare accent wash
  (`bg-accent-soft`). Selection never uses it.

### Secondary

- **Brass Amber** (`oklch(0.785 0.160 80)`): the warm complement, used
  sparingly. Its steps carry the last stop of the hero gradient (Brass Amber
  Soft), filled review stars (`--lume-rating`, the 400 step), brass ink on
  small upgrade and entity-hint icons (`--lume-brass-fg`: the 600 step in
  light, 400 in dark) and the costs series of the bilancio chart (the 700
  step). It never carries a primary action and never sits next to indigo on
  the same control.

### Neutral: The Graphite Family

One cool-graphite family at hue 265 covers every light-mode text, surface
and border role, eleven OKLCH steps from near-white to near-black. Its hue
carries into the midnight family, which is why both themes read as one
product.

- **Graphite 50** (`oklch(0.985 0.002 265)`): the app shell (`--lume-bg`).
  The sidebar sits directly on it.
- **Graphite 100** (`oklch(0.967 0.003 265)`): `--lume-surface` fills and
  the secondary button's hover.
- **Graphite 200** (`oklch(0.902 0.005 265)`): `--lume-border`, for the few
  CSS borders left. Edges and hairlines use the overlay ladder below.
- **Graphite 400** (`oklch(0.692 0.010 265)`): muted text, placeholders,
  icons at rest.
- **Graphite 600** (`oklch(0.421 0.011 265)`): secondary text. Table cells,
  sidebar items, list rows, field labels.
- **Graphite 900** (`oklch(0.171 0.005 265)`): the source of the dialog
  scrim (`--lume-overlay`, 45%) and the light shadow color (8%).
- **Graphite 950** (`oklch(0.106 0.004 265)`): primary text, and the base
  of the overlay ladder.
- **Pure White** (`#FFFFFF`): the content panel (`--lume-panel`), raised
  surfaces (cards, menus, dialogs), control backgrounds, text on indigo. It
  lives in palette.css like every other color; semantic.css holds no
  literals.

### Neutral: The Overlay Ladder

Hover, selection, hairlines and control edges are the text color at a low
alpha, so one token reads on every surface step in both themes. Light
values: hover 4%, active 7%, strong 10%, line 8%, edge 12%, edge-hover 22%.
Dark mode raises the fills to 6%, 10% and 14%, because a light overlay on a
dark fill reads weaker than a dark one on white. Write them as utilities:
`bg-hover`, `bg-active`, `bg-strong`, `border-line`, `divide-line`, `edge`.
How each is used is in Components.

### Neutral: The Midnight Layer (Dark Mode)

Dark mode is not the light theme inverted. It is an elevation ramp lifted
off pure black so each surface is perceptibly a step up from the one below.
Premium dark UIs (Linear, Vercel, Raycast) never sit on `#000`; neither does
Lume. Each value is a named palette entry bound to one role.

- **Midnight Shell** (`oklch(0.148 0.007 265)`): app shell and sidebar.
- **Midnight Surface** (`oklch(0.192 0.008 265)`): `--lume-surface`,
  control backgrounds, the receipt surface.
- **Midnight Panel** (`oklch(0.210 0.006 285.885)`): the content panel
  admin pages sit in, between surface and raised. It is Tailwind's zinc-900,
  kept exact when the panel moved off the stock palette, hence hue 286;
  moving it onto hue 265 is allowed.
- **Midnight Raised** (`oklch(0.232 0.009 265)`): cards, menus, popovers,
  dialogs, the secondary button.
- **Midnight Hover** (`oklch(0.285 0.010 265)`): the secondary button's
  hover.
- **Midnight Border** (`oklch(0.295 0.010 265)`): `--lume-border`, visible
  separation without noise.
- **Midnight Text** (`oklch(0.965 0.004 265)`) / **Secondary**
  (`oklch(0.780 0.010 265)`) / **Muted** (`oklch(0.605 0.012 265)`):
  secondary and muted target about 7:1 and 4.5:1 against the shell. Pure
  1.0 white is rejected because it causes optical buzz on dark surfaces.
- **Midnight Overlay** (`oklch(0.050 0 0)`): the dialog scrim, at 72%.
- **Pure Black** (`oklch(0 0 0)`): the photo lightbox scrim in both themes,
  and the dark shadow color at 55%.

### Status

Four hues, each a full scale. The 500 anchors are in the frontmatter; the
ramps are in DESIGN.json. Every status works as three roles, each with a
utility:

- a soft fill (`bg-danger-soft`): the 50 step, or the 900 step at 22% in
  dark;
- an ink (`text-danger-strong`): the 700 step (warning 800), or the 300 step
  in dark;
- a line (`border-danger-line`): the 200 step, or the 750 step at 45% in
  dark, so a dark feedback block keeps its hue.

The four hues:

- **Info Blue** (`oklch(0.600 0.180 245)`): neutral information,
  in-progress states.
- **Success Green** (`oklch(0.650 0.170 148)`): completed appointments,
  confirmations.
- **Warning Yellow** (`oklch(0.820 0.165 95)`): appointments awaiting
  approval, pending payments, hours outside opening times. Never the only
  signal.
- **Danger Red** (`oklch(0.640 0.200 25)`): the destructive button, invalid
  fields, calendar conflicts, hard errors. Danger Red Soft and Danger Red Ink
  are its 50 and 700 steps, named here because the ghost-destructive button
  uses them.

### Data and identity

Charts read their own tokens. The bilancio chart sets revenue in indigo 500
(`--lume-chart-entrate`) against costs in brass 700
(`--lume-chart-uscite`), a pair checked for color-blind separation and
contrast on both themes; a third slice is aqua (`--lume-chart-3`, 2.8:1 on
white, so donuts print their values beside it). Categorical charts take
`--lume-series-1` to `--lume-series-5`: indigo, info, success, warning and
danger at the 500 step, the 400 step in dark.

Identity colors (a client's color, a service category) are picked by the
salon from `ColorSwatchPicker` and only ever appear as tints or small
marks: 16% fills and 28% rings on appointments, a color dot beside a
client's name (`ClientColorDot`). Avatars and icon tiles stay neutral.

### Aesthetic Surface

- **Receipt Paper** (`oklch(0.985 0.005 95)`, utility `bg-receipt`): the
  deliberate off-palette warm paper-white behind the fiche thermal-receipt
  UI. Slightly yellower than Graphite 50 to evoke printed paper; Midnight
  Surface in dark mode. Used in one place, and documented so a future agent
  does not "fix" it for neutral consistency.

### Named Rules

**The One Voice Rule.** Lamplight Indigo covers less than 10% of any
screen's pixels. Its rarity is the point. Two indigo elements means one of
them becomes a ghost button or a neutral tag.

**The Palette-Only Rule.** Color literals live in palette.css and nowhere
else. semantic.css binds roles to palette steps or a `color-mix()` of one;
components read only `--lume-*` roles or the utilities built on them.
`npm run ds:check` fails a literal or a palette step anywhere else. A
deliberate exception carries `ds-ignore: <reason>` on its line.

**The Both-Themes Rule.** Every screen ships in light and dark from day
one. Dark mode is not a stretch goal or a launch-week follow-up. If a
component looks fine in light and broken in dark, the component is broken.

**The Off-Palette Receipt Rule.** Receipt Paper is deliberately off-palette
and stays that way. Do not harmonize it into the graphite family.

## 3. Typography

**Display & Body Font:** Geist Sans (loaded with `next/font/google` in
[layout.tsx](src/app/layout.tsx) as `--font-sans`). Its slightly compressed
proportions and high x-height read clearly at small sizes on dense calendar
grids and stay refined at hero scale. There is no serif in this system; the
previous Cormorant Garamond display type is retired.

**Numbers:** Geist with tabular figures, never a monospaced font. The base
layer in globals.css applies `tabular-nums` to every table cell, to
`.tabular-nums` and to `[data-numeric]`, so prices (1.234,56 €), IDs,
booking codes, calendar times and table figures line up in columns in the
UI font.

**Mono Font:** Geist Mono (`--font-mono`), for code only: secrets, branch
names, inline code in tutorials.

**Character:** one calm sans for everything, with tabular figures wherever
text becomes data. No display serif, no script font. Geist's neutral
character keeps the eye on the words, the way the color system keeps it on
the operator's task.

### Hierarchy

Headings step clearly: a 28px page title over 18px section and dialog
titles over 14px working text. The base layer resets every element to
weight 400, gives `strong` and `b` weight 600 back for emphasis in running
text, and sets h1 to h3 in tight tracking with balanced wrapping.

- **Display** (Geist 500, fluid 40px to 72px, line-height 1.02, tracking
  -0.035em): landing heroes only (`.lp-display`). Landing section
  headlines run 28px to 40px at -0.03em (`.lp-h2`). Never inside the admin
  app.
- **Headline** (Geist 500, 28px `text-headline`, line-height 1.2, tracking
  -0.02em): the page title in `<PageHeader>`, and headline figures in `Stat`
  and `StatTile`. No icon tile beside it.
- **Title** (Geist 500, 18px, line-height 1.2, tracking -0.02em): dialog
  titles, empty-state titles, section heads inside a page. Sub-sections step
  down to 16px medium.
- **Body** (Geist 400, 16px, line-height 1.5): running prose on the
  landing, legal and tutorial pages. Cap line length at 65–75ch there.
- **Body small** (Geist 400, 14px): the admin's working size. Table cells,
  sidebar items, list rows, field labels, dialog copy. Control text is the
  same size at weight 500.
- **Figure** (Geist 400 with tabular figures, 13px `text-compact`): numbers
  in table cells beside 14px text (tabular figures read a size larger),
  appointment titles, dense rows.
- **Label** (Geist 500, 12px, sentence case, no letter-spacing): table
  column headers, tooltips. Sidebar group titles use it at weight 400 in
  muted text. Uppercase tracked labels are retired.
- **Caption** (Geist 500, 11px `text-2xs`): tags, the calendar time gutter,
  keyboard chips. The smallest permitted size.

### Named Rules

**The Plain-Italian Rule.** UI copy is written in Italian. Use English only
when no Italian word fits ("dashboard" is fine; "appuntamento" beats
"appointment"). No abbreviations in labels (write "appuntamento", never
"appt"). No jargon. Copy reads like a colleague speaking, not a software
menu.

**The Density Switch Rule.** Tables respect the global `data-density`
attribute on `<html>`. In compact mode, globals.css drops every table's body
type to 13px and tightens row padding (2px vertical in body cells, 6px in
headers). Never override this per table; respect the user's appearance
preference.

**The 11-Pixel Floor.** No text below 11px (`--text-2xs`). Arbitrary
`text-[9px]` and `text-[10px]` fail accessibility for the 50-year-old salon
owner who is the target user, and are removed on contact.

## 4. Elevation

Lume layers by tone first. Depth comes from the surface behind a thing; a
shadow under it is the last resort. In light mode the shell is Graphite 50,
the content panel white, and cards white again, set apart by a hairline
ring. In dark mode the ramp climbs from Midnight Shell (L 0.148) through
Surface (0.192) and Panel (0.210) to Raised (0.232), with borders at 0.295.
Shadows appear only on things that float above the page: menus, popovers,
dialogs, the command palette, the phone drawer, tooltips. Cards at rest are
flat.

In dark mode, shadow alpha is pushed to 0.55 because diffuse shadows fall
off against dark surfaces and vanish at 0.10. Light mode keeps the shadow
color at 8% because the eye reads any darker shadow on near-white as heavy.

### Shadow Vocabulary

- **Float** (`--lume-shadow-float`, utility `shadow-float`): in light mode
  a 1px ring of the text color at 7% plus a short and a long soft drop
  (`0 2px 4px -1px`, `0 12px 28px -6px`); in dark mode a faint inset top
  highlight (5%), a 9% ring and a `0 12px 32px -8px` drop at 0.55. Menus,
  popovers, selects, dialogs, side panels, the command palette and the
  phone drawer. It stands in for a CSS border on all of them.
- **md** (`--shadow-md`): tooltips, which are inverted chips.
- **xs, sm, lg, xl** (`--shadow-xs` to `--shadow-xl`): primitives with
  almost no call sites left. A new use needs a reason the float shadow does
  not cover.

### Named Rules

**The Flat-By-Default Rule.** Cards at rest carry a hairline ring and no
drop shadow. Clickable cards darken the ring on hover; nothing lifts.
Shadows mark floating layers. A `box-shadow: var(--shadow-md)` on a card at
rest is wrong.

**The Tonal-First Rule.** When something needs to stand out, the first move
is tone. Step the surface up one tier (shell to panel, or Midnight Panel to
Midnight Raised). Reach for shadow only when the element floats.

**The Dark-Mode-Shadow Doubling Rule.** Shadow color in dark mode is alpha
0.55, not 0.08. Light-mode shadow values copied unchanged into dark mode
are invisible.

## 5. Components

Component philosophy in one phrase: **quietly exact.** Every interactive
element confirms itself with one frame of feedback (an overlay fill, an
edge that darkens, a 0.98 press) and never with a lift, a glow, a bouncy
curve, a shimmer pass or a scale above 1.

### Surfaces, edges and overlays

Each rule below is implemented once, as a recipe in
[components.css](src/styles/components.css) (`control`,
`control-sm|md|lg`, `surface-card`, `card-interactive`, `surface-float`,
`selected`, `marker-done`, `marker-current`, `list-row`, `list-row-danger`,
plus `edge` and `hover-glide` in globals.css) and in the components of
[shared/ui](src/lib/components/shared/ui/README.md). The README is the
catalog of which component does which job. A screen that hand-writes one of
these looks is a bug.

- **The Overlay Ladder.** `bg-hover` (pointer is here), `bg-active`
  (selected or pressed) and `bg-strong` (hover on selected) are the text
  color at 4/7/10% (light) or 6/10/14% (dark). Because they are translucent
  they read on every surface step. Use them for every hover and selection
  fill; a fixed grey is wrong.
- **The Edge Rule.** A control's outline is an inset ring,
  `box-shadow: inset 0 0 0 1px var(--lume-edge)` (utility `edge`), never a
  CSS border and never an outer ring: an outer ring is clipped by any
  scrolling parent (modal bodies), and a border changes the box. Hover
  darkens it to `--lume-edge-hover`; focus turns it indigo with a 3px inset
  `--lume-accent-muted` halo. Fields get all of this from the `control`
  recipe.
- **The One-Selected Rule.** "This one is chosen" has one look everywhere:
  the `selected` recipe (`bg-active`, full-strength text, weight 500) on
  nav rows, tabs, segments, list options, date cells, chips and
  `<Button pressed>`. "Today" or "current" without being chosen is
  `marker-current` (a ring, no fill). "Done" or "on" is `marker-done`:
  checkboxes, switches and finished steps fill with the text color.
  Inverted dark chips and indigo washes as selection are retired.
- **The Hairline Rule.** Dividers between rows and sections are 1px
  `border-line` (text at 8%). Cards at rest sit on a `--lume-line` inset
  ring, no drop shadow.
- **The Float Rule.** Menus, popovers, selects and pickers are
  `<FloatingPanel>` (`surface-float`: raised fill, 12px radius, float
  shadow, no CSS border), placed with `useAnchoredPopover`. They enter with
  a fade and a 4px drift over 200ms and leave in 120ms, both on
  `--ease-out`; reduced motion keeps only the fade. Every floating layer
  renders through `<Portal>` on a named tier (`z-dropdown`, `z-popover`,
  `z-modal`, `z-tooltip`, `z-toast`), never a numeric z-index, so no
  ancestor's stacking context can trap it. Tooltips are inverted chips (the
  text color as fill, 12px medium, 8px radius) that fade and scale in from
  0.95 and swap in place inside a delay group.
- **The Glide Rule.** Segmented toggles (`<ToggleButton>`), tabs
  (`<TabBar>`/`<TabButton>`) and the sidebar share one selected fill that
  slides to the new item: `--duration-glide` 180ms, `--ease-glide`
  `cubic-bezier(0.2, 0, 0, 1)` (the sidebar uses the spring below).
  Reduced motion snaps.
- **The Hover-Glide Rule.** In any list of rows (sidebar, menus, selects,
  the command palette, toggles, tabs) hover is one highlight that follows
  the pointer from row to row, fading in where the pointer enters; rows
  paint no hover fill of their own. It also follows keyboard focus and
  arrow-key highlight. Built once in
  [useHoverGlide.ts](src/lib/hooks/useHoverGlide.ts) plus the
  `.hover-glide` class. In toggles and tabs it is born at the selected item
  and hides over it. Motion is `--ease-spring` over `--duration-spring`
  (500ms): EDL's measured spring (stiffness 500, damping 36), 1.4%
  overshoot. It is the only spring in the system and is reserved for this
  highlight and the sidebar's selected fill; never for layout, entrances or
  the calendar grid. Reduced motion keeps only the fade.
- **The Motion Ladder Rule.** Admin UI moves at `--duration-fast` (120ms:
  hover, press, color, exits), `--duration-base` (200ms: panels and dialogs
  entering) or `--duration-slow` (320ms: larger changes). `--ease-out`
  carries entrances and responses to the user; `--ease-in-out` carries
  something moving between two on-screen positions. Two durations sit
  outside that ladder: `--duration-enter` (400ms) for staged entrances
  outside the admin app (sign-in, onboarding, welcome) and
  `--duration-count` (600ms) for a value animating to its target (a
  count-up, a bar filling). `motion/react` code reads the same values from
  `DURATION` and `EASE_*` in [motion.ts](src/lib/const/motion.ts). A raw
  millisecond value or a `cubic-bezier()` literal in a component fails
  `ds:check`.
- **The State-Dot Rule.** Success, warning and danger appear as a small dot
  or icon beside a neutral word (`<StatusDot>`: a 6px dot in the tone's ink
  beside full-strength text), never as pastel pills or colored text blocks.
  Color is never the only signal.
- **The Identity-Color Rule.** Quiet is not colorless. Color that helps
  recognition stays, as soft tints and small marks: client colors (a dot
  beside the name, or the appointment tint when the calendar colors by
  client), service and category hues on appointments, chart series,
  colored icons where they speed up scanning. Product previews on the landing page
  show the app in full color, never as grey wireframes. What the rules
  above restrict is indigo (actions and focus) and status color (dots
  beside words).

### Control Sizing (the toolbar baseline)

Every control that sits in a toolbar (buttons, inputs, searchbars,
segmented toggles, dropdown triggers, column pickers, the theme toggle)
aligns on one height. They are one family of object; mixing 32, 36, 38 and
40 breaks the rhythm of the page header.

The heights live in [primitives.css](src/styles/tokens/primitives.css) as
`--lume-control-h-*`, paired with `--lume-control-px-*`,
`--lume-control-text-*` and `--lume-control-gap-*`. Three sizes, one
purpose each:

| Size | Height | Use |
|---|---|---|
| sm | 32px (`--lume-control-h-sm`) | Inline filters inside a table row, secondary actions in dense panels. Icon-only `sm` buttons still get a 44px target on touch screens. |
| md (default) | 36px (`--lume-control-h-md`), 44px on touch screens | Every page-header toolbar in the admin app: searchbar, primary action, three-dots, view toggle, theme toggle, column picker, table toolbar. |
| lg | 44px (`--lume-control-h-lg`) | Landing CTAs, onboarding primaries. Never inside the admin shell. |

Five rules:

1. **The 36-Pixel Rule.** A toolbar mixes `md` and only `md`. If a toolbar
   visually mixes heights, one of the controls bypasses the token. Fix it
   before shipping. On touch screens (`pointer: coarse`) `md` grows to 44px
   by itself, which meets PRODUCT.md's 44×44 target.
2. **The Token-Or-Primitive Rule.** A new control reads
   `--lume-control-h-md` directly, or delegates to a component that does:
   `<Button>`, `<Searchbar>`, `<ToggleButton>`, `<DropdownMenu>`,
   `<FormInput>`, `<Select>`, or the `control-md` recipe. Raw `h-9`,
   `h-10`, `size-9` or `py-2` heights on toolbar controls are forbidden.
3. **The Single-Searchbar Rule.** `<Searchbar>` is the only searchbar.
   Pass `value` and `onChange` for local filters (table toolbars, grid
   filters); omit them for the global cmd+K searchbar. Never rebuild an
   `<input>` with a leading search icon: it always drifts in height,
   padding or focus color.
4. **The Icon-Only Square Rule.** An icon-only control is square (width
   equals height, padding 0) with a 16px lucide icon. Icon-only ghost
   buttons rest in muted text so a column of them stays quiet, and every
   icon-only button shows its `aria-label` as a tooltip.
5. **The Lg-Off-Limits Rule.** Inside `/admin/*`, never use `lg`. The
   reception PC is the daily driver and 36 is the comfortable density
   there.

### Buttons

`<Button>` ([Button.tsx](src/lib/components/shared/ui/Button.tsx)) owns
variant, size, icon-only, leading and trailing icons, the loading state,
the pressed state and the focus ring. Every button in the app is one; links
styled as buttons use `asChild`.

- **Shape:** 12px radius (`rounded-lg`). Pill buttons (`rounded-full`) are
  rejected; they evoke consumer apps, not professional tools.
- **Feedback:** fills change over 120ms on `--ease-out`; a press scales the
  whole button to 0.98 (off under reduced motion). Focus is a 2px indigo
  outline at a 2px offset. Loading keeps the label's width and lays a
  spinner over it. Disabled is 50% opacity.
- **Secondary** (the default variant): the control background (white /
  Midnight Raised), primary text, an `edge` ring. Hover: Graphite 100 /
  Midnight Hover. Toolbar actions, three-dots triggers, theme toggles.
- **Primary** (`variant="primary"`): solid Lamplight Indigo, white text,
  weight 500. Hover and press step the fill (darker in light, lighter in
  dark). One per screen, ideally.
- **Ghost** (`variant="ghost"`): transparent, secondary text. Hover:
  `bg-hover` and full-strength text; press: `bg-active`. Tertiary actions
  inside a panel, row actions.
- **Ghost destructive** (`variant="ghost-destructive"`): reads as ghost at
  rest and turns `bg-danger-soft` with `text-danger-strong` on hover. The
  button that opens a delete confirmation, and trash icons in rows.
- **Destructive** (`variant="destructive"`): solid Danger Red, white text.
  Only the button that performs a deletion, inside its confirmation dialog.
- **Pressed** (`pressed`): toggle buttons (an active filter, a view switch)
  take the `selected` look and `aria-pressed`.

### Dialogs

`<Modal>` is the one dialog. `ConfirmDialog` (yes/no, with an optional
third choice), `AddModal` (create and edit forms) and `DeleteModal` are
built on it, and `SidePanel` shares its surface.

- **Surface:** raised fill, 16px radius, float shadow, no border, over a
  backdrop of `--lume-overlay` at about half strength so the page stays
  legible. On phones it spans the width minus a 16px gutter and caps at 92%
  of the viewport height.
- **Parts:** an 18px weight-500 title with an optional secondary subtitle
  (`DialogHeader`), the close button top right, a right-aligned footer
  under a hairline (`DialogFooter`).
- **Motion:** a 4px rise and fade over 200ms in, 120ms out, `--ease-out`.
  Reduced motion fades only.
- **Deleting:** deletes are confirmed. The `ghost-destructive` button opens
  `DeleteModal`; its solid `destructive` button performs the deletion.
  Large or irreversible deletes ask for a typed phrase (`confirmPhrase`),
  and where archiving keeps the data the dialog offers "Archivia" as the
  alternative. Bulk deletes from a table use `DeleteAllModal`.

### Inputs / Fields

Every field is the `control` recipe, laid out by `<Field>` (label, hint and
error around any control): `FormInput` (with `prefix` and `suffix` text
inside the box), `TextArea`, `Select`, `DateField`, `DateTimeField`,
`NumberInput`, `PhoneNumber`, `Searchbar`, `ComuneAutocomplete`.

- **Style:** 12px radius, the control background (white / Midnight
  Surface), an `--lume-edge` inset ring, no border. Height on the control
  ladder (`control-md` by default), 12px side padding, 14px text.
- **Label:** 14px secondary text above the control, with an optional icon
  and a required mark.
- **Placeholder:** muted text (Graphite 400).
- **Hover:** the edge darkens to `--lume-edge-hover`; it stays dark while a
  select's popup is open.
- **Focus:** the edge turns indigo (`--lume-ring-focus`) with a 3px inset
  `--lume-accent-muted` halo. Text fields show it on any focus,
  button-like triggers on keyboard focus only. Native rings are forced
  inset on `input`, `select` and `textarea` in the globals.css base layer
  so a modal's overflow can never clip them.
- **Error:** `aria-invalid` turns the edge into a 1px danger ring; the
  message renders under the control in `text-danger-strong` with an alert
  icon, announced as an alert. Color is never the only signal.
- **Disabled:** 50% opacity on a `bg-hover` fill.
- **Touch:** on coarse pointers the text is at least 16px (iOS zooms into
  anything smaller) and `md` grows to 44px.

### Cards / Containers

- **Corner style:** 16px (`rounded-xl`) for cards, table cards, dialogs and
  empty states; 12px (`rounded-lg`) for controls, buttons, menus and
  callouts; 8px (`rounded-md`) for list rows, nav items, appointments and
  tooltips; 4px for tags; 24px for landing hero panels.
- **Card:** the `surface-card` recipe. White in light mode, Midnight Raised
  in dark, a `--lume-line` inset ring, no drop shadow.
- **Clickable card:** add `card-interactive`. The ring darkens to
  `--lume-edge-hover` on hover, focus draws the indigo ring and halo, a
  press scales to 0.995. No lift.
- **Internal padding:** 1.5rem by default, 1rem to 1.25rem in dense
  panels. Match the card's importance.
- **Nested cards are forbidden.** A card inside a card is always a layout
  failure. Use a section divider, a tonal step, or nothing.

### Tables

Every admin data table borrows its classes from
[tableStyles.tsx](src/lib/components/shared/ui/table/tableStyles.tsx) and
keeps its own TanStack logic.

- **Container:** a 16px-radius card on the panel color with a hairline
  ring.
- **Header:** 40px tall, 12px weight-500 secondary labels in sentence case,
  a hairline under them drawn as an inset shadow so it travels with a
  sticky header. Sortable headers darken on hover and show one neutral
  arrow when sorted, never indigo.
- **Rows:** a hairline above every row but the first, `bg-hover` on hover,
  `bg-active` when selected, a 2px inset indigo outline on keyboard focus.
- **Cells:** 14px, 16px by 8px padding. The table sets the secondary text
  color and cells inherit it, so a cell's own color class always wins. The
  column that names the row is weight 500 in full text
  (`cellStrongClass`); numbers are 13px tabular (`cellNumClass`), with
  full text for amounts. An empty cell shows a muted dash labelled
  "Nessun dato".

### Tags, badges and status

- **Tag** (`<Tag>`): a small neutral label beside a name ("Test", "Tuo",
  "Nuovo"). 20px tall, 11px weight 500, `bg-active` fill, secondary text,
  4px radius, optional 12px icon. No tracking, no indigo. The larger chip
  beside a detail-page title is `<DetailChip>`.
- **Count** (`<NumberBadge>`): neutral (`bg-active`), strong (`bg-strong`)
  or, rarely, accent (indigo with white text). In a tab, `TabButton count`.
- **Status** (`<StatusDot>`): the State-Dot Rule. Its `StatusTone` names
  every tone in the library.
- **Notice** (`<Callout>`): an inline notice in a page, form or dialog. A
  soft status fill, the tone's icon in its ink, neutral text, 12px radius,
  an optional action on the right. App-wide banners are the same component.
- **Toasts:** a 320px stack at the top right (full width with a 16px
  gutter on phones), rendered through `<Portal>` on `z-toast` so nothing
  hides them.

### Navigation

- **Sidebar:** sits directly on the shell (Graphite 50 / Midnight Shell)
  beside the content panel. Items are 14px secondary text with an 18px
  icon at stroke 1.5. The active item is the `selected` fill (8px radius)
  with full-strength text and a 2px icon stroke, the same in both themes;
  the fill glides to the new page with the spring, and hover is the hover
  glide. Group titles are 12px muted text, sentence case, crossfading to a
  hairline when the sidebar collapses. The active marker is a tonal fill,
  never a side-stripe border or an indigo wash.
- **Tabs and in-page navigation:** `<TabBar>` with `<TabButton>` for page
  sections (with a count when useful), `<SectionNav>` for side navigation
  inside a page (settings, statistics), `<ToggleButton>` for 2 to 4 inline
  options. All share the `selected` look and the glide.
- **Phone:** below 768px the sidebar is hidden and a menu button in the top
  bar ("Apri menu") opens a 288px drawer from the left: the same navigation
  on the shell color, with the float shadow, over a scrim. It renders
  through `<Portal>` on `z-drawer`, takes focus when it opens and returns
  it to the menu button when it closes; tapping the scrim closes it. Every
  primary destination stays one tap away inside it.

### Calendar Grid (Signature Component)

The calendar is the home. Its visual treatment defines the system more
than any other surface.

- **Header row:** 48px, sticky on the panel color with a hairline under it;
  operator or day names in 14px weight 500.
- **Time gutter:** 11px tabular labels in secondary text, right-aligned,
  12px from the grid line. Hours outside opening times turn warning ink
  with a warning icon, and their slots take a 4% warning tint.
- **Grid lines:** hour lines are hairlines (`border-line`), half hours a
  dashed hairline, other steps the text color at 3.5%.
- **Now line:** a 1px indigo line with a 7px dot and an indigo time pill
  (11px tabular, white text) in the gutter. One of indigo's sanctioned
  uses.
- **Appointments** (`FicheBlock`): 8px radius on the panel color. Each
  service is a segment filled with its category color (or the client's,
  when coloring by client) at 16%, seams between segments at 30%, and the
  block edged with a 1px inset ring at 28%. The client name is 13px weight
  500 in full text, the service 12px secondary, times 11px tabular muted.
  Past appointments sit at 70% opacity. Status shows as an icon beside the
  name: a check in success ink (completed), a dot in warning ink (awaiting
  approval), a globe (booked online).
- **Drag and resize:** the dragged block dims to 50%. Its ghost takes a 16%
  tint and a 2px inset ring with a dot and a label naming the outcome:
  indigo for a valid drop, warning ink for a soft warning (outside opening
  hours), danger for a conflict ("Sovrapposizione operatore", "Cliente già
  impegnato"). The label always names the reason; color is never alone.
  Resize handles are 6px strips along the top and bottom edges that take
  `bg-strong` on hover.
- **Empty slots:** a click, Enter or Space opens a new fiche at that time;
  each slot's accessible name reads "Nuova fiche: {operatore}, HH:mm".

### Empty State

`<EmptyState>` ([EmptyState.tsx](src/lib/components/shared/ui/EmptyState.tsx))
marks an empty list or a first use. It is centered on a `bg-hover` field
with a 16px radius: a 44px icon tile (raised fill, `edge` ring, 12px
radius) holding a 20px icon at stroke 1.5 in secondary text, an 18px
weight-500 title, a 14px secondary description capped at about 24rem, then
the actions. Every empty state ends in a next action; there is no empty
space without one.

## 6. Do's and Don'ts

### Do:

- **Do** build screens from the components in the
  [shared/ui catalog](src/lib/components/shared/ui/README.md): `<Button>`,
  `<FormInput>`, `<Select>`, `<TabBar>`, `<ToggleButton>`, `<ListBox>`,
  `<FloatingPanel>`, `<Modal>`, `<Callout>`, `<StatusDot>`, `<Tag>`,
  `<EmptyState>`, `<PageHeader>`, `<Searchbar>` and `tableStyles`. They are
  the source of truth.
- **Do** route every color, surface, border and text decision through the
  `--lume-*` layer. Write the theme utility where one exists (`bg-hover`,
  `bg-active`, `border-line`, `edge`, `bg-danger-soft`,
  `text-danger-strong`, `bg-accent-soft`, `bg-receipt`), and the variable
  form where none does (`text-[var(--lume-text-secondary)]`,
  `bg-[var(--lume-surface-raised)]`).
- **Do** treat Lamplight Indigo as a rare event. If a screen has more than
  one indigo element, demote one to ghost or neutral.
- **Do** ship every component in light and dark from day one. Dark mode is
  not a follow-up.
- **Do** use tonal layering before reaching for shadow. Step the surface up
  a tier first.
- **Do** write UI copy in Italian, in the voice of a colleague speaking,
  not a software menu.
- **Do** push shadow alpha to 0.55 in dark mode. Lower values are invisible
  against the midnight surfaces.
- **Do** pair every status color with an icon and a word. Color is never
  the only signal (assume an operator is color-blind).
- **Do** take every duration and curve from the motion tokens
  (`--duration-*`, `--ease-*`, or `DURATION` and `EASE_*` in motion.ts).
- **Do** render every floating layer (dropdown, popover, dialog, tooltip,
  toast, drawer, lightbox, drag ghost) through `<Portal>` on a named z tier.
- **Do** run `npm run check`, which includes `ds:check`, and mark a
  deliberate exception with `ds-ignore: <reason>` on its line.
- **Do** preserve the Receipt Paper aesthetic on fiche surfaces. The
  off-palette warm white is intentional.

### Don't:

- **Don't** use the shadcn bridge utilities for Lume roles. `text-secondary`
  paints the secondary button's fill (white in light mode), and `bg-muted`,
  `bg-accent` and `text-muted-foreground` bypass the overlay ladder. The
  bridge exists only for the last shadcn component and goes in Phase C.
  `bg-surface`, `text-body` and `border-flat` are not utilities at all.
- **Don't** use raw `zinc-*`, `blue-*`, `red-*`, `slate-*` Tailwind
  utilities, palette `--color-*` steps, or color literals in components.
  They are the drift the token system replaced, and `ds:check` fails them.
- **Don't** apply gradients to buttons, cards or any UI surface. The only
  sanctioned gradients are `--lume-gradient-hero` (the landing stage) and
  `--lume-gradient-accent` (decorative only). No gradient text: emphasis
  comes from weight and size, never `background-clip: text`.
- **Don't** lift, glow or scale up on hover. Cards darken their ring;
  buttons change their fill.
- **Don't** revive the legacy helpers left in globals.css (`.glass-effect`,
  `.feature-card`, `.pricing-card`, `.shadow-elegant`, `.accent-line`,
  `.grain-overlay`, the marquee and `mobile-*` classes). Nothing uses them,
  and `.feature-card` lifts on hover.
- **Don't** use `border-left` or `border-right` greater than 1px as a
  colored accent on cards, list items, callouts or alerts. Side-stripe
  borders are forbidden. Use a full ring, a tint, or a leading icon.
- **Don't** nest cards. A card inside a card is a structural failure.
- **Don't** reach for a modal first. Exhaust inline and progressive options;
  `<Modal>` is for decisions that block (a delete confirmation, a create or
  edit form that must finish before the page continues).
- **Don't** use `text-[9px]`, `text-[10px]` or any arbitrary text size
  below 11px. The 11-pixel floor is non-negotiable.
- **Don't** ship a bouncy spring or elastic easing. The one exception is the
  near-critical `--ease-spring` of the Hover-Glide Rule. No raw
  millisecond values and no `cubic-bezier(...)` literals in component
  files.
- **Don't** use a numeric or arbitrary z-index (`z-50`, `z-[60]`, inline
  `zIndex`). Pick the semantic tier, or add one in primitives.css.
- **Don't** build anything that looks like the incumbent salon software
  (Treatwell Connect, Stiv, Area Salon, Imaginsalon): cluttered Windows-era
  forms, dropdowns nested four deep, gray gradients, tiny grid lines, every
  pixel filled with controls. If a screen ends up looking like one of
  these, redesign it.
- **Don't** drift into the "salon software" aesthetic: pink and gold
  gradients, scissor icons, stock photos of women with foils, script display
  fonts, cream-and-gold "luxury" palettes. Lume is software, not a salon
  brochure.
- **Don't** resurrect the previous Lume identity: Cormorant Garamond
  display type, "Synergia della Bellezza" naming, the gold and cream
  `--salon-*` tokens.
- **Don't** reach for generic SaaS templates: pastel illustrations of people
  high-fiving, hero metrics with gradient sparklines, "trusted by 1000+
  teams" social-proof bars, out-of-the-box shadcn-card-on-cream.
- **Don't** sit a dark surface on `#000`. Midnight Shell
  (`oklch(0.148 0.007 265)`) is the floor. Pure black vibrates against the
  indigo accent and reads as cheap.
