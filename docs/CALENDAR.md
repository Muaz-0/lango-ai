# Calendar: what is built, what is tested, and what launch needs

Lango can read the learner's Google Calendar so it comes to them around real meetings: a reminder before,
a short message after, and the day's meetings in the daily report.

## What it does

| When | What the learner sees | Where |
| --- | --- | --- |
| Not connected | One small offer on Home (can be closed for good), a Calendar row in Profile | `MeetingNudge`, Profile |
| 10 minutes before a meeting, and during it | The meeting by name, "Turn on Live Coach" and "Rehearse first" | `MeetingNudge` on Home |
| Same moment, if the reminder switch is on | A notification from the browser, only while Lango is open in a tab | `CalendarAgent`, `webNotify.ts` |
| Up to 3 hours after a meeting | One thing said well, then one correction, from the coaching already saved for what Lango heard in it. If Lango was not listening, it says so and nothing else | `recapOf` in `calendar.ts` |
| Evening, and the daily report | The day's meetings and which ones Lango heard | `MeetingNudge`, `src/app/daily.tsx` |

"Rehearse" guesses the rehearsal from the title on the device (`sceneFor`). The title is never sent anywhere.

## Rules it keeps

- Nothing is asked of Google on app start, on opening a tab or on opening the Calendar screen. Only the
  Connect and Update taps read the calendar. Meetings added later appear after Update; Home says when the
  saved calendar is more than a day old.
- The browser talks to Google directly. The Lango server and the AI never see the calendar or the key.
- Only the id, title, start and end of meetings are saved, in this device's storage (`lango:calendar`). Not
  part of the account, never synced. "Erase everything" and Disconnect remove it.
- The key Google returns works for one hour and is held in memory only. It is never written to storage.
- Read only: the scope is `calendar.events.readonly`. Lango cannot change the calendar.
- A meeting is a timed event with other people or a call link. All-day events, cancelled or declined ones,
  focus time, out of office and events with nobody else are left out.
- The Live Coach is never turned on by the calendar. The reminder offers the button; the learner taps it.
- No message after a meeting is ever made up: no saved session in the meeting's time, no praise, no correction.

## Setup (the owner, once)

1. Google Cloud Console: a project, the **Google Calendar API** enabled.
2. OAuth consent screen: External. While it is in "Testing", only the test users added there can connect
   (up to 100), and they see Google's "unverified app" notice.
3. An OAuth client ID of type **Web application** with the redirect address `https://<the site>/calendar`
   (one per domain that should work, including a preview domain if wanted).
4. Set `EXPO_PUBLIC_GOOGLE_CLIENT_ID` to the client ID in the build environment and rebuild. It is a public
   value, not a secret; no client secret is used. Without it the calendar is not offered anywhere in the app.
5. Before opening it to everyone: Google's verification for a sensitive scope (privacy policy, which
   `public/privacy.html` now covers, a home page, and a short video of the consent flow).

## Not built

- Phone app builds: no calendar connection yet (the sign-in above is for the web). The natural next step
  there is the phone's own calendar, which also covers Outlook and iCloud.
- Outlook and other calendars on the web.
- Reminders while Lango is closed. A web page cannot do this. It needs either web push (a server that knows
  the meeting times, so the calendar would leave the device) or an installed app.
- Only the main calendar is read, two weeks ahead, at most 250 events.

## Tested, and not tested

Tested: `tests/calendar.test.ts` (the rules), `scripts/e2e/calendar.cjs` (the whole flow in a phone-sized
browser with **Google mocked**: connect, refuse, forged answer, update, disconnect, before and after a
meeting, English and Arabic), `scripts/e2e/layout.cjs` (the Calendar screen at 320, 360 and 390 px in five
languages).

Not tested: a real Google account and a real calendar (needs the client ID above), Safari on an iPhone,
browser notifications on a real device (Chrome on Android refuses them from a page; the switch then stays
off and says so).
