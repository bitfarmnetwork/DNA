// Backoff schedules.
//  - Stage retries (STATE_MACHINE.json policy.retry_policy): 3 attempts, 5/15/45 minutes.
//  - Orchestrator internal operations (AGENT_05 §4.4): 3 attempts, 1 minute apart.
//  - Transport calls (Drive API 429/5xx, network resets): exponential with full jitter.
import { minutes } from './clock.mjs';

export const STAGE_BACKOFF_MINUTES = Object.freeze([5, 15, 45]);
export const STAGE_MAX_ATTEMPTS = 3;
export const INTERNAL_BACKOFF_MS = Object.freeze([minutes(1), minutes(1), minutes(1)]);

export function stageBackoffMs(retryCount) {
  const i = Math.min(Math.max(retryCount, 0), STAGE_BACKOFF_MINUTES.length - 1);
  return minutes(STAGE_BACKOFF_MINUTES[i]);
}

export function exponentialDelayMs(attempt, { baseMs = 500, maxMs = 32_000, factor = 2, jitter = true, random = Math.random } = {}) {
  const ceiling = Math.min(maxMs, baseMs * factor ** attempt);
  return jitter ? Math.round(ceiling / 2 + random() * (ceiling / 2)) : ceiling;
}

export function isTransientError(err) {
  const status = err?.status ?? err?.code ?? err?.response?.status;
  if ([408, 425, 429, 500, 502, 503, 504].includes(Number(status))) return true;
  if (Number(status) === 403) {
    const reason = err?.errors?.[0]?.reason ?? err?.response?.data?.error?.errors?.[0]?.reason;
    return ['rateLimitExceeded', 'userRateLimitExceeded', 'backendError'].includes(reason);
  }
  return ['ECONNRESET', 'ETIMEDOUT', 'EAI_AGAIN', 'ECONNREFUSED', 'EPIPE', 'UND_ERR_SOCKET'].includes(err?.code);
}

// Retry fn with exponential backoff while isRetryable(err) holds.
export async function withBackoff(fn, {
  retries = 5, isRetryable = isTransientError, sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  onRetry = () => {}, delay = exponentialDelayMs, ...delayOpts
} = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (attempt >= retries || !isRetryable(err)) throw err;
      const ms = delay(attempt, delayOpts);
      onRetry({ attempt: attempt + 1, delayMs: ms, error: err });
      await sleep(ms);
    }
  }
}
