# Publishing Lango AI on Google Play and the App Store

The app is ready to publish. Only the account steps and the store forms are left, and only you can do them.
Store text and images are in `store/LISTING.md` and `store/images`.

## Plan your time

| | Google Play | Apple App Store |
|---|---|---|
| Developer account | $25 once | $99 per year |
| Account approval | 1 to 2 days (ID check) | 1 to 2 days (ID check) |
| Before the public launch | **Personal accounts:** a closed test with at least 12 testers for 14 days in a row | None |
| Review | Hours to a few days | Usually 1 to 2 days |

The Google Play testing rule is the slowest part. Start it as early as you can.
An organization account skips it but needs a free D-U-N-S number, which can take a week or more.

## Google Play

1. **Create the account** at play.google.com/console and finish the identity check.
2. **Create the app:** name "Lango AI", default language English, App, Free.
3. **Fill in "Set up your app":** use the answers in `LISTING.md`, including privacy policy, app access, ads, content rating, target audience, data safety, and the "Education" category.
4. **Store listing:** paste the text and upload the images from `store/images`.
5. **Closed testing:**
   - Go to Testing, Closed testing. Create a track and add at least 12 testers by email.
   - Upload the bundle file (`.aab`) from the build link Claude gives you.
   - Send testers the join link. They must stay opted in for 14 days.
6. **Production:**
   - After 14 days, apply for production access in the Dashboard.
   - Once approved, create a production release with the same bundle and send it for review.

Google needs the first bundle uploaded by hand. After that, Claude can upload new versions for you if you create a Play service account key (Claude will walk you through it).

## Apple App Store

1. **Enroll** at developer.apple.com/programs as an individual and wait for approval.
2. **Build for iPhone.** Run this in the terminal yourself, in the `lango` folder:

   ```powershell
   npx eas-cli@latest build -p ios --profile production
   ```

   - It asks you to sign in with your Apple ID. Your password and code go straight to Apple, never through Claude.
   - Say yes when it offers to create the certificates and app identifier for you.
3. **Upload to App Store Connect:**

   ```powershell
   npx eas-cli@latest submit -p ios --latest
   ```

   This creates the app in App Store Connect if it does not exist yet. The build then appears in TestFlight, where you can install it on your iPhone.
4. **In App Store Connect:**
   - Fill in the listing, App Privacy and age rating from `LISTING.md`.
   - Upload the screenshots, pick the build, paste the App Review notes, and submit for review.

## Updating the app after it is live

| What changed | How it reaches people | Store review? |
|---|---|---|
| Coaching, scores, voice, iMessage replies (server) | Live within about a minute of Claude deploying it | No |
| Screens, text, layout, bug fixes in the app | Claude publishes an update. Phones download it in the background and show it on the next launch | No |
| New phone permissions, app icon, splash, new built-in phone features | Claude makes a new build, and you send it for review | Yes |

Claude publishes app updates with:

```powershell
npx eas-cli@latest update --channel production --message "what changed"
```

Updates only reach builds with the same app version (now 1.0.0). When the version number goes up, a new store build is needed.
