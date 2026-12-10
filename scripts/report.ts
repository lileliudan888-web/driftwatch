import { readFileSync } from 'node:fs';
import { analyze } from '../src/core/analyze.js';
import type { ProjectState } from '../src/core/types.js';

/**
 * CLI renderer: `npm run report -- [path/to/snapshot.json]`.
 * The same engine the Forge app and the UI run, without a browser or a site —
 * useful for demos, screenshots of the text output, and CI-style checks.
 */
const path =
  process.argv[2] ?? new URL('../fixtures/pay-project.json', import.meta.url).pathname;
const state = JSON.parse(readFileSync(path, 'utf8')) as ProjectState;
const report = analyze(state);

console.log(`\n${report.projectName} (${report.projectKey}) — ${report.verdict.level.toUpperCase()}`);
console.log(report.verdict.headline);
console.log(
  `decisions ${report.stats.decisions} · structured ${report.stats.structuredDecisions} · open items ${report.stats.openWorkItems} · PRs ${report.stats.pullRequests}`,
);
console.log('');

for (const f of report.findings) {
  console.log(`[${f.severity}] ${f.title}`);
  console.log(`  rule ${f.ruleId} · score ${f.score}`);
  console.log(`  ${f.detail}`);
  console.log(`  → ${f.recommendation}`);
  console.log(`  ask: ${f.askPeople.join(', ')}`);
  for (const e of f.evidence) console.log(`    · ${e.label} — ${e.detail} (${e.url})`);
  console.log('');
}

console.log('Ledger');
for (const d of report.decisions) {
  console.log(
    `  ${d.decidedAt.slice(0, 10)}  ${(d.constraint?.kind ?? 'untyped').padEnd(18)} ${d.statement}${d.supersededBy ? '  [superseded]' : ''}`,
  );
}
console.log('');
