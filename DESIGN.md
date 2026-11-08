---
name: Hunch
description: A free posture coach in the browser, led by a round butter-yellow cat that sits tall when you do.
colors:
  sky: "#cae1f5"
  sky-deep: "#a9cdee"
  navy: "#213553"
  navy-deep: "#123250"
  butter: "#fff39c"
  pink: "#ffaadc"
  pink-hover: "#ff96d3"
  teal: "#01dacc"
  gold: "#f5bf53"
  lilac: "#e7c9f5"
  background: "#f4f8fd"
  card: "#ffffff"
  secondary: "#dcebf8"
  muted: "#e8f0f9"
  muted-foreground: "#4a5d78"
  border: "#c9d9ea"
  input: "#a9bfd6"
  destructive: "#b42346"
  ink: "#213553"
  sky-field: "#cae1f5"
  lilac-field: "#e7c9f5"
  night-background: "#0f1a2b"
  night-card: "#17253a"
  night-ink: "#e2ebf6"
  night-muted-foreground: "#a3b5cd"
  night-sky-field: "#1c3658"
  night-lilac-field: "#2e2750"
  night-border: "#2b3f5e"
  night-input: "#4a6489"
  night-destructive: "#ff8099"
typography:
  display:
    fontFamily: "'Baloo 2', ui-rounded, 'SF Pro Rounded', system-ui, sans-serif"
    fontSize: "clamp(3.25rem, 8.5vw, 6rem)"
    fontWeight: 800
    lineHeight: 0.92
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "'Baloo 2', ui-rounded, 'SF Pro Rounded', system-ui, sans-serif"
    fontSize: "3.75rem"
    fontWeight: 800
    lineHeight: 0.95
  title:
    fontFamily: "'Baloo 2', ui-rounded, 'SF Pro Rounded', system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1.25
  numeral:
    fontFamily: "'Baloo 2', ui-rounded, 'SF Pro Rounded', system-ui, sans-serif"
    fontSize: "4.5rem"
    fontWeight: 700
    lineHeight: 1
    fontFeature: "tnum"
  body:
    fontFamily: "'Figtree', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.55
  lead:
    fontFamily: "'Figtree', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.1875rem"
    fontWeight: 400
    lineHeight: 1.55
  label:
    fontFamily: "'Figtree', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.25
rounded:
  base: "1rem"
  card: "1.5rem"
  frame: "1.75rem"
  panel: "2rem"
  pill: "9999px"
spacing:
  gutter: "16px"
  gutter-wide: "32px"
  card-x: "20px"
  card-y: "16px"
  stack: "24px"
  section: "80px"
  section-wide: "96px"
components:
  button-primary:
    backgroundColor: "{colors.pink}"
    textColor: "{colors.navy}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.pink-hover}"
  button-primary-hero:
    backgroundColor: "{colors.pink}"
    textColor: "{colors.navy}"
    typography: "{typography.title}"
    rounded: "{rounded.pill}"
    padding: "0 32px"
    height: "56px"
  button-outline:
    backgroundColor: "{colors.card}"
    textColor: "{colors.navy}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  button-outline-hover:
    backgroundColor: "{colors.sky}"
  button-secondary:
    backgroundColor: "{colors.secondary}"
    textColor: "{colors.navy}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  chip-meta:
    backgroundColor: "{colors.sky}"
    textColor: "{colors.navy}"
    rounded: "{rounded.pill}"
    padding: "2px 10px"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.navy}"
    rounded: "{rounded.card}"
    padding: "16px 20px"
  tile-selected:
    backgroundColor: "{colors.butter}"
    textColor: "{colors.navy}"
    rounded: "{rounded.card}"
    padding: "16px 20px"
  coach-bubble:
    backgroundColor: "{colors.butter}"
    textColor: "{colors.navy}"
    rounded: "{rounded.card}"
    padding: "12px 16px"
  nav-link-active:
    backgroundColor: "{colors.sky}"
    textColor: "{colors.navy}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
---

# Design System: Hunch

## Overview

**Creative North Star: "The Cat Who Sits Tall"**

A round butter-yellow cat models good posture and every stretch: when you sit tall, it sits tall; when you slouch, its ears droop and its head sinks. The whole system is built around that mirror. The world is the nwHacks pastels at page scale (pinned by the user): a sky-blue field, navy ink for every line and letter, flat gouache shapes outlined in navy, a plump rounded display face, and generous, pill-shaped radii. It is cutesy and warm, never gamified, clinical, or generic AI SaaS.

