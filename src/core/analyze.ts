import type { Finding, ProjectState, RadarReport, Severity } from './types.js';
import { extractDecisions } from './extract.js';
import {
  apiFreezeDrift,
  deadlineDrift,
  dependencyDrift,
  ownerDrift,
  scopeCutDrift,
  silentSupersede,
  staleDecisions,
} from './rules.js';

const SEVERITY_ORDER: Record<Severity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export interface AnalyzeOptions {
  /** Override the "now" used for staleness; defaults to the snapshot time. */
  now?: string;
  /** Only return findings at or above this severity. */
  minSeverity?: Severity;
}

function verdictFor(findings: Finding[]): RadarReport['verdict'] {
  const high = findings.filter((f) => f.severity === 'critical' || f.severity === 'high').length;
  const medium = findings.filter((f) => f.severity === 'medium').length;
  const low = findings.filter((f) => f.severity === 'low').length;

  if (high > 0) {
    return {
      level: 'at-risk',
      headline: `${high} place${high === 1 ? '' : 's'} where the written decision and the live work disagree`,
    };
  }
  if (medium > 0) {
    return {
      level: 'watch',
      headline: `${medium} thing${medium === 1 ? '' : 's'} to settle before the next release`,
    };
  }
  if (low > 0) {
    return {
      level: 'aligned',
      headline: `No contradictions found; ${low} decision${low === 1 ? '' : 's'} worth re-confirming`,
    };
  }
  return { level: 'aligned', headline: 'Decisions and work agree' };
}

/** The single entry point every surface (Forge, MCP tool, CLI, UI) uses. */
export function analyze(state: ProjectState, options: AnalyzeOptions = {}): RadarReport {
  const extracted = extractDecisions(state);
  const supersede = silentSupersede(state, extracted);
  const decisions = supersede.decisions;

  const findings = [
    ...dependencyDrift(state, decisions),
    ...apiFreezeDrift(state, decisions),
    ...deadlineDrift(state, decisions),
    ...scopeCutDrift(state, decisions),
    ...supersede.findings,
    ...staleDecisions(state, decisions),
    ...ownerDrift(state, decisions),
  ];

  const seen = new Set<string>();
  const unique = findings.filter((f) => {
    const key = `${f.ruleId}:${f.decisionId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // A decision already reported as drifted does not also get the softer
  // "stale, please re-confirm" note — one decision, one headline.
  const driftedDecisions = new Set(
    unique.filter((f) => f.ruleId !== 'stale-decision').map((f) => f.decisionId),
  );
  const withoutNoise = unique.filter(
    (f) => f.ruleId !== 'stale-decision' || !driftedDecisions.has(f.decisionId),
  );

  const filtered = options.minSeverity
    ? withoutNoise.filter((f) => SEVERITY_ORDER[f.severity] <= SEVERITY_ORDER[options.minSeverity!])
    : withoutNoise;

  filtered.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity];
  });

  return {
    projectKey: state.projectKey,
    projectName: state.projectName,
    siteName: state.siteName,
    generatedAt: options.now ?? state.capturedAt,
    verdict: verdictFor(filtered),
    decisions,
    findings: filtered,
    stats: {
      decisions: decisions.length,
      structuredDecisions: decisions.filter((d) => d.constraint !== null).length,
      workItems: state.workItems.length,
      openWorkItems: state.workItems.filter((w) => w.statusCategory !== 'done').length,
      pullRequests: state.pullRequests.length,
      sourcesScanned: state.comments.length + state.pages.length,
    },
  };
}
