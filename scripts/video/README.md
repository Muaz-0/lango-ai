# The intro video (public/lango-intro*.mp4)

The one minute video shown the first time Lango opens. Everything on the phone in the video is a real
capture of the app in English (the voiceprint card, the conversation bubbles and the listening sign are drawn); the answers shown are real AI answers saved from the live site and replayed.

To make it again after the app changes, copy this folder to a scratch folder and run, in order:

1. `npx expo export --platform web --output-dir <scratch>/app` (the app the captures are taken from)
2. `node data.cjs` (real analyses of the sample conversations, in English)
3. `node capA.cjs`, `capB.cjs`, `capC.cjs`, `capD.cjs`, `capE.cjs`, `capF.cjs` (drive the app and capture its screens)
4. `python3 cut.py` (cuts the captures into `stage/a/`: screen pictures, recording frames, `meta.json`).
   First put into `stage/a/`: the four `Poppins-*.ttf` files (from `@expo-google-fonts/poppins`, named
   `Poppins-400Regular.ttf` and so on), `Ionicons.ttf` (from `@expo/vector-icons`) and `logo.png`
   (a copy of `assets/icon.png`), and make an empty `stage/a/f/`. `mic.wav` is any short speech file.
5. `node render.cjs v` and `node render.cjs w` (draws `stage/` frame by frame, 30 per second, about 9 minutes each)
6. `node narrate.cjs <voice id> <name>` (the lines of `script.json`, read by the app's own voice provider,
   Shelled Voice Studio, model `eleven_v3`), then `python3 lines.py <name>` (where each line starts and ends)
7. `python3 music.py out/music.wav` (the background music, see below)
8. `python3 mix.py vo/<name>.mp3 vo/lines-<name>.json out/music.wav out/mix.wav` (narration + music)
9. `ffmpeg -i out/video-v.mp4 -i out/mix.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 128k -frames:v 1800 -shortest -movflags +faststart final-v.mp4`
   (and the same for `w`). A change to the sound only needs steps 6 to 9: the picture is not rendered again.
   Without the picture outputs, take it from the published file instead: `-i public/lango-intro.mp4 -map 0:v`.
   Check every take with speech to text before using it: eleven_v3 can drop words (a take on 22 December
   2026 left out "Grammar mistakes,"). When `lines.py` merges a very short line with its neighbour, set
   that line's start and end in `vo/lines-<name>.json` by hand from the silences.

The narrator is the provider's voice "Jessica" (`cgSgspJ2msm6clMCkdW9`), an AI voice, directed as someone
talking to a friend. The picture and the captions are built around the second at which each line starts (`AT`
in `mix.py`), so another voice must be placed at the same seconds and every line must end before its caption
does. In the published take two pauses inside line 06 are 0.2 s shorter, and the voice is 2.2 dB louder.

The real people are stock footage from Pexels (free for commercial use, no credit needed): videos 8460901 and
8512848 in the opening, 9034447 in "Speak with more confidence" and 8048443 at the end. The Lango screen on the
laptop in 8512848 was placed there for this video (`screen/`). The clips are not in this repository: cut them into
`stage/a/bg`, `bg2`, `conf` and `end` as numbered JPEG frames, 30 per second. They are not customers: never
present them as such.

The music is `music.py`: an original instrumental written as code for this video (no samples, no library
track), so there is nothing to license and nothing to pay for. `mix.py` turns it down while the narrator
speaks, cuts a little room out of it where speech lives, and limits the sum. Measured on the published
files: -14.0 LUFS, highest peak -0.9 dB, music about 13 dB under the voice.

The spoken lines and their times are also in `src/lib/tourCaptions.ts` (captions in the app) and
`public/lango-intro.vtt` (captions on `/tour`). Change all three together, then build the app again.

Rules for the video: only show what the app really does. Recording starts when the learner taps and shows
that it is on; the learner stops it. Do not describe it as automatic or always listening. All screens in
the video are in English (the app itself keeps all five languages).

The published files are exactly 60.000 s (1800 frames, `-c:v copy -frames:v 1800`).
