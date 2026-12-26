# Mobile performance: baseline, budgets and how to measure

Lango AI is used mostly on phones. This file is the reference the **Mobile Performance Guardian**
(`.claude/agents/mobile-performance-guardian.md`) checks every change against.

Every number here was measured, with the command shown. Nothing is estimated. When you re-measure, replace
the numbers and the date; do not edit a number by hand.

## How the numbers are measured

```bash
npx expo export --clear --platform web --output-dir /tmp/lango-web
node scripts/perf/measure.cjs /tmp/lango-web 5
```

`scripts/perf/measure.cjs` drives the built web app in headless Chromium with a phone profile:

- 390 x 844 screen, touch, **CPU slowed 4 times**, network about 6 Mbps with 150 ms delay
- an account with **40 saved sessions**, each with 4 corrections and one better word, varied the way real
  history is (about 60 learning targets). `SESSIONS=300 node scripts/perf/measure.cjs ...` measures a long
  history; the budgets below are for the 40 session account
- the server is mocked and answers `transcribe` and `analyze` after 300 ms each, so the numbers are the
  app's own cost, not the AI provider's speed
- memory is read after asking the browser to clean up unused memory first, so the number is what the app
  really keeps, not rubbish waiting to be collected
- 5 runs, the median is reported

What this is **not**: it is not a real iPhone and it is not Safari. Chromium with a slowed CPU is a fair
stand-in for a mid-range Android phone. Safari on iPhone has to be checked by hand on a real device before a
release (see "Not covered" below).

## Baseline

<!-- measured:start -->
Measured on 21 December 2026 (the `feature/ux-transformation` column later the same day, same method), in a Linux container (not a phone), with Chrome 4x CPU slowdown, 3 runs each, median.
`master` is c9df5ad. "This branch" is `feature/phase1-connected-redesign` (Phase 1: Record first, new Home,
notifications).

| What | `master` (c9df5ad) | This branch | `feature/ux-transformation` |
| --- | --- | --- | --- |
| JavaScript bundle | 2,360,584 bytes | 2,446,627 bytes | 2,354,227 bytes on start (+3 language chunks) |
| JavaScript bundle, gzip | 659,384 bytes | 683,960 bytes | 650,261 bytes on start |
| Cold load to a usable first screen | 3,156 ms | 3,321 ms | 3,088 ms |
| Script time during load | 836 ms | 920 ms | 776 ms |
| Script time while idle for 6 s | 0 ms | 0 ms | 0 ms |
| Memory held after load | 10 MB | 10.3 MB | 9.3 MB |
| Tabs in the tab bar | 6 | 5 | 4 |
| Switching tabs (mean) | 211 ms | 276 ms | 200 ms |
| Opening the Practice tab | 144 ms | 178 ms | 161 ms |
| Script time opening Practice | 66 ms | 57 ms | 63 ms |
| Long tasks opening Practice | 0 | 0 | 0 |
| Server calls opening Practice | 0 | 0 | 0 |
| Recordings loaded opening Practice | 0 | 0 | 0 |
| Opening Learning records | 254 ms | 330 ms | 220 ms |
| Server calls opening Learning records | 0 | 0 | 0 |
| Script time during 10 s of recording | 331 ms | 572 ms | 546 ms |
| Long tasks during recording | 0 | 0 | 0 |
| Stop to results (600 ms is mocked server time) | 1,056 ms | 1,157 ms | 1,229 ms |
| Memory held after record and results | 15.4 MB | 15.3 MB | 15.1 MB |
| Page errors | 0 | 0 | 0 |

The gzip bundle is 683,960 bytes: under 680 KiB (696,320 bytes) but over 680,000 bytes. Most of the growth
is the translated text of the new screens in five languages. Recording script time rose with the live
waveform (16 bars following the loudness on the web, no shimmer there), still under the 650 ms budget.

`feature/ux-transformation` (Santa onboarding, three-page intro, Home first, four tabs): French, Spanish and
German text is now a separate chunk of about 30 KB gzip each (30,450 / 29,710 / 30,511 bytes), fetched only
by someone using that language. English and Arabic download 650,261 bytes on start; French, Spanish or German
download that plus one chunk, 680,772 bytes at most: under 680 KiB (696,320 bytes), 772 bytes over 680,000. Without the split this
branch measured 738,063 bytes gzip, over budget, mostly the translations of the new screens.
Re-measured the same day after the cinematic Santa farewell and the four-page intro were added (3 runs): the
Santa screen and the intro are now separate chunks loaded only when those screens open (13,804 and 18,268
bytes gzip). Start bundle 630,512 bytes gzip; with the largest language chunk 661,623. Cold load 3,150 ms,
tab switch 229 ms, Practice 174 ms, Learning records 271 ms, 10 s of recording 476 ms script, stop to
results 1,061 ms, 0 server calls on open, 0 page errors. The table above is the earlier run of this branch.
The farewell scene itself (12 s, about 50 moving views) has no measurement in `measure.cjs` yet; on the web
it animates from JavaScript and should be watched on a real mid-range phone.

