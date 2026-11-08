# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

**Design priority: hackathon judges first.** The UI is optimized for a stranger's first two minutes: they sit down at our laptop, calibrate, get a plan, see a nudge fire, and do one guided stretch. Every screen must make sense with no explanation from us.

The people the product serves are those with desk jobs who get back and neck pain from sitting at a computer all day. They use it while working: a small widget stays on screen, and every 45 to 60 minutes it calls a stretch break. The judges' demo is a compressed run of that same flow (`?demo=1`).

## Product Purpose

A free posture coach that runs in Chrome. The loop is **notice the problem → fix it → keep the habit**:

1. **Posture scan (onboarding).** A front-view capture (5s sitting upright, then about 30s sitting naturally) and an optional side-view capture (forward head posture, measured as the craniovertebral angle). The user also picks where they feel discomfort. Gemini turns this into a plan of 4 to 5 stretches, each with a one-line reason.
2. **Work mode.** An always-on-top floating widget (Document Picture-in-Picture) watches posture. It nudges gently after sustained slouching and reminds the user to take a stretch break.
3. **Guided stretch session.** A voice coach talks the user through the plan while an on-screen skeleton shows their form. The hold timer only counts down while they are in the correct position, and a voice correction plays when their form is off.

Success: in the demo, a judge sees their own posture measured, gets a plan that clearly fits them, and watches the timer pause and resume as they break and fix their form.

## Positioning

- **The video never leaves the browser.** Pose detection runs on the device. Only numbers (metrics, scores, summaries) go to the server.
- **It checks form and doesn't just play a video.** The stretch timer counts only while the user is actually holding the stretch.
- **Measured against you.** Every judgement compares the user to their own upright baseline, never to a generic ideal.

## Operating Context

- Desktop Chrome or another Chromium browser, on a laptop or desk webcam that sees the upper body. Picture-in-Picture is Chromium-only.
- The user sits facing the screen. The side scan has them turn their chair 90° for a few seconds.
- Work mode runs alongside other apps. The widget is small, and nudges have to be noticeable without being disruptive.
- The demo runs on our own signed-in laptop. Venue lighting and Wi-Fi may be poor, so the models and audio are self-hosted.

## Capabilities and Constraints

- The user signs in through DeepSpace. Paid AI routes (Gemini, ElevenLabs) require auth.
- The camera is mandatory for the scan, work mode and sessions. A denied or missing camera is a real state the UI has to handle.
- Real-time feedback is rule-based and plays pre-generated audio. Gemini writes only the plan, the session intro and the session summary.
- Stretches come from a fixed library: `neck_tilt`, `side_reach`, `chest_opener`, `cross_body`, `shoulder_shrug`.
- Absolute side-view angles are rough figures and are never presented as a diagnosis. The product is not a medical device.
- Timers shrink in `?demo=1`. `?debug=1` shows the skeleton and metrics.
- **Open decision:** the product name. "Posture Coach" is a working name.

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
