# Notifications: what is built, what is tested, and what launch needs

Lango is not published on the App Store or Google Play yet. The notification system is built and testable
now, and **push delivery from the server is switched off** until the owner approves turning it on.

## Two kinds of delivery

| | Local (on the device) | Push (from the server) |
| --- | --- | --- |
| What | Daily report, weekly report, practice reminders, achievements | Weekly report, practice reminders (server can send any kind) |
| Data | The learner's own saved numbers ("3,044 words today") | Generic text only. The server does not see the learner's sessions unless they have an account |
| Switch | The learner's choices on the Notifications screen | `PUSH_NOTIFICATIONS_ENABLED=true` on the server **and** `EXPO_PUBLIC_PUSH_NOTIFICATIONS_ENABLED=true` in the app build |
| Default | Every category off | Off |

Local notifications only reach the person who turned them on, on their own phone. They need no Apple or
Google credentials. Push delivery needs the credentials below and is a separate, approved release step.

## Where the code is

| File | What it does |
| --- | --- |
| `src/lib/notify.ts` | Pure rules: routing a tapped notification, quiet hours, when daily and weekly reports are due, their text. Unit tested |
| `src/lib/notifications.ts` | Permission, scheduling on the device, push token registration (`PUSH_ENABLED`), tap routing hook |
| `src/components/NotificationAgent.tsx` | Reschedules reports after a session is saved or a choice changes; announces a newly mastered mistake |
| `src/app/notifications.tsx` | The settings screen (Home bell, Profile row): categories, time, quiet hours, practice reminders |
| `src/app/daily.tsx` | The daily report screen a daily notification opens |
| `src/lib/reminders.ts` | Existing practice reminders (weekly repeating local notifications; calendar file on the web) |
| `api/push.js`, `api/_lib/push.js` | Token register / unregister, admin `send`, cron `run` for weekly reports, dead token removal |
| `tests/notify.test.ts` | Routing, quiet hours, schedules, token checks, endpoint with delivery off (dry run) and on (Expo mocked) |

## Choices and storage

Choices live on the existing profile (`profile.notify`, all fields optional so older data still loads) and
travel with account sync. The ids of the reports scheduled on a device are kept in that device's storage
only (`lango:notify-scheduled`), with what they were scheduled for, so nothing is rescheduled when nothing
changed and a sync can never bring back old ids (which would leave a duplicate report that cannot be cancelled).
Time and quiet-hours steppers save once, 600 ms after the last tap.

- Categories: daily report, weekly report, practice reminders (the existing reminder card), achievements.
- Report time (default 20:00) and quiet hours (default 22:00 to 08:00). A time inside quiet hours moves to the
  end of quiet hours.
- Daily reports are scheduled only on days the learner spoke, with that day's real numbers.
- Achievements fire only when a mistake becomes **mastered** by the evidence rules in `statusOf`.

## Permission

- Never asked during onboarding. Asked only when the learner turns a category on, after the screen explains it.
- Granted: the category turns on. Denied: the screen says so with an Open settings button; the rest of Lango
  works normally. Changed in system settings: read again whenever the screen opens or the app comes back.
- Web: browsers cannot notify while Lango is closed. The screen says so and offers the calendar reminder.
- App builds made before `expo-notifications` was added: reported as unsupported, nothing breaks.

## Routing (tap a notification)

| Notification `data.type` | Opens | When the target is gone |
| --- | --- | --- |
| `daily` (+ `day`) | `/daily?day=...` | Shows "No speaking on this day" |
| `weekly` | `/weekly` | |
| `practice` (+ `skillId`) | `/skill?id=...` | `/learn` |
| `mistake` (+ `skillId` or `sessionId`) | `/skill?id=...` or `/session/...` | `/learn` |
| `vocabulary` (+ `skillId`) | `/skill?id=...` | `/records` |
| `achievement` (+ `skillId`) | `/skill?id=...` | `/records` |
| anything else | the `url` of an older reminder if it is an app path, else `/practice` | |

## The server endpoint

`POST /api/push` (see the header of `api/push.js`).

- `register` / `unregister`: no secret needed, token format checked, rate limited per IP. Stored in the
  existing KV store (Upstash Redis, or a local file in development) as `lango:push:dev:<sha256>` plus a set
  `lango:push:index`.
- `send` and `run`: need `Authorization: Bearer <PUSH_ADMIN_SECRET>`. With delivery off they return
  `{ dryRun: true, count }` and send nothing.
- Delivery uses the Expo push service (`https://exp.host/--/api/v2/push/send`, free). Batches of 100, one
  retry on 429 or 5xx, tokens Expo reports as `DeviceNotRegistered` are deleted.
- `run` is meant to be called every 15 minutes by a scheduler. It sends the weekly report to devices whose
  local time is their chosen quarter hour on Sunday, outside quiet hours, once per local date.

Not done yet (needs a decision before launch): push receipts (`/getReceipts`) are not fetched, so errors that
appear only in receipts are not acted on; no scheduler is configured (adding a Vercel Cron changes production
infrastructure, so it was left for approval).

## What was tested here, and what was not

Tested (all with `npm test`, Expo mocked where noted):
- Routing for every type, including deleted targets and unsafe urls.
- Quiet hours across midnight, daily and weekly due times, everything off by default.
- Token validation, preference cleaning, weekly due logic across time zones, dead token detection.
- The endpoint: register, bad token refused, admin required, **dry run with delivery off and no call to Expo**,
  and with delivery on (Expo mocked) a dead token is removed.
- The settings screen renders on the web in five languages at 320, 360 and 390 px (`scripts/e2e/layout.cjs`).

Not tested (needs real devices and credentials):
- Real APNs or FCM delivery. **No real push notification has been sent.**
- Local notifications firing on an iPhone or Android phone, permission dialogs, tapping a notification on a
  device, token refresh after reinstall.

## Before launch (each step needs the owner's approval)

1. Apple: an Apple Developer Program membership, the app's bundle id `com.langoai.app`, and an APNs key
   (.p8). Upload it with `npx eas-cli@latest credentials` (iOS, Push Notifications). EAS can create it.
2. Android: a Firebase project with the Android app `com.langoai.app`, then the **FCM V1** service account key
   uploaded with `npx eas-cli@latest credentials` (Android, Google Service Account, FCM V1). Add
   `google-services.json` and `"android.googleServicesFile"` in `app.json`.
3. A development build (`eas build --profile development`) on real phones to test permission, local
   notifications and tapping.
4. Server environment (Vercel): `PUSH_ADMIN_SECRET` (a long random string), optionally `EXPO_ACCESS_TOKEN`
   (Expo "enhanced push security"). Keep `PUSH_NOTIFICATIONS_ENABLED` unset.
5. A scheduler that calls `POST /api/push { "action": "run" }` with the admin header every 15 minutes
   (Vercel Cron or another). Test it with delivery off: it reports a dry run.
6. Launch: set `PUSH_NOTIFICATIONS_ENABLED=true` on the server and build the app with
   `EXPO_PUBLIC_PUSH_NOTIFICATIONS_ENABLED=true`. Neither happens automatically when the app is published.

Sources: Expo, [Sending notifications](https://docs.expo.dev/push-notifications/sending-notifications/),
[FCM credentials](https://docs.expo.dev/push-notifications/fcm-credentials/),
[Push notifications setup](https://docs.expo.dev/push-notifications/push-notifications-setup/).
