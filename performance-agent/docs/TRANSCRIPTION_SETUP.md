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

- ASI:One or Agentverse chat: attach the recording (📎). You get a short result and the PDF report back.
- Browser workspace: **⬆ File** next to the message box. MP3, WAV, M4A, WebM, OGG or FLAC, up to 25 MB.

Whisper writes down the words with time stamps but does not say who spoke. Lango asks the model to work out, from
the content, which lines are the employee's and which the customer's. When it is confident, the call is analysed
straight away and the reply says that the speakers were worked out by AI. When it is not, Lango sends the transcript
back with `Speaker ?` on each line for you to label, instead of guessing.

The recording is sent to Groq for transcription and is not stored by Lango. The transcript and its analysis are
saved as a call in your own workspace, like a pasted transcript.