The UX transformation as released (23 December 2026). `measure.cjs`, 3 runs, the new build and the then
live build (5ee867c) measured back to back on the same machine. New / live: start bundle 627,658 / 633,474
bytes gzip (budget 680,000), load 3,731 / 3,590 ms, script while idle 18 / 0 ms in 6 s (budget 20; Home now
slides one line every 4 s), tab switch 282 / 289 ms, Practice 270 / 161 ms (103 / 69 ms script), Records
292 / 256 ms, stop to results 1,291 / 1,337 ms, heap 14.7 / 14.8 MB, 0 long tasks while recording and 0 page
errors in both. The 10 s recording used 755 / 770 ms of script against a budget of 650 ms: not shown to be
slower than the live build, and not met on this machine by either. Not measured: a real phone or Safari.
Create your own scenario (23 December 2026, branch `claude/project-thread-5xcul3`). `measure.cjs`, 3 runs,
this branch only (master was not measured next to it): start bundle 632,874 bytes gzip (budget 680,000), with
the largest language chunk (48,658) 681,532, load 3,241 ms, script while idle 14 ms in 6 s, tab switch 197 ms,
Practice 159 ms with 0 server calls and 0 long tasks, Learning records 229 ms, 10 s of recording 480 ms script,
stop to results 1,125 ms, 0 page errors. The scenario chat is its own chunk, loaded when it opens.
Re-measured after the call or chat choice was added to it (3 runs): start bundle 632,869 bytes gzip, with the
largest language chunk (48,815) 681,684, load 3,202 ms, tab switch 204 ms, Practice 178 ms, Learning records
235 ms, 10 s of recording 483 ms script, stop to results 1,116 ms, 0 server calls on open, 0 page errors.

The premium Practice page, files, call or text and the rehearsal report (24 December 2026, the same branch with
master of that day merged in, which brought voice recognition). `measure.cjs`, 3 runs, alone on the machine:
start bundle 638,040 bytes gzip (budget 680,000), with the largest language chunk (51,656) 689,696, load
3,569 ms, script while idle 13 ms in 6 s, tab switch 272 ms, Practice 178 ms (54 ms script) with 0 server calls
and 0 long tasks, Learning records 274 ms, 10 s of recording 686 ms of script (budget 650: over; this change
does not touch recording, and master was not measured next to it), stop to results 1,360 ms, 0 page errors.

Measured back to back the same night, master (93982eb, live) then this branch, 3 runs each: 10 s of recording
794 / 792 ms of script (budget 650), so the recording cost over budget is already on the live site and is not
from this branch. Master / branch: start bundle 634,379 / 638,040 bytes gzip, load 3,817 / 3,942 ms, script
while idle 23 / 25 ms in 6 s (budget 20), tab switch 319 / 292 ms, Practice 226 / 210 ms, Learning records
296 / 258 ms, stop to results 1,481 / 1,183 ms. The machine read slower in this pair than an hour earlier.

