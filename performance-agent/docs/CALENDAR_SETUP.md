# Connect Google Calendar and Gmail

Lango reads your events and free/busy times, and creates, moves or cancels an event **only after you confirm a
preview** (no invitations are sent). With Gmail it reads emails with your customers and sends a follow-up **only
after you confirm a preview**. Each workspace connects its own account; tokens are encrypted.

## What you need

1. **A Google Cloud OAuth client** (Google Cloud Console → APIs & Services):
   - Enable the **Google Calendar API** and the **Gmail API**.
   - OAuth consent screen: add the scopes
     `https://www.googleapis.com/auth/calendar.events`, `https://www.googleapis.com/auth/calendar.freebusy`,
     `https://www.googleapis.com/auth/gmail.readonly` and `https://www.googleapis.com/auth/gmail.compose`.
     On Google's page each person can allow calendar, Gmail or both; Lango uses only what was allowed.
     Gmail scopes are "restricted": in Testing mode they work for the test users you add.
     While the app is in "Testing", add your own Google account as a test user.
   - Credentials → Create OAuth client ID → **Web application**. Add the authorised redirect URI, for example
     `http://localhost:8080/oauth/google/callback` (local) or `https://your-domain/oauth/google/callback`.
2. **An encryption key for stored tokens**: `python scripts/new_token_key.py` prints one.
3. **The browser server running** (`python web.py`): it serves the connect link and Google's callback. It uses the
   same database as the agent, so a connection made from ASI:One is saved for that sender.

## `.env`

```
GOOGLE_CLIENT_ID=...apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=...
GOOGLE_REDIRECT_URI=http://localhost:8080/oauth/google/callback
LANGO_TOKEN_KEY=<output of scripts/new_token_key.py>
LANGO_PUBLIC_URL=http://localhost:8080      # where web.py is reachable from your browser
LANGO_TIMEZONE=Europe/London                 # optional; each person can also say `timezone Europe/London`
```

Restart `agent.py` and `web.py` after editing `.env`.

## Connect

1. Switch to your own workspace: `my workspace` (the demo always uses its simulated calendar).
2. Say `connect google` (or `connect calendar`, `connect email`). Lango replies with a link that works once and
   expires in 15 minutes.
3. Open it, sign in with Google and allow both permissions. The page says "Google Calendar connected" (it covers Gmail too).
4. Try `Show my meetings this week`, `When am I free tomorrow?`, `Schedule a meeting with Jordan Friday at 2 PM`,
   `check my emails with Jordan`, `send the follow-up to Jordan` (always a preview first; nothing is sent until you
   confirm).

`integrations` shows the connection. `disconnect calendar` (after you confirm) revokes Lango's access at Google
and deletes the stored token.

## If something goes wrong

- "Google Calendar is not connected. This installation is not set up for it yet (missing: …)": the listed
  settings are not in `.env`.
- "This connect link has expired or was already used": say `connect calendar` again.
- "Google Calendar access was not fully granted": connect again and allow both permissions.
- "The stored Google connection cannot be read": `LANGO_TOKEN_KEY` changed. Connect again.
- Access expired or was revoked: Lango deletes the token and asks you to `connect calendar` again.
- `redirect_uri_mismatch` from Google: `GOOGLE_REDIRECT_URI` must match the URI in the OAuth client exactly.

## What is stored

For each workspace: the encrypted access and refresh tokens, the granted scopes, when it was connected, and a
reference (id, title, time, customer) for each event Lango created, moved or cancelled. Event contents are read
when you ask and are not copied into the database.