Density is low and the type is big, because the first audience is a stranger at our laptop with two minutes. Colour carries meaning, so it is rationed: pink is the one thing to press, teal means you are sitting well (or a hold is done), gold appears only when a slouch has been sustained. Everything else is sky, butter, lilac, white and navy. There are two themes, chosen by a Light / Dark / System toggle (default System): **Sky** (light), a bright venue table and daytime desks under office light, and **Night** (dark), the same world after hours, where the page goes deep navy, the ink turns to pale chalk and the pastel stickers keep glowing.

Motion follows one authored moment per screen, eased out (cubic-bezier(0.16, 1, 0.3, 1)): the cat easing between poses, the landing's slouch-to-tall loop, the widget's background settling when status changes. Under reduced motion every animation snaps to its final frame, which is always the cat sitting tall.

**Key Characteristics:**
- One parametric cat (`Cat`) is the mascot, the stretch illustration and the status indicator, in every surface including the Picture-in-Picture widget.
- Navy (#213553) outlines and ink everywhere by day, pale chalk (#e2ebf6) at night; no black.
- Flat colour fields and bordered cards; soft navy-alpha shadow only on the primary action and floating overlays.
- Baloo 2 for display, titles and numerals; Figtree for running text.
- Pills for every action, chip and status; 1.5rem corners for cards.

## Colors

Pastel fields under navy ink, with three colours rationed by meaning.

### Primary
- **Bubblegum Pink** (pink): the one primary action per view: the posture-scan CTA, the default Button, a camera Retry. Hover deepens to Pink Pressed (pink-hover). Text on it is always navy.

### Secondary
- **Pool Teal** (teal): good posture and completion. The "Sitting tall" status, the advancing hold-ring arc, the done check, and the tracked-joint dots drawn on the cat (the points the pose model watches on you). Exposed in CSS as `--color-posture-good`.
- **Nudge Gold** (gold): a real, sustained slouch, and nothing else. The work widget's slouching background (`--color-posture-nudge`) and the landing's "Little slouch" demo pill.

### Tertiary
- **Butter** (butter): the cat's coat, and the warm surface for coach speech: correction bubbles, capture prompts, the scan-insight card, selected tiles, numbered step badges, text selection.
- **Lilac** (lilac): a quiet section field (landing stretch section) and the side/sides chip.

### Neutral
- **Sky Field** (sky): the hero and closing section fields, the good-posture widget ground, the active nav pill, the resting hold-ring track, meta chips. Sky Deep (sky-deep) is the scrollbar thumb.
- **Navy Ink** (navy, exposed as the flipping `ink` token for page ink): all text, outlines, focus rings (solid), the solid privacy section, the divider band under the hero. Use `ink` on the page and `navy` only on stickers (see Night). Navy Deep (navy-deep) backs the camera frame before video arrives.
- **Morning Paper** (background): the app ground; **White** (card) for cards and widget controls; **Mist** (secondary, muted) for secondary buttons and muted fields.
- **Slate Ink** (muted-foreground): secondary copy, hints, paused numerals.
- **Rain Border** (border) for resting card edges and dividers; **Steel Input** (input) for empty-state dashes, unchecked controls and the paused hold-ring track.
- **Brick** (destructive): destructive actions only.

### Night
The dark theme flips only semantic tokens; the named palette (navy, sky, butter, pink, teal, gold, lilac, peach) is identical in both themes.
- **Night Ground** (night-background #0f1a2b) and **Night Card** (night-card #17253a) replace Morning Paper and White.
- **Chalk** (`ink`: navy by day, night-ink #e2ebf6 at night): text, outlines, focus rings and ink marks (progress lines, done dots) on the page. Camera frames soften to chalk at 70%.
- **Night Sky** (`sky-field`: sky by day, #1c3658 at night) and **Dusk** (`lilac-field`: lilac by day, #2e2750 at night): the large fields (hero and closing sections, the next-step card, camera overlays, the widget's good-posture ground, ring tracks).
- **Mist Ink** (night-muted-foreground #a3b5cd) for secondary copy, at least 5.8:1 on every night surface; **Night Border** and **Night Input** for edges; **Coral** (night-destructive) so destructive text stays legible.
- Stickers do not change: the pink action, butter bubbles and tiles, teal and gold status, small sky and lilac chips, and the cat all keep their day colours and navy ink.
- The landing's privacy band moves to Night Ground so the sections still alternate.

### Named Rules
**Fields Flip, Stickers Glow.** At night, large areas go deep and small pastel things keep their colour. Anything sitting on a sticker (butter, pink, teal, gold, small sky or lilac chips) uses `navy`; anything sitting on the page, a card or a field uses `ink`. Never write `text-navy` on the page ground; never dim a sticker.

**The One Pink Rule.** Pink fills exactly one action per view. The cat's own ears, cheeks and nose are pink because that is the cat, and the link underline uses pink as a hairline; neither counts as a second action.

**The Earned Gold Rule.** Gold appears only for a sustained slouch. Never for warnings, highlights, ratings or decoration.

**The Not By Colour Alone Rule.** Every posture or timer state also changes shape or words: the hold ring's paused track turns dashed with a pause glyph and "Paused" label; status dots fill or empty; the cat changes pose.

## Typography

**Display Font:** Baloo 2 (self-hosted variable 500–800, with ui-rounded, SF Pro Rounded, system-ui)
**Body Font:** Figtree (self-hosted variable 300–900, falling back to the system UI stack)

**Character:** A plump, rounded display face that reads like the cat sounds, paired with Figtree: friendly and geometric without being a second rounded face, with tabular figures, and self-hosted so the demo laptop renders what we designed.

### Hierarchy
- **Display** (800, clamp(3.25rem, 8.5vw, 6rem), 0.92, -0.02em): the landing hero headline only.
- **Headline** (800, 3rem to 3.75rem at sm, 0.95): landing section headings; app page titles step down to 700 at 2.25–3rem.
- **Title** (700, 1.25–1.5rem, tight): card titles, stretch names, status titles, capture prompts, step titles.
- **Numeral** (700, 4.5rem hold timer, 1.875rem countdown, tabular): every timer and count. Times inline in running text switch to Baloo too.
- **Body** (400, 17px / 1.0625rem, 1.55): running text, and what `text-base` means in this app; lead paragraphs at `text-lg` (19px) to 1.25rem, capped near 36rem. Sized to read from about a metre, over someone's shoulder at a demo table.
- **Label** (600, 0.875rem minimum for anything that carries meaning): chips, nav links, stat labels. Buttons are 1.0625rem (1.1875rem large); the camera privacy pill is 1rem. Sentence case. 0.75rem is for debug readouts only.

### Named Rules
**The One Face Rule.** Baloo 2 is the only display family; h1–h3 get it from the base layer. Don't add a second display face or set running paragraphs in it.

**The Big Numbers Rule.** Timers and counts are set large in Baloo 2 with tabular figures, so they don't jitter as they tick.

## Layout

Single column on mobile, splitting at lg (1024px) into two columns or a 3fr/2fr camera-and-coach grid. Content sits in a 7xl (80rem) container with 16px gutters, 32px from sm. Landing sections breathe at 80px vertical padding (96–112px at lg) and alternate full-bleed fields: sky, background, lilac, navy, sky. App screens use a 6xl container with 24px stacks. The moments people watch get one field each, with the cat at 9–13rem: the stretch-break start, the plan update and the session summary on sky, and the break call on butter (coach speech). Everything else in the app stays a calm white card. Camera steps (scan, settle) put the title and the main button beside the 4:3 frame from lg, so the button never sits below the fold. Inside cards: 20px by 16px padding (24px for the coach panel). The hero is a first-viewport composition: headline top-left, the stretching cat across the lower viewport, a navy band closing it. The work widget is fixed at 320 by 180px for Document Picture-in-Picture.

## Elevation & Depth

Flat by default. Depth comes from colour fields, 2px borders and the navy outline on the cat, not from shadows. Soft, offset, navy-tinted shadows (never zero-blur) appear on exactly two things: the primary action and elements floating over live video.

### Shadow Vocabulary
- **Action lift** (`box-shadow: 0 4px 12px -4px rgba(33,53,83,0.4)`): default pink Button.
- **Hero lift** (`box-shadow: 0 8px 20px -8px rgba(33,53,83,0.55)`): the landing scan CTA.
- **Over-video float** (`box-shadow: 0 8px 20px -8px rgba(18,50,80,0.6)`): the capture prompt bubble; the countdown ring uses `0 6px 16px -6px rgba(18,50,80,0.5)`.

### Named Rules
**The Flat Gouache Rule.** Cards and tiles rest flat with a border. A shadow means "press this" or "floating over the camera".

## Shapes

Round everywhere. Every action, chip, status pill, nav link and badge is a full pill. Cards, tiles, bubbles and the widget's inner panels use 1.5rem corners; camera frames and the privacy figure use 1.75rem; the landing's hold-ring showcase uses 2rem. Borders are 2px: navy on interactive, selected and highlighted elements, Rain Border on resting cards, dashed Steel Input on empty states. Camera frames carry a heavier 3px navy edge. The cat itself is drawn with 5px navy strokes over butter fills, and limbs are doubled strokes (navy under butter) so they read as outlined tubes.

## Components

### Buttons
Plump, outlined pills that press down a pixel.
- **Shape:** full pill, 2px border.
- **Primary:** pink fill, navy text and 2px navy border, action-lift shadow, 44px tall (36px sm, 52px lg). The landing hero CTA is 56px tall in Baloo 2 at 1.25rem bold.
- **Hover / Focus:** hover to Pink Pressed; active translates 1px down; focus shows a solid 3px `ink` ring with 2px offset (navy by day, chalk at night). Disabled at 55% opacity.
- **Outline:** white with a navy border, hover to sky. **Secondary:** mist fill, no border. **Ghost:** text only, hover to sky. **Link:** navy text with a 2px pink underline that turns navy on hover. Widget controls are 32px outline pills.

### Chips
- **Style:** sky (amount) or lilac (sides) pills, navy 0.875rem semibold, no border. The in-session side badge adds a 2px navy border and Baloo 2.

### Cards / Containers
- **Corner Style:** 1.5rem.
- **Background:** white on the app ground; butter for coach speech and insights.
- **Shadow Strategy:** none (see Flat Gouache Rule).
- **Border:** 2px Rain Border; 2px navy when selected or used as a showcase.
- **Internal Padding:** 20px by 16px; list rows divided by Rain Border hairlines.

### Inputs / Fields
- **Style:** selection is done with tiles, not form fields: native checkboxes hidden behind 1.5rem white tiles with a Baloo title, a hint and a round check.
- **Focus:** the solid 3px ink ring on the tile (has-focus-visible).
- **Selected:** butter fill, navy border, navy check circle with a butter tick. Disabled at 60%.

### Navigation
- 56px bar on the app ground with a Rain Border hairline; the small tall cat plus the app name in Baloo 2 as the home link. Links are semibold pills, Slate Ink at rest, navy on hover, sky pill when active. Signed out, the Sign in pill is outlined (card fill, ink border): sign-in is optional, so it never competes with the page's pink action. A round theme pill (sun, moon or monitor icon for the current choice) sits before the account pill and opens a Light / Dark / System menu; the landing header carries the same pill. Below md, a toggle opens a stacked list.

### Theme controls
- **Theme menu:** a 36px round pill on a card/60 ground with a hairline border, icon only (labelled "Theme: …" for screen readers), opening a radio menu that closes on select.
- **Appearance (Settings):** three labelled pills (Light, Dark, System) in a mist track; the selected pill is a butter tile with a navy border, like every other selection. Native radios, so arrow keys move the choice.
- The choice persists per browser (localStorage) and applies before first paint; the work widget follows it live.

### The Cat (signature)
One parametric SVG with poses for tall, slouch, rest, away and every stretch, mirrored for the user's right side. Pose changes ease over 600ms on transform, path and position; `showLandmarks` adds teal joint dots outlined in navy. It faces the user like a mirror. It appears in the nav, as the stretch illustration, as the "Like this" guide over the camera, in empty and loading states, and as the widget's status.

### Hold Ring
A 14px-stroke ring: sky track with a teal arc on a 19px ink edge while holding; dashed Steel Input track with a dimmed navy arc, pause glyph and "Paused" label when out of position; a teal check disc with "Done" on completion. Centre numerals in Baloo 2.

### Work Widget
320 by 180px. The whole ground changes with status: sky when good, gold when slouching, mist when away or paused, crossfading over 500ms. The cat, a Baloo status title with a fill-or-empty dot, one line of copy, and a white strip with the break countdown and two outline pills.

### Camera Stage
4:3 frame, 1.75rem corners, 3px navy edge, navy-deep behind the video. Overlays never mirror: a butter prompt bubble top-centre, a countdown ring bottom-right, a navy "Video stays on this laptop" pill bottom-left, and sky-washed full-frame messages for starting, blocked, failed and done.

## Do's and Don'ts

### Do:
- **Do** let the cat show state: change its pose before you add a badge or icon.
- **Do** keep pink for one action per view and put navy text on it.
- **Do** use teal for good posture, tracked joints and completed holds, and gold only for a sustained slouch.
- **Do** outline in navy (2px for UI, 3px for camera frames) and keep text navy or Slate Ink.
- **Do** set timers and counts in Baloo 2 with tabular figures.
- **Do** show the privacy line ("Your video never leaves this laptop") wherever the camera is on.
- **Do** end every animation on the cat sitting tall, and snap to it under reduced motion.

### Don't:
- **Don't** hard-code navy for text or outlines on the page; use `ink` so it turns to chalk at night.
- **Don't** dim, desaturate or swap the sticker colours in the night theme.
- **Don't** use pure black for text or outlines.
- **Don't** put gold on warnings, ratings or highlights.
- **Don't** add a second pink fill when a view already has its primary action.
- **Don't** use zero-blur offset shadows, or shadows on resting cards.
- **Don't** use stock photos or illustrated people for stretches; the cat models every pose.
- **Don't** signal a state with colour alone.
