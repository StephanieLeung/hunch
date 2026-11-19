# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Design priority: hackathon judges first.** We demo live and in person to a panel of judges. The UI is optimized for their first two minutes: someone sits down at our laptop (a teammate or a volunteer judge; not decided yet), takes a five-second scan, gets a starter plan, sees a nudge fire, watches the plan update from how they actually sat, and does one guided stretch. Every screen must make sense with no explanation from us.

The people the product serves are those with desk jobs who get back and neck pain from sitting at a computer all day. They use it while working: a small widget stays on screen, and every 45 to 60 minutes it calls a stretch break. The judges' demo is a compressed run of that same flow (`?demo=1`).

## Product Purpose

Hunch is a free posture coach that runs in Chrome. The loop is **notice the problem → fix it → keep the habit**:

1. **Posture scan (onboarding).** The user sits up straight, facing the screen, for about five seconds: that is their own upright baseline. They also pick where they feel discomfort (neck, shoulders, upper back, wrists). Gemini turns the areas into a **starter plan** of 3 or 4 stretches, each with a one-line reason. There is no "sit naturally" capture: posing felt unnatural, and real work is a better measure. The side-view scan is cut.
2. **Work mode.** An always-on-top floating widget (Document Picture-in-Picture) watches posture while the user works. It nudges gently after sustained slouching and reminds them to take a stretch break. It also measures how they really sit against their baseline, and after about 10 minutes of tracked work it rebuilds the starter plan into a **personalized plan**, once per scan. When work mode stops, a report shows which posture habits slipped (as a share of the time) and how the plan changed.
3. **Guided stretch session.** A voice coach talks the user through the plan while an on-screen skeleton shows their form. The hold timer only counts down while they are in the correct position, and a voice correction plays when their form is off.

Success: in the demo, a judge sees two moments, equally important. First, the plan updates from how they actually sat while working, and they can see what changed and why. Second, the hold timer pauses when they break form and resumes when they fix it.

## Positioning

- **The video never leaves the browser.** Pose detection runs on the device. Only numbers (metrics, scores, summaries) go to the server.
- **It checks form and doesn't just play a video.** The stretch timer counts only while the user is actually holding the stretch.
- **Measured against you.** Every judgement compares the user to their own upright baseline, never to a generic ideal.

## Operating Context

- Desktop Chrome or another Chromium browser, on a laptop or desk webcam that sees the upper body. Picture-in-Picture is Chromium-only.
- The user sits facing the screen throughout.
- Work mode runs alongside other apps. The widget is small, and nudges have to be noticeable without being disruptive.
- The demo runs on our own signed-in laptop, and the panel gathers around its own screen (no projector). Venue lighting and Wi-Fi may be poor, so the models and audio are self-hosted.

## Capabilities and Constraints

- Sign-in (DeepSpace) is optional. A guest's scan, plan and sessions stay in their browser and move into the account when they sign in. The Gemini and ElevenLabs routes serve guests within a per-IP limit (and signed-in users within a per-account one). A server flag (`GEMINI_REQUIRE_SIGN_IN`) can restrict Gemini to signed-in users; guests then get the built-in plan but keep the ElevenLabs voice.
- The camera is mandatory for the scan, work mode and sessions. A denied or missing camera is a real state the UI has to handle.
- Real-time feedback is rule-based and plays pre-generated audio. Gemini writes only the plan, the session intro and the session summary.
- Stretches come from a fixed library of nine (`src/server/stretch-library.ts`). `cross_body` is switched off, so plans use the other eight: neck tilt, neck rotation, side reach, chest opener, shoulder shrugs, prayer wrist, upper-back round and overhead triceps.
- Posture numbers are rough and relative to the user's own baseline. They are never presented as a diagnosis. The product is not a medical device.
- The plan is written twice per scan: the starter plan from the discomfort areas, then the personalized plan from work mode's posture numbers.
- Demo mode shrinks every timer to seconds (stretch break 15s, plan rebuild 10s). It is a switch in Settings, remembered per browser; `?demo` in the URL overrides it. `?debug=1` shows the skeleton and metrics.
- The work-mode widget shows the cat by default. A camera toggle, remembered per browser, shows the live (on-device) camera with slouch detection instead.
- **Name:** Hunch.

## Brand Commitments

- **Voice** (taken from the committed `src/voice/voice-lines.json`): warm, short, plain-spoken imperatives, like a kind physio. It encourages and never scolds. Examples: "Quick posture check. Sit up tall and let your shoulders drop." / "Nice, that's it. Keep holding." On-screen copy should sound the same.
- **Privacy:** the closing line of the pitch is that your video never left the browser. The UI should make it visible and believable.

## Evidence on Hand

- Pre-generated ElevenLabs voice lines in `public/audio/*.mp3` (on `main`).
- No testimonials, user numbers, clinical studies or accuracy figures exist. Don't make them up. "Affects almost everyone with an office job" is the pitch's framing, not a cited statistic.

## Product Principles

1. **Gentle over naggy.** Act only on sustained conditions, with cooldowns between nudges. Tone and timing should never feel like a scolding.
2. **Show, then explain.** The live skeleton and the user's own numbers make the case. A reason comes with every recommendation.
3. **Private by construction.** Make privacy visible, and never add a feature that needs video to leave the device.
4. **Legible in two minutes.** A stranger can complete the core loop on the first try without coaching from us.
5. **Honest measurement.** Compare the user to their own baseline, use relative numbers, and make no medical claims.
