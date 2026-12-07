#!/usr/bin/env node
// Fails the build when coverage drops below the gate the README promises.
import { readFileSync } from 'node:fs';

const THRESHOLDS = { statements: 70, branches: 60, functions: 70, lines: 70 };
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
