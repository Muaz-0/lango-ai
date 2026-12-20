// How a failed request to the Lango API is explained to the learner, and when it is worth
// trying once more. No runtime imports, so the unit tests can run it directly.
//
// The messages are the English keys that FriendlyError translates. Each one says what actually
// went wrong, so a screenshot of an error tells us where to look.

export type FailKind = 'network' | 'offline' | 'timeout' | 'protected' | 'too_large' | 'server' | 'http';

export type Failure = { kind: FailKind; message: string; code?: string; status?: number };

export const MESSAGES = {
  network: 'No connection to the coach. Check your internet and try again.',
  offline: 'You are offline. Connect to the internet and try again.',
  timeout: 'That took too long. Check your connection and try again.',
  slow: 'The coach took too long to answer. Please try again.',
  protected: 'This preview link is protected by Vercel. Sign in to Vercel in this browser, or open the main Lango link.',
  tooLarge: 'This recording is too large to send. Please try a shorter take.',
  server: 'The coach server had a problem. Please try again.',
  generic: 'Something went wrong. Please try again.',
} as const;

/**
 * Vercel refuses request bodies over 4.5 MB before our code runs (measured: 4.13 MB reached the
 * function, 4.3 MiB came back 413 FUNCTION_PAYLOAD_TOO_LARGE). Stay a little under it.
 */
export const MAX_BODY_BYTES = 4_400_000;

/** A non-OK HTTP answer. `data` is the parsed JSON body ({} when it was not JSON), `text` the raw body. */
export function fromResponse(status: number, data: any, text = ''): Failure {
  const code = typeof data?.code === 'string' ? data.code : undefined;
  // Our own API always answers with { error }: show it as is.
  if (typeof data?.error === 'string' && data.error) return { kind: status >= 500 ? 'server' : 'http', message: data.error, code, status };
  // A Vercel preview with Deployment Protection, opened without a Vercel login.
  if (status === 401 && (/Vercel Authentication|Protected deployment/i.test(text) || data?.error?.code === '401')) {
    return { kind: 'protected', message: MESSAGES.protected, code: 'protected', status };
  }
  if (status === 413 || /FUNCTION_PAYLOAD_TOO_LARGE/.test(text)) return { kind: 'too_large', message: MESSAGES.tooLarge, code: 'too_large', status };
  if (status === 504 || /FUNCTION_INVOCATION_TIMEOUT/.test(text)) return { kind: 'timeout', message: MESSAGES.slow, code: 'server_timeout', status };
  if (status >= 500) return { kind: 'server', message: MESSAGES.server, code: code || 'server', status };
  return { kind: 'http', message: MESSAGES.generic, code, status };
}

/** fetch() itself failed (no HTTP answer at all). */
export function fromThrown(e: any, online: boolean | undefined): Failure {
  if (e?.name === 'AbortError') return { kind: 'timeout', message: MESSAGES.timeout, code: 'timeout' };
  if (online === false) return { kind: 'offline', message: MESSAGES.offline, code: 'offline' };
  return { kind: 'network', message: MESSAGES.network, code: 'network' };
}

/** Worth one more try: the request never got an answer (a dropped mobile connection, a page put to sleep). */
export const retryable = (f: Failure) => f.kind === 'network' || f.kind === 'offline';

/** A short id that ties the app's error to the server log line. Not derived from anything personal. */
export function newRequestId(): string {
  const a = Math.random().toString(36).slice(2, 8);
  const b = Date.now().toString(36).slice(-4);
  return `${b}${a}`;
}

/** "Ref 1a2b3c · transcribe · 413": shown in small print under an error. */
export function refLine(rid: string, path: string, f: Pick<Failure, 'status' | 'kind'>) {
  return `${rid} · ${path.replace(/^\/api\//, '')} · ${f.status ?? f.kind}`;
}
