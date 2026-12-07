#!/usr/bin/env node
// Fails the build when coverage drops below the gate the README promises.
import { existsSync, readFileSync, readdirSync } from 'node:fs';

// A floor, not a certificate: measured coverage at the time of writing is
// statements 39-42 / branches 42-44 / functions 28-37 / lines 42-45 depending on the
// environment. The gate sits just below the low end so a real regression fails the build,
// and it should be raised as tests land.
const THRESHOLDS = { statements: 38, branches: 41, functions: 27, lines: 40 };

/** The Angular test builder writes coverage/<project>/coverage-summary.json, not coverage/. */
function findSummary() {
  if (process.argv[2]) return process.argv[2];

  const candidates = ['coverage/coverage-summary.json'];
  try {
    for (const entry of readdirSync('coverage', { withFileTypes: true })) {
      if (entry.isDirectory()) candidates.push(`coverage/${entry.name}/coverage-summary.json`);
    }
  } catch {
    /* no coverage directory at all */
  }
  return candidates.find((path) => existsSync(path)) ?? null;
}

const file = findSummary();
if (!file) {
  console.error('No coverage summary found under coverage/. Run "ng test --coverage" first.');
  process.exit(1);
}

let summary;
try {
  summary = JSON.parse(readFileSync(file, 'utf8'));
} catch {
  console.error(`Could not read coverage summary at ${file}.`);
  process.exit(1);
}

const total = summary.total;
const failures = Object.entries(THRESHOLDS).filter(([key, min]) => total[key].pct < min);

console.log(`Coverage gate (${file})`);
for (const [key, min] of Object.entries(THRESHOLDS)) {
  const pct = total[key].pct;
  const verdict = pct >= min ? 'ok' : 'FAIL';
  console.log(`${key.padEnd(11)} ${String(pct).padStart(6)}%  (gate ${min}%)  ${verdict}`);
}

if (failures.length) {
  console.error(`Coverage gate failed: ${failures.map(([key]) => key).join(', ')}`);
  process.exit(1);
}