Rehearsal as a hands-free call with a cartoon person (24 December 2026, `scripts/perf/measure.cjs`, 3 runs,
this branch only): start bundle 642,663 bytes gzip (budget 680,000; 638,040 before this change, the growth is
the report shared with text rehearsals and the call's entry in the Talk tab). The call screen (8,153 bytes
gzip) and the drawing (7,303) are files of their own, fetched when opened. A first build shared the drawing
between two lazy screens and Metro moved it into a file loaded at start (651,090); it is now fetched with one
dynamic import (`useFace`). Load 3,737 ms, script while idle 17 ms in 6 s, tab switch 293 ms, Practice 212 ms
with 0 server calls, 10 s of recording 757 ms of script (budget 650: over, as on master). The call itself has no
scenario in the script: its cost on a phone (breathing and mouth animation while the microphone is on, a long
call's memory) was not measured.

Rehearsal call with the iPhone browser fix of the Santa call (24 December 2026, after merging master with
`src/lib/callAudio.ts`; 3 runs, this branch only, master not measured next to it): start bundle 644,916 bytes
gzip (budget 680,000), load 4,310 ms, script while idle 32 ms in 6 s (budget 20: over in this run; 17 ms before
the merge, so it was not shown to come from this branch), 10 s of recording not re-read. `scripts/e2e/call-iphone.cjs`
passes its 9 rule sets and `santa-iphone.cjs` passes: both are Chromium with an iPhone's sound rules written on
top, not a real iPhone.

Idle script, master next to this branch (24 December 2026, same machine, turn by turn, 3 runs each time):
master `PR 19` 34 and 30 ms in 6 s, this branch 32 and 32 ms (budget 20). The branch adds nothing to it. The
machine was slower in these runs than in earlier ones (10 s of recording 1,130 to 1,385 ms on both, 757 before),
so whether master itself is over the budget on a phone was not shown.

<!-- measured:end -->

### A long history: 300 saved sessions

The budgets are set on the 40 session account. This table is there to catch anything that grows with history.

<!-- scale:start -->
Measured on 20 December 2026 with `SESSIONS=300`, 3 runs each, median. The first open includes building the
learning profile from all 300 sessions once.

| What | Production (`master`, 556e126) | This branch |
| --- | --- | --- |
| Cold load to a usable Home screen | 3,094 ms | 3,123 ms |
| Script time during load | 751 ms | 993 ms |
| Memory held on Home | 10.4 MB | 10.8 MB |
| Switching tabs (mean) | 221 ms | 183 ms |
| Opening the Practice tab | not in this build | 252 ms |
| Script time opening Practice | not in this build | 157 ms |
| Long tasks opening Practice | not in this build | 2 |
| Opening Learning records | not in this build | 291 ms |
| Server calls opening Practice / records | not in this build | 0 |
| Script time during 10 s of recording | 369 ms | 383 ms |
| Stop to results | 1,076 ms | 1,221 ms |
| Memory held after record and results | 15.4 MB | 16.1 MB |
| Page errors | 0 | 0 |
<!-- scale:end -->

## Budgets

A change fails review if it pushes any of these over the limit on the measurement above.

| What | Budget | Why |
| --- | --- | --- |
| JavaScript bundle, gzip | 680 KB | Every extra KB is downloaded and parsed on a phone before anything shows |
| Cold load to a usable Home screen | 3,800 ms | Slower than this feels broken on mobile data |
| Script time while sitting idle for 6 s | 20 ms | Anything ticking in the background drains the battery |
| Switching tabs (mean) | 350 ms | Tabs must feel instant |
| Opening the Practice tab | 400 ms, script 200 ms | It only reads saved text |
| Server calls when opening Practice or Learning records | 0 | Nothing is generated until the learner taps |
| Recordings loaded when opening Practice or Learning records | 0 | Audio loads when Play is pressed |
| Opening Learning records | 450 ms | Text only |
| Script time during 10 s of recording | 650 ms | The screen must stay cheap while the mic is on |
| Long tasks (over 50 ms) during recording | 0 | A long task is a visible stutter |
| Stop to results (includes 600 ms of mocked server time) | 1,400 ms | The app's own share must stay small |
| Memory held after record and results | 30 MB | Older phones close tabs that grow |

Request budgets, checked by `scripts/e2e/learning.cjs`:

| Action | Server calls allowed |
| --- | --- |
| Open a Paragraph Mastery page | 0 for explanations or translations |
| Tap the lightbulb on a sentence | 0 when the analysis already explained it in the native language, otherwise 1, then 0 forever (saved) |
| Tap the languages icon on a sentence | 1 the first time, then 0 forever (saved) |
| Open a practice target | at most 1 (explanation, saved afterwards), no exercise |
| Tap "Give me a sentence", "Change sentence", "Make it easier", "Change topic" | 1 each, only on the tap |
| Tap a word | 1 |
| Check an answer | 1 (plus 1 transcription when spoken) |

## Rules behind the budgets

1. No AI or network call on start, on tab open, on scroll or on render.
2. What the AI returns is saved and reused: explanations and translations are stored with the sentence or
   the target, never asked for twice.
3. Never translate or explain a list in advance.
4. Recordings are opened only when Play is pressed, one at a time, and released when the screen closes.
5. The learning profile is updated when a session is saved (`ingest` in `src/lib/skills.ts`). Screens read
   it; they do not recompute it. The only full rebuild is once, for an account saved by an older version.
6. While recording, React state changes at most a few times a second. Meters use `Animated` values.
7. Lists are capped: a target keeps its latest examples and attempts, not all of them.
8. Animations are one `Animated` value each and stop when their screen closes.

## The other checks

```bash
npx tsc --noEmit && npx expo lint && npm test && node scripts/check-i18n.cjs
node scripts/e2e/learning.cjs /tmp/lango-web     # behaviour of the learning system, AI mocked
node scripts/e2e/layout.cjs /tmp/lango-web       # 320, 360, 390 px wide in en, ar, fr, es, de
```

3D Santa (same branch, later on 21 December 2026): on the web Santa is drawn with three.js. That code is a
separate file of 204 KB gzip (`world`), fetched only after the Santa screen is on show and the browser is idle;
his place is empty for that moment, and the drawn (2D) Santa is used only when a device has no WebGL. The start bundle is
unchanged (631,583 gzip). A new user does meet Santa on first launch, so start bundle plus that file is
836 KB: over the 680 KB figure if the two are added, which is the owner's call (the budget was written for the
start bundle). Measured with the 3D code in the build: load 3,100 ms, tab switch 164 ms, Practice 143 ms
(51 ms script), Records 215 ms, 10 s recording 327 ms script, 0 long tasks, stop to results 1,079 ms, heap
15.1 MB, 0 calls on open. The 3D scene itself was only run on software rendering in the container (about 50
frames a second at 390 x 844 with a pixel ratio of 1); its speed on a real phone GPU is **not measured**.
On start it stalls once for shader preparation (the review measured long tasks of 0.3 to 1.2 s on software
rendering). It draws at no more than 1.5 device pixels per point and drops to 1 after about 40 slow frames.

Santa finale (22 December 2026): the goodbye scene grew (large sleigh, six reindeer, letters and a stream of
light, about 22 s). The 3D file is now 207 KB gzip; the start bundle is unchanged (631,612). The review counted
roughly 400 draw calls in that scene, which is heavy for a phone and **not measured on a real GPU**; the parts
are not merged yet. On this day the test machine itself ran slower: the commit before this change and this
change measured the same (10 s recording 787 and 819 ms script, stop to results 1,271 and 1,368 ms, tab switch
352 and 324 ms), so those figures say nothing new about the app.

