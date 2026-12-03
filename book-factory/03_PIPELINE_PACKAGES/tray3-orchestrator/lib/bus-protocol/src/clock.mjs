// Injectable clocks. Every timestamp written to a contract document uses
// isoSeconds(): UTC, second precision, trailing Z (schema iso8601_utc).

export function isoSeconds(date) {
  return new Date(date).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export class RealClock {
  now() { return new Date(); }
  iso() { return isoSeconds(this.now()); }
  async sleep(ms) { await new Promise((r) => setTimeout(r, ms)); }
}

// Deterministic clock for tests and simulations: time only moves when told to.
// sleep() advances virtual time instantly so backoff schedules can be verified
// without waiting minutes of wall-clock time.
export class VirtualClock {
  constructor(start = '2026-12-01T09:00:00Z') { this.t = new Date(start).getTime(); }
  now() { return new Date(this.t); }
  iso() { return isoSeconds(this.t); }
  advance(ms) { this.t += ms; return this.now(); }
  advanceTo(date) { const target = new Date(date).getTime(); if (target > this.t) this.t = target; return this.now(); }
  async sleep(ms) { this.t += ms; }
}

export const minutes = (n) => n * 60_000;
