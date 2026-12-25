@AGENTS.md

# Lango AI: rules for every change

Lango AI is used mostly on phones. A feature that makes the app slower, heavier or less reliable on a phone
is not done, however good it looks on a laptop.

## Permanent workflow (do not skip steps)

1. Implement the change on a feature branch. Never push to `master`, and never push, merge or deploy
   without the owner's approval.
2. Run the checks: `npx tsc --noEmit`, `npx expo lint`, `npm test`, `node scripts/check-i18n.cjs`.
3. Invoke the **mobile-performance-guardian** subagent (`.claude/agents/mobile-performance-guardian.md`)
   on the full diff.
4. Read its findings. Fix every BLOCKER and every confirmed SHOULD FIX. If you disagree with a finding,
   say why in the report instead of silently ignoring it.
5. Build the web app and run the regression and measurement scripts:
   - `npx expo export --clear --platform web --output-dir <dir>`
   - `node scripts/e2e/learning.cjs <dir>` (mocked AI, behaviour of the learning system)
   - `node scripts/e2e/layout.cjs <dir>` (320, 360 and 390 px wide, five languages)
   - `node scripts/e2e/car.cjs <dir>` (mocked AI and voices, a whole drive in car mode)
   - `node scripts/perf/measure.cjs <dir>` and compare with the budgets in `docs/MOBILE_PERFORMANCE.md`
6. Only then report the work as complete, with the numbers that were really measured and a plain list of
   what was not tested.

A hook in `.claude/settings.json` reminds you of step 3 the first time app or server code is edited in a
session. The hook is only a reminder; the workflow applies even if it does not fire.

## Rules that protect the phone

- No AI or network call on app start, on tab open, on scroll or on render. A call needs a tap.
- Cache what the AI returns (explanations, translations) and reuse it. Never ask twice for the same thing.
- Never translate or explain a whole list in advance. One sentence, when its icon is tapped.
- Recordings load only when their play button is pressed. Never preload a list of recordings.
- Recording starts only after a tap. Never record in the background or in secret.
- The one exception is the **Live Coach** (the owner's decision, 23 December 2026: it is the main idea of the
  app). It is off until the person turns it on with a tap, and off again after the app is closed or reloaded.
  While it is on it keeps listening and sends what it hears in short parts, so those calls need no further tap.
  A sign must stay on screen on every page while it is on, with a way to turn it off. Its sound is deleted once
  it is written down. Never turn it on by itself, never hide the sign, and never write that it listens where it
  does not (a web page cannot listen after it is closed; say "in the background" only for builds where that
  was tested on a real phone). Code: `src/components/LiveCoachAgent.tsx`, `src/lib/liveBuffer.ts`.
- The second exception is the **Santa call** (the owner's decision, 23 December 2026). After the person taps
  "Call Santa", the microphone opens by itself on their turn and closes after a long silence. It never opens
  while Santa is talking or while the app is not in front, the screen always shows that it is on, "End call" is
  always there, and nothing is sent when nothing was said. Keep it patient: it must not cut the person off.
  On an iPhone or iPad browser the microphone connection stays open for the length of the call (the owner's ask,
  24 December 2026: the call must keep going with nothing to press), because opening and closing it each turn cut
  Santa's voice off. It is muted at its source except on the person's turn, so he still never hears while he talks,
  the first screen says so, and it is disconnected when the app is left and when the call is over.
  Code: `src/components/SantaScreen.tsx`, `src/lib/turnEnd.ts`, `src/lib/callAudio.ts`. After any change to it, run
  `node scripts/e2e/santa-iphone.cjs <dir>`.
- The third exception is the **rehearsal call** (the owner's decision, 23 December 2026: a call must feel like
  a call, two people hearing each other). After the person taps "Call" on a rehearsal (or "Start the call"), it
  follows the same rules as the Santa call: the microphone opens by itself on their turn and closes after a long
  silence, never while the other person is talking or while the app is not in front; the screen always shows
  that it is on; "End call" and Mute are always there; nothing is sent when nothing was said. Opening the call's
  address without that tap starts nothing. The person on screen is a cartoon drawn from the learner's own
  description, labelled AI, never a picture or the voice of a real person. A text rehearsal stays tap to send.
  On an iPhone or iPad browser it keeps the microphone connected and muted between turns exactly as the Santa
  call does (`src/lib/callAudio.ts`), says so on its start screen, and disconnects it when the call ends.
  Code: `src/components/CallScreen.tsx`, `src/components/CallCharacter.tsx`, `src/lib/look.ts`, `src/lib/callStart.ts`.
- The fourth exception is **car mode** (the owner's ask, 24 December 2026: practise while driving, with nothing to
  press at the wheel). After the person taps "Start the drive", it follows the same rules as the two calls: the
  microphone opens by itself on their turn and closes after a silence, never while the coach is talking or a
  recording is played, and never while the app is not in front; the screen always shows that it is on; "End the
  drive" is always there; nothing is sent when nothing was said (a phone that reports no loudness cannot show
  that, so there a take of eight seconds is written down to find out). Opening its address starts nothing. It asks ten of
  the learner's own mistake cards at most and then ends by itself. After Start it never asks for a tap (the
  owner's ask, 25 December 2026: safety first, the person only talks): when it hears nothing it says the sentence
  once more, then leaves the card, and after two such cards in a row it says so and ends by itself; when an answer
  cannot be written down it says so and ends by itself. Leaving the app stops it at once and closes the
  microphone; back within two minutes it says so and goes on by itself, after longer it has ended. The answer is checked on the phone (`carJudge`), so no AI is asked
  during a drive: keep it that way, voice is the app's largest cost. Nothing is shown to read while driving. The
  coach's voice is labelled AI; the learner's own recording is only ever their own. Never write that it works with
  the phone locked or in the background: a web page cannot do that.
  Code: `src/components/CarScreen.tsx`, `src/lib/carScript.ts`. After any change to it, run
  `node scripts/e2e/car.cjs <dir>`.
