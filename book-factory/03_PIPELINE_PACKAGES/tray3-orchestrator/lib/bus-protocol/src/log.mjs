// Append-only JSONL logs, one file per job per agent (ARCHITECTURE.md §10.4).
// No PII: callers log identifiers, codes and measurements only.
export class JsonlLogger {
  constructor({ storage, agent, files = [], clock, echo = false }) {
    this.storage = storage;
    this.agent = agent;
    this.files = files;
    this.clock = clock;
    this.echo = echo;
  }

  child(extraFiles = []) {
    return new JsonlLogger({ storage: this.storage, agent: this.agent, files: [...this.files, ...extraFiles], clock: this.clock, echo: this.echo });
  }

  async write(level, event, data = {}) {
    const rec = { ts: this.clock ? this.clock.iso() : new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), level, agent: this.agent, event, ...data };
    const line = JSON.stringify(rec) + '\n';
    for (const f of this.files) await this.storage.append(f, line);
    if (this.echo) process.stderr.write(`[${rec.agent}] ${level.toUpperCase()} ${event} ${data.job_id ?? ''} ${data.detail ?? ''}\n`);
    return rec;
  }

  info(event, data) { return this.write('info', event, data); }
  warn(event, data) { return this.write('warn', event, data); }
  error(event, data) { return this.write('error', event, data); }
}
