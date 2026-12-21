# Phase 1: connected redesign (branch `feature/phase1-connected-redesign`)

What changed, how it connects, and what is left. Built on `master` (V3, c9df5ad). Nothing was deployed.

## One learning loop, one profile

No new store. Everything reads the existing saved data in `src/lib/store.tsx`:
`sessions` (recordings, transcripts, analysis), `learning` (recurring mistakes, practice answers, mastery,
`src/lib/skills.ts`) and `profile` (choices, now also photo, playback speed and notification choices).

```
Record ─▶ transcribe + analyze (existing API and provider fallback) ─▶ addSession ─▶ ingest() updates learning
   ▲                                                                                         │
   │                                                                     Home (src/lib/home.ts), Practice (board),
   └──── recommendation / "Practice" on a top area ◀──── practice answers (recordSkill) ◀── Sessions, Daily report,
                                                                                            notifications
```

## Screens

| Screen | Change |
| --- | --- |
| Navigation | Opens on Record. Five tabs: Record, Home, Practice, Sessions, Talk, in a floating bar with animated selection; Record is a filled brand button. Profile is reached from the avatar on Home and Record (`/profile` still works). |
| Record | One-line language and conversation type (tap Change), a recording stage with status (Ready, Recording, Analyzing), the mic, the timer and a live waveform, then ideas, other options and recent speaking. No fetch when it opens. |
| Home | Avatar, first name and greeting; Today's Win (real data only, a welcome when there is none); Monday to Sunday chart, tap a day for its numbers, corrections and practice; weekly report preview; top 2 or 3 areas with trend (improving, needs attention, steady, new) and a Practice button that opens that exact target; biggest improvement; one recommendation; the existing plan, records, library and recent sessions. |
| Sessions | "Audio" marker on sessions with a recording. The analysis page adds "Your recording": play the whole take, play sentence by sentence (from the transcription's sentence times), and a speed control (0.5x, 0.75x, 1x, 1.25x) saved on the profile and used for every recording. Pitch is kept natural (`'high'` pitch correction on phones, `preservesPitch` on the web). |
| Daily report | New `/daily`: one day of words, speaking time, sessions, fillers, what was practiced right, the corrections. |
| Notifications | New `/notifications`, see `docs/NOTIFICATIONS.md`. |
| Profile | Back button, photo (web), Notifications row. |

Design tokens added in `src/lib/theme.ts`: spacing scale, type scale, motion durations, `radius.pill`,
`shadowLg`. Shared components: `Avatar`, `FadeIn`, `Waveform`, `TabBar`, `SpeedControl`.

## What was already there and kept

Recording has had no fixed time limit since before this branch: a take ends by itself only near the upload
size (about 12 minutes on the web, 6 minutes on phones, `src/lib/recordingLimit.ts`). Background recording on
phones needs a build with the recording service and the screen says so. Practice, Spot your mistake (exercise),
Learning Loop, Paragraph Mastery, the Mistake Journey statuses, records, weekly report, Talk, Linq and sync were
not rebuilt; Home and notifications now link straight into them.

## Not done in Phase 1

- Profile photo on phones (needs an image picker module: a new dependency, so left for approval).
- A separate "My Words" vocabulary screen: vocabulary targets live in the learning profile and appear in
  Practice and records, but there is no dedicated list with search and filters yet.
- Mistake Journey shows the existing four statuses (discovered, learning, improving, mastered), not five stages.
- Real-Life Missions, advanced intelligence, before-and-after listening across months (future phases).
- Azure: research only, `docs/research/AZURE_VOICE.md`.
