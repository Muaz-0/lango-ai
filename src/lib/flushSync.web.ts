// Applies a state change to the page right away, so a browser-only step that must happen inside the
// same tap (like starting a video with sound) can use the new elements.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const dom = require('react-dom') as { flushSync<R>(fn: () => R): R };

export const flushSync = dom.flushSync;
