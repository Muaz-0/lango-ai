// Vercel Web Analytics on the website: page views, countries, devices and where visitors came from,
// shown in the Vercel project's Analytics tab. No cookies and no personal data. It needs no package:
// Vercel serves the script itself once Web Analytics is turned on for the project.
// It loads only after the first screen is up and the phone is idle, so it never slows the app's start,
// and it counts one page view per visit.

let started = false;

export function startAnalytics() {
  if (started || typeof window === 'undefined') return;
  started = true;
  // Only sites on vercel.app count (the live site, and previews, which Vercel shows apart); local
  // builds and tests stay out of the numbers.
  if (!/\.vercel\.app$/.test(window.location.hostname)) return;
  const load = () => {
    const w = window as unknown as { va?: (...a: unknown[]) => void; vaq?: unknown[][] };
    w.va = w.va || ((...a: unknown[]) => { (w.vaq = w.vaq || []).push(a); });
    // One page view per visit, not one per tab switch: the app makes no network call when tabs change.
    w.va('pageview', { path: window.location.pathname });
    const s = document.createElement('script');
    s.src = '/_vercel/insights/script.js';
    s.defer = true;
    s.dataset.disableAutoTrack = '1';
    document.head.appendChild(s);
  };
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  setTimeout(() => (idle ? idle(load, { timeout: 5000 }) : load()), 4000);
}
