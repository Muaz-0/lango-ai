# Lango AI

**Speak smarter. Learn faster.** Lango listens to how you actually talk and coaches you like a personal English tutor: grammar fixes, filler words, pronunciation, better word choices, and a fluent "say it better" version of what you said.

One codebase ships to **iOS, Android and the web** (Expo SDK 58 + Expo Router).

**Live app:** https://lango-ai-alpha.vercel.app

## How it works

```
Phone / browser                      Serverless API (Vercel, free)
-----------------                    ------------------------------------------
Record (expo-audio)  -- base64 -->   /api/transcribe  -> Groq Whisper large v3 turbo
                                     /api/analyze     -> open model (Llama 3.3 70B)
                                                         on Nebius Token Factory or Groq
On-device filler counter + offline   /api/linq-webhook -> "Text your coach" over iMessage/SMS
grammar checks (always works)        /api/health
History, streaks, stats stored on device (AsyncStorage). No account needed.
```

* Filler words are counted on the device, so the numbers are exact and free.
* If the AI is unreachable, the app falls back to an on-device check instead of failing.
* Recordings are not stored on the server.

## Run it locally

```powershell
npm install
.\scripts\set-key.ps1          # paste your free Groq key (hidden), saved to .env.local
npm run api                    # API on http://localhost:8787
npx expo start                 # press w for web, or scan the QR code with Expo Go
```

For the phone to reach your local API, set `EXPO_PUBLIC_API_URL` in `.env.local` to your computer's LAN address (for example `http://192.168.1.20:8787`), or just point it at the deployed Vercel URL.

## Deploy (free)

1. Push this folder to a GitHub repo.
2. Import it on vercel.com. The included `vercel.json` builds the web app and the API together.
3. In Vercel > Settings > Environment Variables add `GROQ_API_KEY` (free at console.groq.com/keys). Optional: `NEBIUS_API_KEY`, `LINQ_API_TOKEN`, `LINQ_WEBHOOK_SECRET`.
4. Redeploy. Your live link (for example `https://lango-ai.vercel.app`) is the web app, and `/api/health` should show `"transcription": true`.

## Build the mobile apps

1. `eas.json` already points the apps at https://lango-ai-alpha.vercel.app.
2. `npx eas-cli@latest login` (free Expo account), then `npx eas-cli@latest init`.
3. Android APK anyone can install: `npx eas-cli@latest build -p android --profile preview`
4. Google Play: `npx eas-cli@latest build -p android --profile production` then `npx eas-cli@latest submit -p android` (Play Console account, one time 25 USD).
5. iOS TestFlight / App Store: `npx eas-cli@latest build -p ios --profile production --auto-submit` (Apple Developer account, 99 USD per year).

## Text your coach (Linq)

1. Get a Linq API token and a provisioned number (dashboard.linqapp.com).
2. Add `LINQ_API_TOKEN` and a random `LINQ_WEBHOOK_SECRET` in Vercel.
3. Subscribe a webhook for `message.received` to `https://YOUR-APP.vercel.app/api/linq-webhook?secret=YOUR_SECRET`.
4. Set `EXPO_PUBLIC_LINQ_NUMBER` and set `LINE_IS_LIVE` to `true` in `src/lib/linq.ts` so the app shows the iMessage coach card. It is off while no number answers.

## Project map

```
src/app/            screens (Expo Router)
  welcome.tsx       onboarding
  (tabs)/home       dashboard: today, mistakes, week chart, all time
  (tabs)/practice   recorder, prompts, samples
  (tabs)/sessions   history
  (tabs)/profile    goal, text coach, invite, data controls
  session/[id]      full analysis
  mistakes/[kind]   top issues per category
  write.tsx         type or paste text
src/lib/            analysis (on-device), api client, store, theme
api/                serverless functions
```
