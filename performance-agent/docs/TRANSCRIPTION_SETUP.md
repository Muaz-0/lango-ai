# Audio transcription (optional)

Without it, Lango says: "Audio transcription is not configured. You can still analyze pasted transcripts." Text
transcripts (pasted, uploaded as `.txt`, or sent as a text file in chat) always work.

## Turn it on

1. Get an API key from Groq (console.groq.com → API Keys).
2. Add to `.env`:

```
GROQ_API_KEY=...
# optional: whisper-large-v3 is slower and slightly more accurate
GROQ_WHISPER_MODEL=whisper-large-v3-turbo
```

3. Restart `agent.py` and `web.py`. `integrations` then shows "Audio transcription (Groq Whisper): configured".

## Use it

- Browser workspace: **⬆ File** next to the message box. MP3, WAV, M4A, WebM, OGG or FLAC, up to 25 MB.
- ASI:One: attach the recording to a message to the agent.

Whisper writes down the words with time stamps but does not say who spoke. Lango therefore returns a **draft
transcript** with `Speaker ?` on every line. Replace each with `Employee` or `Customer` (or the names), check the
first line (`analyze sales` or `analyze service`), and send it to be analysed. Lango never guesses the speakers.

The recording is sent to Groq for transcription and is not stored by Lango; the transcript is kept for 30 minutes
under a short-lived upload id in the browser workspace, and is saved only if you send it for analysis.
