<p align="center">
  <a href="https://www.youtube.com/watch?v=7zm-PnHqSYU">
    <img src="docs/devpost/hunch-thumbnail.png" alt="Hunch: your posture coach, right in your browser" width="720">
  </a>
</p>

# Hunch

**Your posture coach, right in your browser.** Hunch is a free posture coach that notices when you slouch, nudges you gently, and talks you through your stretches with a voice coach. Your video never leaves your device.

- **Try it live:** https://hunch.app.space
- **Watch the pitch:** https://www.youtube.com/watch?v=7zm-PnHqSYU

## Why Hunch exists

According to recent studies, back and neck pain is found in 50–60% of people with desk jobs. While we're focused on work, we often forget to sit up, take breaks, and stretch.

We wanted a coach that works on any device, nudges you when you slouch, and gets you to actually stretch. Hunch is built for that: a posture coach you can open from any browser, with no app to install and no account needed.

## What it does

Hunch follows one loop: **notice the problem → fix it → keep the habit.**

1. **Posture scan.** Sit up tall, facing your screen, for about five seconds. That becomes your personal baseline. Tell Hunch where it aches, and Gemini builds a starter plan of stretches from our library, each with a one-line reason. Every judgement after that compares you with yourself.
2. **Work mode.** A small window floats over whatever you're working on and keeps watching your posture. It nudges you gently after sustained slouching and reminds you to take a stretch break. After about ten minutes, it retunes your plan to how you actually sat.
3. **Guided stretch session.** A voice coach (ElevenLabs) talks you through each stretch while an on-screen skeleton shows your form. The timer only counts down while you're really in position, and the coach corrects you when your form slips.

Work mode's floating window uses Document Picture-in-Picture, which needs a desktop Chromium browser. The rest works in the browser on phones and laptops with a camera.

## Privacy

Your video never leaves your browser. MediaPipe Pose runs on your device, and only numbers (posture metrics and summaries) reach the server. Gemini and ElevenLabs are called from the worker with our own keys, so no API key ever reaches the browser.

## How we built it

