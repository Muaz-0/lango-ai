// Phones have no tap rules for playing media, so the change can simply happen.
export function flushSync<R>(fn: () => R): R {
  return fn();
}