- Do not loop over every session or the whole learning profile during render. Memoise, or update the
  stored profile when a session is saved (`src/lib/skills.ts`, `ingest`).
- While recording, do not update React state more than about 4 times a second. Use `Animated` values.
- Do not add a dependency without a measured reason. Check the bundle size against the budget.
- New stored fields must be optional so data saved by older versions still loads. Never delete user data.
- Two devices: joining their data must keep what both recorded (`mergeLearning` joins answers per target).
  Never let the copy "changed last" replace the other, and never stamp rebuilt history with the current time.
- Before a recording file is deleted, check that nothing else still plays it (a fix said in Paragraph Mastery
  is used by the paragraph's own before and after).
- Anything the learner said or wrote goes to the AI only after `ensureAiConsent`, including explanations and
  translations.
- A take that ends by itself (time limit, leaving the app) is handled like one ended with the stop button:
  wait for it with `take.next()`.

## Practice is done as cards (the owner's decision, 24 December 2026)

Every practice of a mistake follows the card in `src/components/MistakeCard.tsx`: the front shows what the learner
said with their own recording; a tap flips it to the right sentence (AI voice, labelled) and why; the learner says
it; what was heard is shown word by word; every try is listed under the one before; and before and after can be
heard one after the other. A new practice screen follows this pattern instead of inventing another one.

- Green and red words mean "this word was heard" or "was not", from the transcript. Never call it a pronunciation score.
- Saying the sentence back is saved as `via: 'repeat'`. On its own it never makes a target mastered.
- The card sends nothing until a tap: the flip, each play button and the mic.

## Rules that keep the product honest

- Never invent statistics, history, achievements or recordings. If there is no data, say so.
- Never present an AI voice as the learner's own voice. Label AI audio as AI.
- Never call something a pronunciation mistake from a transcript alone.
- A skill is mastered only by evidence over time (`statusOf` in `src/lib/skills.ts`), never by one correct
  answer and never because the learner tapped "I'm confident".
- Do not replace real AI with fixed answers in the app. Mocked answers belong only in tests, and tests that
  use them must say so.
- Do not log transcripts, recordings, sentences or names.
- Report only what was really run. "It compiles" is not "it works".

## Three different languages (do not mix them up)

- **App language** (`lang`): the language of buttons and menus.
- **Native language** (`profile.native`, read with `getNative()`): explanations, translations and practice
  sentences. Falls back to the app language for accounts that never chose one.
- **Language being learned** (`profile.target`): what the learner speaks and is corrected in.

## Where things are

- `src/lib/skills.ts`: the learning profile (grouping mistakes into targets, status, review dates). Pure and unit tested.
- `api/practice.js`: practice sentences, word help, answer checking, explanations.
- `src/app/(tabs)/learn.tsx`: the Practice tab. `src/app/(tabs)/practice.tsx` is the Record screen (its URL stays `/practice`).
- `src/app/skill.tsx`, `src/app/records.tsx`, `src/app/progress.tsx`: one target, the learning records, before and after.
- `docs/MOBILE_PERFORMANCE.md`: measured baseline, budgets, how to measure.
- `src/components/TourPopup.tsx`, `src/lib/tourCaptions.ts`, `public/lango-intro*`: the intro video shown once on first
  launch, with captions in the app language. `scripts/video/` is how the video is made. The video may only show
  what the app really does: recording starts with a tap and is never described as automatic or always listening.