Purchased Santa model and the call (22 December 2026): the Santa screen can show a rigged character model
(a GLB of 2,596,740 bytes, 2.2 MB gzip: 101 bones, 12 face shapes, WebP textures, meshopt) in place of the
Santa built from code. The file is a paid asset and is not in the repository; it was first fetched only when the app
was built with `EXPO_PUBLIC_SANTA_MODEL_URL` (see the next entry for how it is served now), only on the Santa screen, after the 3D code, and the download is
cancelled when the screen is left or after 7 s (the code-built Santa is shown then). The loader for it is part
of the lazy 3D chunk, which grew from 207,426 to 236,321 bytes gzip; it must stay in that chunk (a separate
chunk made the bundler move three.js into the start code: 826,575 bytes, caught by the measurement). Start
bundle: 632,152 bytes gzip (budget 680,000). On the same machine, which was slow that day, the commit before
measured load 3,648 ms, tab switch 340 ms, 10 s recording script 860 ms, stop to results 1,448 ms; this change
measured 3,912 ms, 368 ms, 870 ms and 1,464 ms. The start code differs by 403 bytes, so the difference is
taken as run-to-run noise, but it was not proven on a quiet machine. Not measured: frame time and memory with
the model on a real phone GPU (the test machine draws 3D in software, about 12 frames a second).
The Santa conversation is a call: one tap starts it, and the microphone then opens by itself after each of
Santa's turns and closes after a pause of 1.4 s (loudness is read four times a second into plain variables,
no React state). It is always shown ("MICROPHONE ON"), never opens while the app is in the background, and is
turned off after 20 s without a voice. This is an exception, asked for by the owner, to "recording starts
only after a tap"; it applies to the Santa call only.

Weekly rings, centre Record button, consents and the model from the app's own server (22 December 2026, later):
measured on the web build with `scripts/perf/measure.cjs`, 3 runs. Start bundle 657,950 bytes gzip (budget
680,000; 25,798 more than before, mostly about 160 new texts in five languages, the weekly rings and the
consent screens). Load 3,402 ms, script while idle 2 ms in 6 s, tab switch 344 ms, Practice opens in 210 ms
(68 ms script, no long task, no API call), Records 382 ms, stop to results 1,320 ms, heap 15.4 MB after a
recording, no page errors. The 10 s recording used 742 ms of script against a budget of 650 ms; the commit
before this work measured 860 ms on this same machine, so the machine is counted as slow and the budget is not
shown to be broken, but it is not shown to be met either. The 3D chunk is 236,801 bytes gzip.
The purchased model is now asked for on every opening of the Santa screen (it is shown once, on first launch),
from `api/health.js` (`?asset=santa`, code in `api/_lib/santaModelRoute.js`; a thirteenth file in `api/` made the
deployment fail, the hosting plan allows twelve functions), which keeps it in the key-value store. Until the owner has uploaded it the answer
is a small 404 after one tiny store read, and the code-built Santa is shown. Time until Santa is on show,
opening `/santa` cold on the throttled profile (CPU 4 times slower, 150 ms latency, 6.4 Mbit/s, 3 runs, 3D
drawn in software): his greeting text at 5.4 to 5.7 s in both cases; Santa himself at 9.8 s without the model
and 13.9 to 14.6 s with it, so the 2.6 MB file costs a new user about 4.5 s and 2.6 MB of data, once. A server
that does not answer is given 7 s; once it has started sending the file the download may take up to 25 s in
all before the code-built Santa is shown instead. The Record button's halo runs three times when a tab opens
and then rests (CSS in browsers, the native driver on phones). The owner's set-up page (`/santa-check`) is a
lazy chunk. Not measured: any of this on a real phone, on Safari, in the phone apps, or against the live store.

Fast replies, snowfall and hands-free turns (22 December 2026, later still): Santa's answers in the call are
voiced by the fast voice model (mood `reply`, same voice); the expressive model, which the server gives up to
13 s per line, is kept for what is fetched ahead (welcome, the bag, the goodbye). The pause that ends an
answer is 1.4 s, the microphone waits 20 s for a voice, and a take with nothing in it reopens the microphone
by itself, twice at most and never after a take that ran to the 60 s limit. The snowfall behind him is 340
points in one draw call, moved in the vertex shader from one number per frame (the old loop over 110 points
on the processor is gone); with reduced motion it stands still and the large near flakes are hidden.
Measured (`measure.cjs`, 3 runs): start bundle 658,020 bytes gzip (70 more), 3D chunk 237,681. The timings of
that run were slower than the run a few hours earlier on almost the same start code: load 3,870 ms, tab
switch 417 ms, Records 459 ms, recording script 904 ms, stop to results 1,480 ms, against 3,402, 344, 382,
742 and 1,320. Four of them are over budget in this run. The start code differs by 70 bytes and the changes
are inside the Santa screen and the 3D chunk, which these timings never load, so this is read as the test
machine being slow, as on the morning of the same day; it is not proven. The same build measured again
right after: load 3,364 ms, tab switch 379 ms, Records 326 ms, recording script 762 ms, stop to results
1,398 ms. Tab switch (budget 350 ms) was 344, 417 and 379 ms in the three runs of this day with five tabs, and
324 to 368 ms with four tabs before: it is at the edge of its budget and should be measured on a real phone. A hands-free run (fake microphone
playing 3 s of sound and 5.5 s of silence, AI mocked, so server time is not in these numbers): all four
answers ended by themselves and every turn opened by itself, with no tap between Santa's first question and
his goodbye. Not measured: the real voice and AI latency, which need the deployed server (the owner's set-up
page shows the seconds the server needs for each voice model).

Back to the first Santa (22 December 2026, afternoon): the owner chose the first, drawn Santa over the 3D
ones. Everything in the four entries above about the 3D scene is withdrawn: there is no three.js chunk, no
character model, no `?asset=santa` address, no `/santa-check` page and no `three` dependency any more, and the
exception to "recording starts only after a tap" is gone with the call mode: in the Santa conversation the
microphone opens only on a tap, closes on a tap, after 60 s, or when the app is left (that take is thrown
away, nothing is sent). The Santa screen is the file of commit b3b46b3 again, loaded lazily. His answers still
use the fast voice model and the next line is fetched one ahead. Measured numbers for this state are in the
commit message of the change; the real-phone gaps listed below still apply.

