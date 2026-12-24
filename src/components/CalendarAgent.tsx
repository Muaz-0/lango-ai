// While Lango is open on the web and the learner turned meeting reminders on: one timer for the next moment
// that matters (ten minutes before a meeting, or just after one ends), then a notification from the browser.
// Renders nothing, calls nothing on the network, and does nothing at all for someone who has not connected
// a calendar and turned reminders on. It never turns the Live Coach on: the notification only opens Home.
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useStore } from '@/lib/store';
import { useCalendar } from '@/lib/calendarStore';
import { minutesUntil, nextWake, recapOf } from '@/lib/calendar';
import { showWebNotify, webNotify } from '@/lib/webNotify';
import { tr } from '@/lib/i18n';

export function CalendarAgent() {
  const { sessions } = useStore();
  const cal = useCalendar();
  const router = useRouter();
  const latest = useRef(sessions);
  useEffect(() => { latest.current = sessions; });
  const data = cal.data;
  const on = Platform.OS === 'web' && !!data?.notify && data.events.length > 0;
  const events = data?.events;
  useEffect(() => {
    if (!on || !events) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      const now = Date.now();
      const next = nextWake(events, now);
      if (!next) return;
      // A sleeping laptop wakes late: timers are checked again when they fire, never trusted.
      timer = setTimeout(() => {
        const at = Date.now();
        const open = () => { try { router.navigate('/home'); } catch {} };
        if (webNotify() === 'granted') {
          const name = next.event.title || tr('Your meeting');
          if (next.kind === 'remind' && at < next.event.start) {
            const n = minutesUntil(next.event.start, at);
            showWebNotify(n === 1 ? tr('{title} starts in 1 minute', { title: name }) : tr('{title} starts in {n} minutes', { title: name, n }), tr('Open Lango to turn on the Live Coach or rehearse first.'), `lango-meeting-${next.event.id}`, open);
          } else if (next.kind === 'recap') {
            const r = recapOf(next.event, latest.current);
            // Only when there is really something to read: a thing said well or a correction.
            if (r && (r.well || r.fix)) {
              showWebNotify(tr('After {title}', { title: name }), tr('Your short message is ready: one thing you said well and one to fix.'), `lango-recap-${next.event.id}`, open);
            }
          }
        }
        arm();
      }, Math.min(next.at - now, 6 * 60 * 60 * 1000));
    };
    arm();
    return () => { if (timer) clearTimeout(timer); };
  }, [on, events, router]);
  return null;
}
