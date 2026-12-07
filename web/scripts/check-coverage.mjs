#!/usr/bin/env node
// Fails the build when coverage drops below the gate the README promises.
import { readFileSync } from 'node:fs';

// A floor, not a certificate: measured coverage at the time of writing is
// statements 39.1 / branches 42.5 / functions 28.6 / lines 43.5. The gate sits just
// below that so a regression fails the build, and it should be raised as tests land.
const THRESHOLDS = { statements: 38, branches: 41, functions: 27, lines: 42 };
const FILE = process.argv[2] ?? 'coverage/coverage-summary.json';

let summary;
try {
  summary = JSON.parse(readFileSync(FILE, 'utf8'));
} catch {
  console.error(`No coverage summary at ${FILE}. Run "ng test --coverage" first.`);
  process.exit(1);
}

const total = summary.total;
const failures = Object.entries(THRESHOLDS).filter(([key, min]) => total[key].pct < min);

for (const [key, min] of Object.entries(THRESHOLDS)) {
  const pct = total[key].pct;
  console.log(`${key.padEnd(11)} ${String(pct).padStart(6)}%  (gate ${min}%)  ${pct >= min ? 'ok' : 'FAIL'}`);
}

if (failures.length) {
  console.error(`Coverage gate failed: ${failures.map(([key]) => key).join(', ')}`);
  process.exit(1);
}
