// Canonical lifecycle enforcement. The machine is loaded from 00_GOVERNANCE/STATE_MACHINE.json at
// runtime (never re-typed here), so a governance amendment takes effect without code changes.
import { GOVERNANCE, BusError } from '@book-factory/bus-protocol';

export class StateMachine {
  constructor(doc) {
    this.doc = doc;
    this.version = doc.state_machine_version;
    this.states = new Map(doc.states.map((s) => [s.id, s]));
    this.transitions = doc.transitions;
    this.policy = doc.policy;
  }

  static async load(storage) { return new StateMachine(await storage.readJson(GOVERNANCE.stateMachine)); }

  isTerminal(state) { return !!this.states.get(state)?.terminal; }

  find(from, to, trigger = null) {
    const matches = this.transitions.filter((t) => (t.from === from || t.from === '*') && t.to === to && (!trigger || t.trigger === trigger));
    return matches.find((t) => t.from === from) ?? matches[0] ?? null;
  }

  assert(from, to, trigger = null) {
    if (!this.states.has(from) || !this.states.has(to)) throw new BusError('E803', `unknown state ${from} -> ${to}`);
    const t = this.find(from, to, trigger);
    if (!t) throw new BusError('E803', `${from} -> ${to}${trigger ? ` (${trigger})` : ''} is not a transition in STATE_MACHINE.json v${this.version}`, { evidence: JSON.stringify({ from, to, trigger }) });
    return t;
  }

  outgoing(from) { return this.transitions.filter((t) => t.from === from || t.from === '*'); }
}

export const STAGE_STATES = Object.freeze({
  extract: { queued: 'QUEUED_EXTRACT', running: 'EXTRACTING', done: 'EXTRACTED', failed: 'EXTRACT_FAILED', next: 'validate' },
  validate: { queued: 'QUEUED_VALIDATE', running: 'VALIDATING', done: 'VALIDATED', failed: 'VALIDATE_FAILED', next: 'compose', upstream: 'extract' },
  compose: { queued: 'QUEUED_COMPOSE', running: 'COMPOSING', done: 'COMPOSED', failed: 'COMPOSE_FAILED', next: 'render', upstream: 'validate' },
  render: { queued: 'QUEUED_RENDER', running: 'RENDERING', done: 'RENDERED', failed: 'RENDER_FAILED', next: 'qa', upstream: 'compose' },
  qa: { queued: 'QUEUED_QA', running: 'QA_RUNNING', done: null, failed: null, next: 'publish' },
});

export const stageOfState = (state) => Object.entries(STAGE_STATES).find(([, s]) => Object.values(s).includes(state))?.[0] ?? null;

export const REVIEW_DECISION_TARGET = Object.freeze({
  reextract: 'QUEUED_EXTRACT', revalidate: 'QUEUED_VALIDATE', recompose: 'QUEUED_COMPOSE', rerender: 'QUEUED_RENDER', reqa: 'QUEUED_QA', cancel: 'CANCELLED',
});

export const PRIORITY_RANK = Object.freeze({ rush: 0, high: 1, normal: 2, low: 3 });