`learning.cjs` uses fixed fake AI answers. It proves what the app stores, shows and sends. It does not prove
that the real models give good sentences or fair marks; that needs the deployed server.

## Not covered by automation

- **Safari on a real iPhone.** No WebKit or iOS device is available to the test machine. Before a release,
  on an iPhone: open the app from the home screen and from Safari, record 30 s, switch tabs during analysis,
  open Practice, play a "before" clip, answer one exercise by voice.
- **Real network conditions** (weak signal, switching between Wi-Fi and mobile data).
- **Native builds** (iOS and Android apps made with EAS). The measurements are of the web build.
- **AI provider speed.** Measured separately against the live server when a change touches `api/`.

## Santa in Lango's colours, brief, with a spoken goodbye (23 December 2026)

Asked for by the owner: no night sky, Lango's colours with moving snow, a Santa who says little and asks
short direct questions, who says that he is putting the answers in his bag, a more cinematic goodbye, and
"Have a good journey with Lango AI" as he flies off.

- `SnowFall.tsx`: two layers of flakes, each drawn twice and moved by exactly one screen, so the loop has no
  jump. Animated values only. Four JS-driven loops on the web (two per layer); still with reduced motion.
- `SantaFarewell.tsx`: the drawn 12.2 s scene on one clock is back, in Lango's colours. The cards are the
  person's own answers (at most 5). On the web it draws 8 sparks and 5 letters (16 and 10 in the phone apps).
- `api/agent.js`: one line a turn (14 words at most), at most 5 answers, and the last turn returns the two
  lines he says over the scene. They are fetched while he says his last line, never before a tap.
- The logo waits at most 2.5 s for his goodbye. If the app is left during the goodbye, he stops talking.

Measured on the build of this change (`scripts/perf/measure.cjs`, 3 runs, this container, AI mocked):
start bundle 657,888 bytes gzip (budget 680,000), start plus largest chunk 696,137, load 3,264 ms, tab
switch 227 ms, Practice opens in 180 ms (59 ms script), Records 279 ms, 10 s of recording 571 ms of script,
0 long tasks, stop to results 1,238 ms, heap 15.4 MB, 0 page errors. `learning.cjs` 90 of 90 (AI mocked) and
`layout.cjs` 195 of 195 ran on the build just before the last review fixes.

Review notes left open: the frame rate of the goodbye scene was not timed on a real phone or on the web;
`voice.ts` can start a clip a moment after Skip in the phone apps; the snow keeps four loops on the web.
Not tested: real phones, Safari, the phone apps, the real AI's wording and the real voice's timing.

## The Live Coach: on once, listening until it is turned off (23 December 2026)

The owner's decision: the Live Coach is the main idea of the app. It has its own step after the introduction
(`/live-coach`), it is the first card on Home, and the Record button is the second way in. CLAUDE.md carries the
bounded exception to "a call needs a tap" and "never record in the background".

How it works (`LiveCoachAgent.tsx`, loaded only on the tap that turns it on):
- One recorder, parts of 2 minutes. A part is kept on the device only until the AI has written it down.
- A part in which nothing as loud as a voice was heard (loudness read once a second, no React state) is not
  uploaded. Parts are joined into conversations (`liveBuffer.ts`, unit tested); a conversation becomes a
  session (`live: true`) after a quiet part, after 10 minutes of speech, or when it is turned off.
- It stands aside while Record, a practice take, the talk or Santa uses the microphone.
- A bar with "Turn off" sits above every page while it is on. It takes its own space.
- It is never on after the app is closed or reloaded. Parts left unsent by a closed app are sent the next
  time it is turned on.

