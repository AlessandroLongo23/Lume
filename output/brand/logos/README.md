# Lume logo proposals

December 2026. Nothing in the web or mobile app uses any of these yet.

| Folder | Logo | Icon |
|---|---|---|
| `1-lampada` | L holding a disc of light, with "Lume" in Geist SemiBold | the L and disc |
| `2-filo` | "lume", its l drawn as one looping line, the rest in Geist SemiBold | the ℓ |
| `3-spiraglio` | "lume" in solid blocks cut by thin slits | "lu" |
| `4-ombra` | "LUME" shown only by the shadow it casts | a solid L with its shadow |
| `5-taglio` | "LUME" snipped from one strip of paper | the four letters in a square; L alone in the favicon |
| `6-pettine` | "lume" drawn in three parallel strands | one combed lock |
| `7-controluce` | "LUME" in tall capitals whose thin strokes vanish in the light | the L |
| `8-riposo` | a resting face in three strokes, next to "LUME" in fine capitals | the face |
| `9-lampadina` | a 2 by 3 L with a lightbulb in its negative space, next to "LUME" | the same L on white |
| `10-lampadina-iniziale` | "LUME" whose L holds the lightbulb | the whole square is the L, the bulb is the white part |
| `11-sospesa-iniziale` | logo 10 with the bulb hanging down | the whole square is the L |
| `12-sospesa-griglia` | logo 9 with the bulb hanging down | the same L on white |
| `13-venere` | a scallop shell next to "LUME" (Tenor Sans outlines) | the shell |
| `14-riverbero` | "LUME" made of rows of glints (built on Jost outlines) | glints across the whole square |
| `15-velature` | "lume" in four overlapping tints, drawn from scratch | "lu" |
| `16-cigno` | a swan with an open wing next to "LUME" (Tenor Sans outlines) | the swan |
| `17-farfalla` | a butterfly next to the same "LUME" | the butterfly |
| `18-pavone` | a peacock next to the same "LUME" | the peacock |
| `19-luna` | "LUME" with a waxing moon as the U (Marcellus outlines) | the moon, with its dark side in grey |
| `20-specchio` | a hand mirror next to "LUME" (Forum outlines) | the mirror |
| `21-rosa-di-venere` | the path of Venus around the Earth over eight years, next to "LUME" (Jost outlines) | the same five petals with fewer turns |

Logo 13 is ruled out: Salone Cloud, a competitor in Italy, already uses a shell.

`lampada-a-paralume`, `lampada-b-alba` and `lampada-c-iniziale` are variations of logo 1, stopped before they were finished. Don't use them as they are.

## Files in each folder

- `svg/logo.svg` for light backgrounds, `logo-on-dark.svg` for dark ones, `logo-black.svg` and `logo-white.svg` for one-colour printing
- `svg/logo-small.svg` (logos 3, 4, 6 to 14 and 16 to 21): a sturdier drawing for use at 28 px tall and below, or 40 px and below for logos 8, 9, 12, 13, 16 to 18, 20 and 21
- `svg/mark*.svg`: the icon artwork alone, in the same four versions
- `svg/app-icon.svg`: square, no rounded corners, because iOS and Android round it themselves
- `svg/favicon.svg`: use it at 32 px and below in place of the app icon
- `web/`: `favicon.ico` (16, 32, 48), `apple-icon.png` (180), `icon-192.png`, `icon-512.png`
- `mobile/`: same names and sizes as `mobile/assets/`
- `png/`: transparent PNGs, logos 2400 px wide and marks 1024 px

All shapes are filled outlines: no strokes, no live text, no fonts to install. Geist, Tenor Sans, Jost, Marcellus and Forum are under the SIL Open Font License, which allows use in logos.

## Colours

| Logos | On light | On dark | Icon background |
|---|---|---|---|
| 1, 2, 3 | `#5258E5` (`--color-brand-primary-600`), letters `#0B0C10` | `#8696FF` (`--color-brand-primary-400`), letters white | `#5258E5` |
| 1, the disc | `#FABB41` (`--color-brand-secondary-400`) | same | |
| 4 | `#0B0B0B` | white, icon shadow `#7C828E` | `#0B0B0B` |
| 5 | `#F03A1F` | `#F03A1F` | `#F03A1F` |
| 6 | `#0D5B45` | `#D9F56A` | `#0D3B2E` |
| 7, 8 | `#0B0B0B` | white | `#0B0B0B` |
| 9 to 12 | `#0B0B0B` | white | white |
| 13, 16 to 21 | `#0B0B0B` | white | `#0B0B0B` |
| 14 | `#1F5A6B` | `#CFEAE2` | `#143C4A` |
| 15 | `#F6B8A0`, `#E07A86`, `#A24A78`, `#4B2350` | `#F3A78C`, `#D9607A`, `#A2559A`, `#7A5BC4` | `#FBEFEA` |

Logo 3 is all white on dark. The overlaps in logo 15 are separate flat shapes, darker on light and brighter on dark. The dark side of the moon in the icon of logo 19 is `#3A3E48`. The colours of logos 4 to 21 are not in `palette.css`.

## Rules

- Clear space on every side: a quarter of the logo's height.
- Smallest height: logos 1, 2 and 5, 20 px; logo 3, 16 px; logos 4, 6 and 7, 24 px; logo 8, 32 px; logos 9 and 12, 36 px; logos 10 and 11, 28 px; logos 13, 16 to 18 and 21, 32 px; logo 19, 22 px; logo 20, 40 px; logo 14, 26 px; logo 15, 24 px. Use `logo-small.svg` where there is one. Below that, use the favicon.
- Logos 9 to 12 belong on light backgrounds, where the bulb is lit. On dark the bulb turns dark, so use those versions only when there is no choice.
- No gradients, extra shadows, outlines or rotation.
