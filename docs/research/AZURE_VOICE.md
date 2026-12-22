# Research: telling the learner's voice apart from other speakers (Azure)

Recommendation only. Nothing here is implemented, no Azure resource was created and no cost was added.
Checked on 21 December 2026.

## The two ideas

- **Speaker diarization**: within one recording, split the speech into "speaker 1", "speaker 2" and so on.
  It does not know who anyone is. Azure offers it in real-time and batch speech to text.
- **Speaker identification**: match a voice against a voice profile enrolled earlier ("this is the learner").
  This needs a stored voiceprint, which is biometric data.

## What changed at Azure

Azure AI **Speaker Recognition** (identification and verification) was **retired on 30 September 2025**.
Its APIs no longer work, and Microsoft asks customers to move to other products. So Azure can no longer give
Lango "this is the learner's voice" from an enrolled profile.

Diarization is still offered, as an add-on feature of speech to text (priced per audio hour on top of
transcription). The public pricing page did not show figures when checked, so costs must be confirmed in the
Azure portal before any decision. The free tier (F0) includes 5 audio hours of real-time transcription a month.

## What this means for Lango

1. **Do not plan on Azure speaker identification.** It no longer exists.
2. **Diarization is enough for the main goal**, without any voiceprint: in a recording the learner made
   themselves, ask once after analysis "Which of these is you?" with a short clip of each speaker. Only the
   chosen speaker's words are coached and counted. Nothing biometric is stored.
3. The current pipeline (Groq Whisper large v3 turbo) does not diarize. Options, cheapest first:
   - keep Groq for transcription and add diarization only for recordings the learner marks as "more than one
     person" (opt-in, so cost is limited to those recordings);
   - Azure batch transcription with diarization for those recordings (adds an Azure account, a second provider
     and per-hour cost);
   - an open-source diarizer (for example pyannote) on our own server (no per-hour fee, but needs a GPU host).
4. A remembered voice (identification) would need a different vendor or an on-device model, explicit opt-in
   consent, a delete button, a written retention period, and a legal review (biometric data laws such as
   GDPR special categories, Illinois BIPA). Not recommended for the next phase.

## Consent and privacy points for any version

- Recording other people needs their knowledge; the Record screen should remind the learner when they mark a
  recording as a conversation.
- Only the learner's own words go into their learning profile.
- No voiceprint without opt-in; deletable at any time; never used for anything else.

## Decision needed

Approve one of: (a) no diarization yet, (b) opt-in diarization through Azure batch transcription,
(c) opt-in diarization on our own server. Recommended: (a) now, then (b) as a small trial once real users ask
for multi-person recordings, with costs confirmed first.

Sources: [Retirement notice, Azure AI Speaker Recognition](https://mc.merill.net/message/AZ-azure-ai-speaker-recognition-retirement),
[Azure Speech pricing](https://azure.microsoft.com/en-us/pricing/details/speech/),
[What is speaker recognition (Microsoft Learn)](https://learn.microsoft.com/en-us/azure/cognitive-services/speaker-recognition/home).