Measured on the build of this change (`scripts/perf/measure.cjs`, 3 runs, this container, AI mocked, Live
Coach off): start bundle 662,913 bytes gzip (budget 680,000; 657,888 before), start plus largest chunk
701,879, load 3,171 ms, tab switch 207 ms, Practice 177 ms (53 ms script), Records 252 ms, 10 s of recording
486 ms of script, 0 long tasks, stop to results 1,158 ms, heap 15.5 MB, 0 page errors. `learning.cjs` 90 of
90 (AI mocked), `layout.cjs` 210 of 210 (the new step included; the bar's on state is not in that script).
A scratch walkthrough with mocked AI and a test sound passed: turn on from the step, two parts of speech and
a quiet one become one session, silence uploads nothing, the bar stays on other tabs, the part being heard
when it is turned off is still sent, no part of the sound is left on the device.

Known limits, not solved here:
- A web page cannot listen after it is closed, and phone browsers stop the microphone of a hidden page. The
  app says "Keep this page open while it listens."
- It cannot tell the owner's voice from other people's: everything it hears in the practice language is
  coached as theirs.
- Cost grows with use: about 30 transcription calls for every hour in which someone speaks, and one analysis
  per conversation.
- The store keeps 300 sessions; a heavy Live Coach user reaches that in about a week and the oldest drop out.
- Not measured: memory and battery over hours, the frame rate with the Live Coach on.

Before the phone apps may say "keeps listening in the background" (it says "while Lango is open" today),
test on a real iPhone and a real Android phone, with a development or preview build of this branch:
1. Turn it on, lock the phone for 10 minutes while talking: are parts still cut every 2 minutes, and are they
   all sent after unlocking?
2. The same with another app in front, and during and after a phone call.
3. Is the system's own recording sign visible the whole time (orange dot on iPhone, notification on Android)?
4. Play a recording in Records and start a practice take while it is on: does it pause and come back?
5. Battery and storage after one hour on.
6. On phones with a notch: the bar adds its own top space, so check that pages do not get a double gap.

## Intro page 1 with three everyday scenes, and Santa's six questions (23 December 2026, later)

- `IntroScenes.tsx` (in the intro's own chunk): a meeting, two friends in a park and a sales call, 3.2 s each,
  then the example. One loop per scene on Animated values; a scene's loop stops when the next one opens. With
  reduced motion the page opens on the example and nothing advances by itself.
- Santa asks six short questions (small talk, work, last week, next year, an opinion, the goal). All his lines
  in the conversation use the fast voice. The answers are coached once (`buildSession`, one analysis call
  while he says goodbye, waited for at most 12 s) and saved as the first session; if the AI fails, no session
  is saved.

Measured on the build of this change (`scripts/perf/measure.cjs`, this container, AI mocked), two runs of 3:
start bundle 663,294 bytes gzip (budget 680,000), start plus largest chunk 702,529, load 3,536 and 3,336 ms,
tab switch 295 and 269 ms, Practice 204 ms (67 ms script), Records 292 ms, 10 s of recording 705 and 634 ms
of script (budget 650; this change does not touch recording, and the same build gave both numbers), 0 long
tasks, stop to results 1,339 and 1,281 ms, heap 15.5 MB, 0 page errors. `learning.cjs` 90 of 90 (AI mocked),
`layout.cjs` 210 of 210. A scratch walkthrough of Santa with mocked AI passed, including the first session.

Open: the sales-call scene says "Lango hears your side". That holds when Lango runs on a device whose
microphone is free (a laptop beside the phone). On the same phone during a phone call it is not tested.
Not tested: real phones, Safari, the phone apps, the real AI's wording, the real voice's speed.

## Home with the guide, today's numbers, and the intro pictures redrawn (23 December 2026, later still)

- Home: a dark top panel (greeting, one line, the Guide button, notifications), the Live Coach card, recording
  one conversation as the second way, the week, then **Today** in three numbers (`todayNumbers` in
  `src/lib/home.ts`, memoised, unit tested; mistakes show "-" when the coach analysed none of today's sessions).
- The guide (`src/lib/guide.ts`, `GuideHost`, `GuideTour`): eight steps over Home. Its code is its own chunk
  (about 3 KB gzip), fetched on the tap. Closed, it costs one store read. It sits under the Live Coach bar, so
  the bar and its "Turn off" are never covered. It closes if another page opens, on Skip, Escape and the
  Android back button. It is offered once on Home (`profile.guideSeen`, optional, joined across devices).
- Intro page 1: the three scenes are drawn as SVG pictures (`IntroScenes.tsx`, in the intro's chunk) and now
  change by themselves, round and round, until one is picked by hand. With reduced motion they change without
  movement.

Measured on the build of this change (`scripts/perf/measure.cjs`, this container, AI mocked), four runs of 3:
start bundle 668,136 bytes gzip (budget 680,000; 4,842 more than before, about 12,000 left), start plus
largest chunk 708,215, load 3,500 / 3,788 / 3,537 / 3,653 ms (budget 3,800), tab switch 297 / 358 / 329 / 307 ms
(budget 350; one run over), Practice 191 to 229 ms, Records 298 to 372 ms, stop to results 1,292 / 1,535 /
1,282 / 1,329 ms (budget 1,400; one run over), heap 15.5 MB, 0 long tasks, 0 page errors.
**10 s of recording: 668 / 787 / 633 / 674 ms of script (budget 650).** The reviewer's own run of the same
change gave 607. Nothing in this change touches the Record screen, and the numbers moved together within one
build, so this reads as noise of this machine, but it is over the budget in three runs of four and has to be
measured again on a quiet machine or a real phone before it is called fine.
`learning.cjs` 90 of 90 (AI mocked), `layout.cjs` 210 of 210. Scratch walkthroughs (not in the repo): Home and
all eight guide steps at 390x844, 360x640 and 320x568 in en, ar, de, fr, es, for a new and a returning
person (ring and buttons on screen, no server call); the guide open with the Live Coach on (the bar stays in
reach); the intro pictures in order, also with reduced motion.

Not done from the review: focus is moved to the guide's card on the web but Tab can still reach the page
under it; no repo script covers the guide yet.
Not tested: real phones (how fast `measureInWindow` follows the list on a slow Android phone, the notch,
TalkBack and VoiceOver), Safari, text made larger by the system, rotation.

## The Practice tab: score and three ways to practise (23 December 2026)

- New screens (meeting hub, presentation, mistakes) are lazy chunks: 2.0, 8.5 and 3.5 KB gzip. Opening the
  Practice tab or any of them calls no server.
- Presentation stage: the drawn audience sways with a CSS animation on the web (from JavaScript it cost about
  1,550 ms of script per 10 s of recording; now 353 to 377 ms, in the review's probe at 4x CPU slowdown).
- Leaving a screen in the middle of a take now stops the recorder (`useTake`), on every screen that uses it.
- Picking a meeting returns to the one tab navigator (`router.dismissTo`); before, each pick stacked a copy.
- Desktop page beside the phone: four steps with the Live Coach first.

Measured (`scripts/perf/measure.cjs`, this container, AI mocked), previous build and this one back to back:
start bundle 668,250 to 676,543 bytes gzip (budget 680,000; **about 3,400 left**, so the next screens need
text moved out of the start bundle), load 3,841 / 3,610 ms (budget 3,800), tab switch 387 / 359 ms (350),
10 s of recording 781 / 789 ms of script (650), stop to results 1,452 / 1,523 ms (1,400). The last three are
over budget in **both** builds in this session, and an earlier run of the new one gave 3,607 load, 352 tab
switch, 802 recording and 1,479 stop to results. This machine reads slow today: measure again on a quiet one.
`learning.cjs` 90 of 90 (AI mocked), `layout.cjs` 255 of 255 (now also the three new screens).

Not tested: real phones, Safari, native builds, the real AI's answers for the two new prompts.

## Performance rings, training plan and a faster Santa call (23 December 2026, not yet live)

- My performance: the rings, the Feedback card and the training plan are worked out from saved sessions on the
  phone. Opening the tabs calls no server.
- Santa: four fixed questions (no model call between them), their voice fetched one step ahead; a turn ends
  after 1.9 to 2.6 s of silence, by question. The model is called once, for the wrap up. On the web
  a second loudness meter, woken by the person's tap, reads the recorder's open microphone.

Measured (`scripts/perf/measure.cjs`, this container, AI mocked, nothing else running): start bundle 630,641
bytes gzip (budget 680,000), load 3,320 ms (3,800), tab switch 269 ms (350), stop to results 1,219 ms (1,400),
script while idle 18 ms in 6 s (20), 10 s of recording 691 ms of script (650: over, but under the live build's
755 to 770 ms). `learning.cjs` 90 of 90, `layout.cjs` 270 of 270.

Not tested: real phones, Safari, the real model's answers to the new Santa prompt, real voice latency.

## Santa starts from the person's day (23 December 2026, not yet live)

- The fixed questions above are replaced: he asks about the best thing today, then the AI answers each of the
  person's first two answers and asks the next question (flow `day`, one try within about 10 s, a written
  question if it fails), and after the third answer the wrap up runs as before. So one meeting makes 3 model
  calls, all after a tap. A short listening sound is spoken while waiting, if it was already fetched.
- Real voice and AI delay on a phone: not measured.


## Santa hears the end by himself, and the guide starts by itself (24 December 2026)

- `src/lib/turnEnd.ts`: a turn ends after 1.5 s of quiet (2.2 s after only a few words). A steady sound well
  below the person's voice now counts as quiet even when it is loud enough to pass for speech. Before, a
  microphone that raised its gain after speech never ended the turn (seen in a simulation with AI speech and
  synthetic noise, not on a real microphone). The work is a few comparisons per reading, five readings a second.
- Santa's last question and his goodbye are fixed lines (`santaScript.ts`); no extra AI call.
- Home: the guide's code (about 3 KB gzip) is now also loaded by itself for someone with one session, not only
  none. No call to a server.

## New intro video (24 December 2026)

- `public/lango-intro-vertical.mp4` 10.1 MB (was 8.7) and `public/lango-intro.mp4` 8.9 MB (was 7.7): the real
  footage in it compresses less well than drawn screens. As before, neither is fetched until Play is tapped.

## Santa call on iPhone browsers (24 December 2026)

- For the length of the call one sound output and one microphone connection stay open (`src/lib/callAudio.ts`), so
  the phone does not switch its sound system each turn. The microphone is muted except on the person's turn and is
  disconnected when the app is left, on "Type instead", after a failed turn and at the logo.
- Start bundle +76 bytes gzip (634,343); the code is in the Santa chunk, which loads when the call is opened.
  Measured next to the version before it, on the same machine: 10 s recording script 759 ms against 769, stop to
  results 1.27 s against 1.40. That machine is slower than the one the 650 ms budget was set on: both are over it.
- The slower voice is made on the phone, once per line: 60 to 90 ms for a 4.5 s line on that machine.
- `node scripts/e2e/santa-iphone.cjs <dir>` plays the whole call under nine sets of iPhone-like rules, in Chromium.
  It is not a real iPhone.

## Practice cards (24 December 2026)

Measured on this branch only (3 runs, mocked AI, master was not measured next to it): start bundle 649,345 bytes
gzip (budget 680,000), with the largest lazy chunk 716,572, load 3,327 ms, script while idle 17 ms in 6 s, tab
switch 227 ms, Practice 196 ms with 65 ms of script, 0 long tasks, 0 server calls and 0 recordings loaded, Learning
records 206 ms, 10 s of recording 572 ms of script, stop to results 1,066 ms, heap 14.8 MB, 0 page errors.
The Mobile Performance Guardian also recorded 10 s on the card itself at 4x CPU: 283 ms of script, 0 long tasks.

- The card sends nothing when it opens or flips without consent; with consent the flip asks for the explanation once.
- Not tested: a real iPhone or Android phone. "Hear the difference" starts its second recording by itself after the
  first one ends, which an iPhone browser may refuse; try it by hand before release.

## Paragraph cards and today's practice (24 December 2026)

Measured with `node scripts/perf/measure.cjs <dir> 3` on the branch with the paragraph deck and the `/today` page
(Chromium, 4x CPU slowdown, mocked AI; the branch before it was not measured in the same run).

| What | Measured | Budget |
| --- | --- | --- |
| Start bundle, gzip | 653,884 bytes (4,539 more than the single card) | 680,000 |
| Cold load | 3,128 ms | 3,800 |
| Script while idle for 6 s | 14 ms | 20 |
| Tab switch | 185 ms | 350 |
| Opening Practice | 161 ms, 44 ms script, 0 long tasks, 0 server calls, 0 recordings loaded | 400 / 200 / 0 / 0 |
| Opening Learning records | 193 ms, 0 server calls | 450 / 0 |
| 10 s of recording | 515 ms script, 0 long tasks | 650 / 0 |
| Stop to results | 1,007 ms | 1,400 |
| Memory after record and results | 14.8 MB | 30 |

The reviewer's own probe, before the fixes: 10 s of recording on a paragraph card at 4x CPU took 326 ms of script.
Not measured: a real phone, Safari, and whether an iPhone lets the second recording of "Play all my fixes in a row"
start without another tap.

## The paragraph follows the voice (24 December 2026)

Same script, same machine, the build before this change and the build with it measured in turn, twice each:

| What | Before | With the change | Budget |
| --- | --- | --- | --- |
| Start bundle, gzip | 653,884 | 654,603 | 680,000 |
| Cold load | 3,161 / 3,147 ms | 3,146 / 3,139 ms | 3,800 |
| Script while idle for 6 s | 18 / 14 ms | 16 / 17 ms | 20 |
| Tab switch | 271 / 227 ms | 225 / 250 ms | 350 |
| 10 s of recording (Record screen) | 587 / 521 ms | 536 / 534 ms | 650 |
| Stop to results | 1,085 / 1,065 ms | 1,258 / 1,138 ms | 1,400 |

Two earlier runs of the new build, made right after the long layout test, gave 688 and 689 ms for the 10 s of
recording, over the budget, with every other number slower too. The change does not touch the Record screen and
the four runs above did not repeat it, so it is recorded here as a noisy machine, not as a pass that was never in doubt.

Following a paragraph has no budget of its own yet. The reviewer's probe (226 words, 4 results a second, 4x CPU)
measured about 1,300 to 1,600 ms of script per 10 s before the screen was limited to four redraws a second and plain
words were memoised; after it, one run of the same probe gave 624 ms per 10 s. Lines no longer change while reading
because a word keeps its width in every state.
Not measured: a real phone, Safari's own recogniser, a screen reader.
## Practice page: the level as a medal, and one big card first (24 December 2026)

- `src/app/(tabs)/learn.tsx`: the score card is gone. The level is a small medal in the header (`LevelChip.tsx`)
  with a ring that fills, and the nearest goal is one line under the title. One big card for the learner's own
  mistakes, then two small cards and a row. Flat colours and circles drawn by the phone: no image files and no
  gradients on the cards (the medal keeps one).
- `LevelSheet.tsx` mounts only when the medal is tapped; the level-up screen only when a level was just reached.
  Both are words and shapes. No looping animation anywhere: one spring on the medal, one fade, one 700 ms entrance.
- `src/lib/levelNews.ts` keeps "points since Practice was last on screen" in memory only (nothing stored). It is
  cleared when the data is replaced or erased, so points that arrive with a sign in or a sync are not celebrated.
  The level-up screen waits while the Live Coach is on, so its sign is never covered.

Measured with `scripts/perf/measure.cjs`, 3 runs, this container, AI mocked, master (5193a06) and this change
back to back. Master / this change: start bundle 646,776 / 654,491 bytes gzip (budget 680,000; the growth is the
new texts in Arabic and the two new components), load 3,602 / 3,566 ms, script while idle 27 / 19 ms in 6 s
(budget 20), tab switch 312 / 302 ms, Practice opens in 265 / 223 ms (93 / 69 ms script, 0 long tasks, 0 server
calls, 0 recordings loaded), Learning records 369 / 272 ms, 10 s of recording 779 / 763 ms of script (budget
650: over on master too, not from this change), stop to results 1,453 / 1,290 ms, heap 14.8 / 14.9 MB, 0 page
errors. `learning.cjs` 90 of 90, `layout.cjs` 345 of 345, `levels.cjs` 22 of 22 (all AI mocked).

Not tested: a real phone, Safari, the phone apps, the level-up screen with the Live Coach on (it is held back by
one condition in `learn.tsx`, checked by reading only), and the spring and confetti frame rate on a slow phone.

## Practice cards joined with master (25 December 2026)

After merging master (the playful Practice page and the rehearsal changes) into the cards branch, one run of
`node scripts/perf/measure.cjs <dir> 3`: start bundle 663,813 bytes gzip (budget 680,000), cold load 3,133 ms,
script while idle 14 ms, tab switch 186 ms, opening Practice 162 ms with 0 server calls and 0 recordings loaded,
learning records 199 ms, 10 s of recording 537 ms of script with 0 long tasks, stop to results 1,168 ms, memory
14.9 MB, 0 page errors. Not measured: a real phone and Safari.

## Practice your mistakes, simpler (25 December 2026)

The ring chart and the tiles became one slim bar and one sliding row of chips, with the first card under them.
One run of `node scripts/perf/measure.cjs <dir> 3`: start bundle 663,819 bytes gzip (budget 680,000), cold load
3,137 ms, script while idle 12 ms, tab switch 203 ms, opening Practice 179 ms with 0 server calls, learning records
198 ms, 10 s of recording 472 ms of script with 0 long tasks, stop to results 1,037 ms, memory 14.9 MB, 0 page errors.
On 320 x 568 with six kinds of mistakes and a filler word the start button is on the first screen (tested with a
seeded account, AI mocked). Not measured: a real phone, Safari with its toolbars, a screen reader.
