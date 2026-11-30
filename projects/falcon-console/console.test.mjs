#!/usr/bin/env node
/**
 * console.test.mjs
 *
 * Automated functional and structural tests for the FALCON-01 Telemetry Console.
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSnapshot } from './build-snapshot.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const snapshotPath = path.join(DIR, 'falcon-snapshot.json');
const htmlPath = path.join(DIR, 'index.html');

const live = buildSnapshot();
assert.ok(live.counts.skills >= 24, `Expected >= 24 skills, got ${live.counts.skills}`);
assert.equal(live.counts.roles, 5, 'Expected 5 specialist role profiles');
assert.ok(live.counts.missions_total >= 2, 'Expected >= 2 registered missions');
assert.ok(live.counts.memory_approved >= 2, 'Expected >= 2 approved institutional memory entries');
assert.ok(live.counts.memory_inbox >= 1, 'Expected >= 1 quarantined inbox candidate');

const savedSnapshot = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
assert.deepEqual(savedSnapshot, live, 'falcon-snapshot.json must match live repository state');

const html = fs.readFileSync(htmlPath, 'utf8');
assert.match(html, /id="falcon-inline-snapshot"/, 'index.html must embed synchronized inline snapshot');
assert.match(html, /id="stress-toggle"/, 'index.html must include break-ui worst-case stress toggle');
assert.match(html, /prefers-reduced-motion:\s*reduce/, 'index.html must honor prefers-reduced-motion');
assert.match(html, /@media\s*\(hover:\s*hover\)/, 'index.html must guard hover styles for mobile touch');

console.log('falcon-console test suite PASSED (snapshot parity, 24 skills, 5 roles, a11y/motion guards verified).');
