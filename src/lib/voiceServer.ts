// Whether the server has voice recognition set up, as last told by a health answer. Home never asks the
// server for this (no call without a tap): the answer is remembered from checks that a tap already started,
// so the voice panel is only offered where setting it up can really work.
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = 'lango:voiceReady';
let ready: boolean | undefined;
let loaded = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());

function load() {
  if (loaded) return;
  loaded = true;
  AsyncStorage.getItem(KEY).then((v) => { if (ready === undefined && v != null) { ready = v === '1'; tell(); } }).catch(() => {});
}

/** Called with every health answer. */
export function noteVoiceServer(on: boolean) {
  loaded = true;
  if (ready === on) return;
  ready = on;
  AsyncStorage.setItem(KEY, on ? '1' : '0').catch(() => {});
  tell();
}

/** A health check is on its way. Home holds the tour for it, so the voice panel and the tour never race. */
let asking = 0;
export function voiceServerAsking(on: boolean) {
  asking = Math.max(0, asking + (on ? 1 : -1));
  tell();
}

/** The panel was closed with the back button: hidden until the app is opened again, not for good. */
let hidden = false;
export function hideVoiceOffer() {
  hidden = true;
  tell();
}

const subscribe = (f: () => void) => { load(); listeners.add(f); return () => { listeners.delete(f); }; };
const now = () => ready;

/** true: set up. false: not set up. undefined: not known yet. */
export const useVoiceServer = () => useSyncExternalStore(subscribe, now, now);
const isAsking = () => asking > 0;
export const useVoiceServerAsking = () => useSyncExternalStore(subscribe, isAsking, isAsking);
const isHidden = () => hidden;
export const useVoiceOfferHidden = () => useSyncExternalStore(subscribe, isHidden, isHidden);
