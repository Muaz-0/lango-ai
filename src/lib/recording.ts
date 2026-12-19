import { Platform } from 'react-native';
import { setAudioModeAsync, type AudioRecorder } from 'expo-audio';

/**
 * Keeps a take going when the phone locks or the person switches apps.
 * Only used after the person taps the mic: iOS shows the red recording pill and Android shows a
 * "Recording audio" notification for as long as the mic is on, so recording is never hidden.
 * Needs `enableBackgroundRecording` in the expo-audio plugin (app.json) and a new native build.
 */
const RECORDING_MODE = { allowsRecording: true, playsInSilentMode: true, shouldPlayInBackground: true, allowsBackgroundRecording: true };
const IDLE_MODE = { allowsRecording: false, playsInSilentMode: true, shouldPlayInBackground: false, allowsBackgroundRecording: false };

let micLive = false;
/** True while a take is open, so spoken replies never switch the audio mode under the mic. */
export const isMicLive = () => micLive;

/** Turns the mic on for one take. The phone also stops it on its own at `maxSec`, even while Lango is in the background. */
export async function startTake(recorder: AudioRecorder, maxSec: number) {
  try {
    await setAudioModeAsync(RECORDING_MODE);
    await recorder.prepareToRecordAsync();
  } catch {
    // An app build made before background recording was turned on has no Android recording service.
    // Record the way it always did (in the app only) rather than not at all.
    await setAudioModeAsync({ ...RECORDING_MODE, shouldPlayInBackground: false, allowsBackgroundRecording: false });
    await recorder.prepareToRecordAsync();
  }
  // One second past the on-screen limit, so in the app the usual timer still ends the take first.
  if (Platform.OS === 'web') recorder.record();
  else recorder.record({ forDuration: maxSec + 1 });
  micLive = true;
}

/** Ends the take and keeps the file. Also works when the phone already stopped or paused it (a call, the notification's Stop button, the time limit). */
export async function endTake(recorder: AudioRecorder) {
  try {
    await recorder.stop();
  } finally {
    micLive = false;
    if (Platform.OS !== 'web') await setAudioModeAsync(IDLE_MODE).catch(() => {});
  }
}

/** For recordings that do not use an expo-audio recorder (the live reading): the same audio mode and mic flag. */
export async function micOn() {
  try {
    await setAudioModeAsync(RECORDING_MODE);
  } catch {
    await setAudioModeAsync({ ...RECORDING_MODE, shouldPlayInBackground: false, allowsBackgroundRecording: false });
  }
  micLive = true;
}

export async function micOff() {
  micLive = false;
  if (Platform.OS !== 'web') await setAudioModeAsync(IDLE_MODE).catch(() => {});
}
