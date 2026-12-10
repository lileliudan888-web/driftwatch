import { describe, expect, it } from 'vitest';
import fixture from '../fixtures/pay-project.json';
import { analyze } from '../src/core/analyze.js';
import type { ProjectState } from '../src/core/types.js';

const state = fixture as unknown as ProjectState;
const report = analyze(state);

describe('analyze on the demo snapshot', () => {
  it('reads the seven decisions in the snapshot', () => {
    expect(report.decisions).toHaveLength(7);
    expect(report.stats.structuredDecisions).toBe(7);
  });

  it('reaches an at-risk verdict with one finding per drift', () => {
    expect(report.verdict.level).toBe('at-risk');
    expect(report.findings.map((f) => f.ruleId).sort()).toEqual([
      'api-freeze-drift',
      'deadline-drift',
      'dependency-drift',
      'owner-drift',
      'scope-cut-drift',
      'silent-supersede',
      'stale-decision',
    ]);
  });

  it('puts the three high-severity contradictions first', () => {
    const high = report.findings.filter((f) => f.severity === 'high');
    expect(high).toHaveLength(3);
    expect(report.findings.slice(0, 3).every((f) => f.severity === 'high')).toBe(true);
  });

  it('marks the superseded deadline decision instead of reporting it twice', () => {
    const superseded = report.decisions.filter((d) => d.supersededBy);
    expect(superseded).toHaveLength(1);
    const deadlineFindings = report.findings.filter((f) => f.ruleId === 'deadline-drift');
    expect(deadlineFindings).toHaveLength(1);
    expect(deadlineFindings[0]?.detail).toContain('18 Dec 2026');
  });

  it('cites evidence for every finding', () => {
    for (const finding of report.findings) {
      expect(finding.evidence.length).toBeGreaterThanOrEqual(2);
      expect(finding.recommendation.length).toBeGreaterThan(20);
    }
  });

  it('is deterministic', () => {
    expect(JSON.stringify(analyze(state))).toBe(JSON.stringify(report));
  });

  it('can filter to high and above', () => {
    expect(analyze(state, { minSeverity: 'high' }).findings).toHaveLength(3);
  });
});
