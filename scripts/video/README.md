# The intro video (public/lango-intro*.mp4)

The one minute video shown the first time Lango opens. Everything on the phone in the video is a real
capture of the app; the answers shown are real AI answers saved from the live site and replayed.

To make it again after the app changes, copy this folder to a scratch folder and run, in order:

1. `npx expo export --platform web --output-dir <scratch>/app` (the app the captures are taken from)
2. `node vo.cjs` (narration lines in `script.json`, read by the app's own voice through `/api/speak`)
3. `node data.cjs` (real analyses of the sample conversations)
4. `node capA.cjs`, `capB.cjs`, `capC.cjs`, `capD.cjs` (drive the app and capture its screens)
5. cut the captures into `stage/a/` (screen pictures, recording frames, `meta.json`, fonts, logo)
6. `node render.cjs v` and `node render.cjs w` (draws `stage/` frame by frame, 30 per second)
7. add the narration with ffmpeg at the times in `cues.json`

The spoken lines and their times are also in `src/lib/tourCaptions.ts` (captions in the app) and
`public/lango-intro.vtt` (captions on `/tour`). Change all three together.

Rules for the video: only show what the app really does. Recording starts when the learner taps, shows
that it is on, and stops at three minutes; do not describe it as automatic or always listening.
