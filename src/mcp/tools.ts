import type { Severity } from '../core/types.js';
import {
  addRecordedDecision,
  buildRecordedDecision,
  loadReport,
} from '../forge/service.js';

/**
 * The same engine, as tools a Rovo custom agent (or any MCP client connected to
 * the app's Rovo MCP server) can call. Every tool returns read-only context
 * except `recordDecision`, which appends to the project's decision ledger.
 */

interface ActionRequest {
  payload?: Record<string, unknown>;
  context?: { cloudId?: string; siteUrl?: string; accountId?: string };
}

function projectKeyOf(req: ActionRequest, fallback = 'PAY'): string {
  const payloadKey = req.payload?.projectKey;
  return typeof payloadKey === 'string' && payloadKey.length > 0 ? payloadKey : fallback;
}

function siteNameOf(req: ActionRequest): string {
  return (req.context?.siteUrl ?? '').replace(/^https?:\/\//, '').replace(/\/$/, '');
}

async function reportFor(req: ActionRequest, minSeverity?: Severity) {
  return loadReport({
    projectKey: projectKeyOf(req),
    siteName: siteNameOf(req),
    cloudId: req.context?.cloudId,
    minSeverity,
  });
}

export const findDrift = async (req: ActionRequest) => {
  const minSeverity = (req.payload?.minSeverity as Severity | undefined) ?? 'medium';
  const report = await reportFor(req, minSeverity);
  return {
    projectKey: report.projectKey,
    verdict: report.verdict,
    generatedAt: report.generatedAt,
    findings: report.findings.map((finding) => ({
      id: finding.id,
      severity: finding.severity,
      title: finding.title,
      whatDrifted: finding.detail,
      doNext: finding.recommendation,
      ask: finding.askPeople,
      evidence: finding.evidence.map((e) => ({ label: e.label, url: e.url })),
    })),
  };
};

export const listDecisions = async (req: ActionRequest) => {
  const report = await reportFor(req);
  return {
    projectKey: report.projectKey,
    count: report.decisions.length,
    decisions: report.decisions.map((decision) => ({
      id: decision.id,
      statement: decision.statement,
      constraint: decision.constraint,
      decidedAt: decision.decidedAt,
      recordedIn: decision.source.label,
      source: decision.source.url,
      confidence: decision.confidence,
      supersededBy: decision.supersededBy,
      participants: decision.participants,
    })),
  };
};

export const explainFinding = async (req: ActionRequest) => {
  const report = await reportFor(req);
  const id = String(req.payload?.findingId ?? '');
  const finding = report.findings.find((f) => f.id === id);
  if (!finding) {
    return {
      found: false,
      message: `No finding ${id} in ${report.projectKey}. Call findDrift first to get current ids.`,
    };
  }
  const decision = report.decisions.find((d) => d.id === finding.decisionId);
  return {
    found: true,
    finding,
    decision: decision
      ? {
          statement: decision.statement,
          quote: decision.quote,
          decidedAt: decision.decidedAt,
          source: decision.source,
          participants: decision.participants,
        }
      : null,
  };
};

export const recordDecision = async (req: ActionRequest) => {
  const projectKey = projectKeyOf(req);
  const entry = buildRecordedDecision(req.payload ?? {}, {
    projectKey,
    author: req.context?.accountId ?? 'rovo-agent',
  });
  const ledger = await addRecordedDecision(entry);
  return {
    recorded: true,
    projectKey,
    decision: entry,
    ledgerSize: ledger.length,
  };
};
