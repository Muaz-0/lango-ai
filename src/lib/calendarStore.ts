// The learner's saved calendar: the meetings Lango last read, when it read them, and the reminder choice.
// Kept on this device only. It is not part of the account and is never uploaded: the titles of someone's
// meetings are theirs (and often name other people), so they do not leave the device.
import { useEffect, useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { cleanEvents, type CalEvent } from './calendar';
import { calendarAvailable } from './googleCalendar';

const KEY = 'lango:calendar';
const OFFER_KEY = 'lango:calendar-offer';

export type CalendarData = {
  v: 1;
  source: 'google';
  connectedAt: number;
  /** When the meetings were last read from the calendar. */
  fetchedAt: number;
  events: CalEvent[];
  /** Remind before meetings with a notification from the browser, while Lango is open. Off until turned on. */
  notify?: boolean;
  /** Meetings whose short message on Home was closed. */
  closed?: string[];
};

type State = { loaded: boolean; data: CalendarData | null; /** The offer to connect on Home was closed. */ offerClosed: boolean };
let state: State = { loaded: false, data: null, offerClosed: false };
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => { state = { ...state, ...patch }; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snapshot = () => state;

let loading: Promise<void> | null = null;
/** One read of this device's storage, the first time something asks. No network. */
export function loadCalendar(): Promise<void> {
  loading ??= (async () => {
    // Where the calendar cannot be connected (phone builds, a copy without the Google id) there is nothing to read.
    if (!calendarAvailable) { set({ loaded: true }); return; }
    let data: CalendarData | null = null;
    let offerClosed = false;
    try {
      const [raw, offer] = await Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(OFFER_KEY)]);
      offerClosed = offer === 'closed';
      const v = raw ? JSON.parse(raw) : null;
      if (v && v.v === 1 && v.source === 'google') {
        data = { v: 1, source: 'google', connectedAt: Number(v.connectedAt) || 0, fetchedAt: Number(v.fetchedAt) || 0, events: cleanEvents(v.events), notify: v.notify === true, closed: Array.isArray(v.closed) ? v.closed.filter((x: unknown) => typeof x === 'string') : [] };
      }
    } catch {}
    set({ loaded: true, data, offerClosed });
  })();
  return loading;
}

export const getCalendar = () => state.data;

export function useCalendar() {
  useEffect(() => { loadCalendar(); }, []);
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

function write(data: CalendarData | null) {
  set({ data, loaded: true });
  (data ? AsyncStorage.setItem(KEY, JSON.stringify(data)) : AsyncStorage.removeItem(KEY)).catch(() => {});
}

/** Saves the meetings just read. The reminder choice and closed messages are kept across updates. */
export function saveMeetings(events: CalEvent[], now = Date.now()) {
  const old = state.data;
  const ids = new Set(events.map((e) => e.id));
  write({ v: 1, source: 'google', connectedAt: old?.connectedAt || now, fetchedAt: now, events, notify: old?.notify === true, closed: (old?.closed || []).filter((id) => ids.has(id)) });
}

export function setCalendarNotify(on: boolean) {
  if (state.data) write({ ...state.data, notify: on });
}

/** The short message for this meeting was read and closed. */
export function closeMeeting(id: string) {
  const d = state.data;
  if (d && !(d.closed || []).includes(id)) write({ ...d, closed: [...(d.closed || []), id].slice(-60) });
}

/** Disconnect, or erase everything: the saved meetings leave this device. */
export function clearCalendar() {
  write(null);
}

export function closeOffer() {
  set({ offerClosed: true });
  AsyncStorage.setItem(OFFER_KEY, 'closed').catch(() => {});
}
