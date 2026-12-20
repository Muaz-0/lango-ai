// How long one recording may be. There is no fixed time limit: the learner talks until they stop.
// What remains is the size of one upload. The server takes about 4.5 MB per request (measured on the
// live site: 4,490,000 bytes pass, 4,520,000 are refused) and audio travels as base64 (4 bytes for
// every 3), so one recording may be about 3.3 MB. A recording that gets close to that size ends by
// itself and is coached like any other, so nothing that was said is lost.
import { Platform } from 'react-native';

// Browsers that record Opus keep speech clear at 32 kbps. Browsers that cannot (they record AAC) and the
// phone apps stay at 64 kbps, as before.
const OPUS = Platform.OS === 'web' && typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm');
export const LONG_BPS = OPUS ? 32000 : 64000;
/** 12 minutes at 32 kbps, 6 minutes at 64 kbps: 2.9 MB of sound, 13% under what one upload can carry. */
export const LONG_MAX_SEC = OPUS ? 720 : 360;
/** From here on the screen says that the recording is about to finish by itself. */
export const LONG_WARN_SEC = LONG_MAX_SEC - 60;
