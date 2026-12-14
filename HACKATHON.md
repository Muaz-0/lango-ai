# Merry Shipmas game plan for Lango AI

Submit closes **Sat 19 Dec, 23:59 PT**. Judging is 100 points:

| Points | Criterion | What we do |
|---|---|---|
| 40 | How far did you move (tie break) | Show the before (old screenshots) next to the new live app. List earlier work honestly at submission, as the rules ask. |
| 20 | Does it work | Live public link, no login wall. Samples and the offline fallback mean the core flow never dead ends. |
| 20 | Do real people use it | No signup, 30 second first win, share score and invite buttons. Post in communities where English learners hang out. |
| 20 | Do I remember it | Pink brand, clear scores, "Say it better" rewrite, texting the coach. |

## Which challenges to enter

* **Main challenge: Linq "One Text Away"** (1st 1,500 USD, 2nd 500 USD). Lango already has a text coach endpoint: people text a sentence and get it corrected over iMessage or SMS. Needs a Linq token and number. If Linq access does not come through in time, switch the main challenge to **Open build**.
* **Power-up: Nebius "Run it on open models"** (1,000 / 500 USD credits). Analysis already runs on open models (Llama 3.3 70B). Setting `NEBIUS_API_KEY` moves it to Nebius Token Factory. Nebius asks for a card at signup.
* **Also eligible automatically:** Best of the city (SF, 200 USD), Judge's Prize (500 USD), People's Choice (500 USD, voting in ASI:One), Founder Institute mentorship.
* Optional second project later: a Fetch.ai agent on ASI:One ("Get your agent hired", 1,000 USD) that wraps the same `/api/analyze` endpoint.

## Required before Submit unlocks (2/2/1 gate)

1. Give 2 notes: test two other builders' projects for 45+ seconds each with the tester link in the app.
2. Receive 2 notes: share the live link in #show-your-v1 on the Alook chat.
3. Ship 1 change: publish an update tied to that feedback and explain it.

## Day by day

* **Sat 12:** deploy to Vercel, check in at the venue (OpenAI credits are for SF check-ins), post v1.
* **Sun 13 to Tue 15:** get 20+ real users: language exchange groups, international student groups, r/EnglishLearning, LinkedIn. Track sessions.
* **Wed 16:** ship the feedback driven change. Android APK link for anyone on Android.
* **Thu 17 to Fri 18:** 60 second demo video, screenshots, write up with real user numbers.
* **Sat 19:** submit before 23:59 PT. Then ask users (not builders) to vote in ASI:One from Sun 20 Dec.

## 60 second demo script

1. "Apps teach English. Nobody coaches how you actually speak." (5s)
2. Open the live link, record 15 seconds with a couple of fillers and a mistake. (15s)
3. Show the score, grammar fix, fillers highlighted in the transcript, "Say it better". (20s)
4. Dashboard: streak, today's mistakes, week chart. (10s)
5. Text the Lango number from a phone, get the correction back. (10s)

## Feedback received and shipped

**Note from a judge (Merry Shipmas):** "The embedded preview and the phone frame both started blank, so I had to open it in a new tab and hunt for the 'Try a sample coach' entry. A visible loading state in the phone frame, and surfacing the sample option on the home screen, would get a first-time visitor to the magic moment faster."

**What we changed:**
1. The page now shows a Lango loading screen the instant it opens, before any code runs, and the phone frame shows the same loading screen instead of staying blank.
2. The whole web app now ships as one bundle, so the phone frame no longer waits on a chain of screen downloads (the cause of the blank frame).
3. Fonts no longer hold the screen. After a short wait the app appears and the brand font swaps in.
4. One tap to the magic moment: a new link, /demo, opens a full sample analysis with no signup. It is on the welcome screen ("Just looking? See a sample analysis"), on the dashboard for new users, on the laptop page next to the QR code, and samples are open by default on the Record screen for first-time visitors.
5. Embedded frames that block storage no longer stop the app from starting.

Try it: https://lango-ai-alpha.vercel.app/demo