Hunch is React and Vite on the front end, with MediaPipe pose detection running in the browser. Gemini writes the stretch plan, the session intro and the session recap. ElevenLabs gives the voice. The app is hosted and run on [DeepSpace](https://docs.deep.space).

### How DeepSpace is used

- **Server.** The `/api/coach` routes run on DeepSpace's Cloudflare Worker (`src/server/`). They call Gemini and ElevenLabs, and the browser never calls either API directly.
- **Secrets.** Our Gemini and ElevenLabs keys live in DeepSpace's secrets store.
- **Auth.** Sign-in is optional, so anyone can try the whole loop, voice included. Signing in keeps your data across devices. The Gemini and ElevenLabs routes are rate-limited per IP for guests and per account for signed-in users, and two server-side flags can lock them down further (see [Protecting the API quotas](#protecting-the-api-quotas)).
- **Data.** Each user's baseline, stretch plan and session history are saved in DeepSpace collections. Server permissions let each user read and write only their own records. Only numbers are stored, never video.

## Try it

Open https://hunch.app.space in a desktop or mobile browser with a camera. No account is needed, though signing in keeps your data across devices. Two flags help you try it quickly:

- `?demo=1` shrinks every timer to seconds for a quick run through the loop.
- `?voice=browser` uses the browser's built-in voice instead of ElevenLabs.

`?debug=1` shows the skeleton and live posture readouts.

## Run it locally

Requirements: Node 22.15+, 24 or 26, npm 11.6+, and a [DeepSpace](https://docs.deep.space) account.

```sh
git clone https://github.com/StephanieLeung/hackcamp-2026.git
cd hackcamp-2026
npm install
npx deepspace auth login
npx deepspace dev start
```

Then open http://localhost:5173 in Chrome (work mode's floating window needs a Chromium browser).

Server secrets live in the DeepSpace secrets store, not in the repo:

```sh
npx deepspace secrets set GEMINI_API_KEY=... ELEVENLABS_API_KEY=... ELEVENLABS_VOICE_ID=...
```

`.dev.vars` is generated from that store when the dev server starts. Never commit it. A running dev server only picks up secret changes after a restart. Teammates need to be added as collaborators on the DeepSpace app to read its secrets.

No keys? The app still runs: the coach routes fall back to a built-in stretch plan and text, and the browser voice reads the intro and recap.

While testing, add `?voice=browser&demo=1` to the URL. It saves ElevenLabs characters and shrinks the timers to seconds.

To run your own copy, you need your own DeepSpace app. The `DEEPSPACE_APP_ID` in `wrangler.toml` belongs to the original deployment. See the [DeepSpace docs](https://docs.deep.space) for setup.

### Useful commands

| Command | What it does |
| --- | --- |
| `npm run validate` | Type-check and run the unit tests |
| `npm run lint` | ESLint |
| `npm run voice:generate` | Generate voice clips for new or changed lines (add `-- --dry-run` to preview the character cost) |
| `npm run build` | Production build |
| `npx deepspace deploy` | Deploy (from a clean, up-to-date `main` only) |

The vision debug page (`/debug`) and the UI preview (`/ui`) are for development. They're hidden from the navigation outside development but still reachable by URL.

### Project layout

- `src/vision/`: pose detection, posture metrics, slouch detection and stretch form checks
- `src/voice/`: voice lines and the audio player
- `src/workmode/`: the floating work-mode window, timers and notifications
- `src/pages/`: app routes (`(app)/` holds the dynamic pages, the top level holds the static landing page)
- `src/server/`: worker routes for Gemini and ElevenLabs, prompts, fallbacks and the stretch library

`CLAUDE.md` has the full project plan. `DESIGN.md` covers the visual system, and `PRODUCT.md` covers users and voice.

## Protecting the API quotas

Gemini and ElevenLabs run on our own keys, so two server-side flags can lock them down if someone tries to burn through the quota. Both are off unless set.

| Flag | When it's on |
| --- | --- |
| `GEMINI_REQUIRE_SIGN_IN` | Signed-out visitors get the built-in stretch plan instead of Gemini, but keep the ElevenLabs voice. Signed-in users still get both. |
| `AI_DISABLED` | Nobody gets Gemini or ElevenLabs: everyone gets the built-in plan, and the browser voice reads the intro and recap. Wins over `GEMINI_REQUIRE_SIGN_IN`. |

Only Gemini can cost money, and only if its Google project has billing on. ElevenLabs can't bill past our plan, so the worst case there is running out of monthly characters, after which everyone hears the browser voice until the quota resets.

The flags live in the DeepSpace secrets store next to the API keys, so nobody can flip them from the browser. The live app picks up a change only on the next deploy, and deploy ships your current checkout, so update `main` first:

```sh
git checkout main && git pull

# Turn a flag on (AI_DISABLED=1 switches the AI off completely)
npx deepspace secrets set GEMINI_REQUIRE_SIGN_IN=1
npx deepspace deploy

# Turn it off again
npx deepspace secrets set GEMINI_REQUIRE_SIGN_IN=0
npx deepspace deploy

# Check a flag's current value
npx deepspace secrets get GEMINI_REQUIRE_SIGN_IN --plain
```

Local dev reads the same store, so a flag also applies to `npx deepspace dev start` after a restart. To try one locally without touching the live app, copy the store into a separate config:

```sh
npx deepspace secrets configs create dev --copy-from=prd
npx deepspace secrets set AI_DISABLED=1 --config=dev
npx deepspace dev start --secrets-config=dev
```

Rate limits are always on, whatever the flags say (`src/server/rate-limit.ts`). The Gemini routes (plan, intro and recap) share 30 calls an hour per guest IP and 30 per account, about 7 full loops. Voice (`/tts`) has its own 30 an hour per guest IP and 30 per account, about 15 sessions. Restarting or redeploying the worker resets the counts. Over a limit, the app quietly falls back to the built-in text or the browser voice.

## Status

Hunch is a hackathon prototype. It isn't a medical device, and it doesn't diagnose anything. It's not a substitute for advice from a physiotherapist or doctor.
