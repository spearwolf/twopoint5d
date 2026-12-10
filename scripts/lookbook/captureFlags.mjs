// The flags both lookbook generators read — --only, --url, --headed and --timeout —, without a
// browser, so the specs of their parsers can import them.

export const DEFAULT_TIMEOUT_MS = 30_000;

/** The `parseArgs()` options of --only, --url, --headed and --timeout; a generator adds its own beside them. */
export const CAPTURE_FLAGS = /** @type {const} */ ({
  only: {type: 'string'},
  url: {type: 'string'},
  headed: {type: 'boolean', default: false},
  timeout: {type: 'string'},
});

/**
 * @param {{only?: string, url?: string, headed?: boolean, timeout?: string}} values what `parseArgs()` read for CAPTURE_FLAGS
 * @returns {{only: string[] | undefined, url: string | undefined, headed: boolean, timeoutMs: number}}
 */
export function readCaptureFlags(values) {
  const timeoutMs = values.timeout === undefined ? DEFAULT_TIMEOUT_MS : Number(values.timeout);
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new Error(`--timeout: expected a positive whole number of milliseconds, got ${JSON.stringify(values.timeout)}`);
  }
  return {
    only: values.only
      ?.split(',')
      .map((name) => name.trim())
      .filter(Boolean),
    url: values.url?.replace(/\/+$/, ''),
    headed: values.headed ?? false,
    timeoutMs,
  };
}
