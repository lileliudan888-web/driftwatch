import Resolver from '@forge/resolver';
import type { Severity } from '../core/types.js';
import {
  addRecordedDecision,
  buildRecordedDecision,
  listRecordedDecisions,
  loadReport,
} from './service.js';

interface Context {
  cloudId?: string;
  siteUrl?: string;
  accountId?: string;
  extension?: { project?: { key?: string }; issue?: { key?: string } };
}

function projectKeyFrom(context: Context, payload?: { projectKey?: string }): string {
  const key = payload?.projectKey ?? context.extension?.project?.key;
  if (!key) throw new Error('Driftwatch needs a project key to read decisions.');
  return key;
}

function siteNameFrom(context: Context): string {
  const url = context.siteUrl ?? '';
  return url.replace(/^https?:\/\//, '').replace(/\/$/, '');
}

const resolver = new Resolver();

resolver.define('getRadar', async (req) => {
  const context = (req.context ?? {}) as Context;
  const payload = (req.payload ?? {}) as { projectKey?: string; minSeverity?: Severity };
  return loadReport({
    projectKey: projectKeyFrom(context, payload),
    siteName: siteNameFrom(context),
    cloudId: context.cloudId,
    minSeverity: payload.minSeverity,
  });
});

resolver.define('getLedger', async (req) => {
  const context = (req.context ?? {}) as Context;
  const projectKey = projectKeyFrom(context, req.payload as { projectKey?: string });
  const [report, recorded] = await Promise.all([
    loadReport({ projectKey, siteName: siteNameFrom(context), cloudId: context.cloudId }),
    listRecordedDecisions(projectKey),
  ]);
  return { decisions: report.decisions, recorded };
});

resolver.define('recordDecision', async (req) => {
  const context = (req.context ?? {}) as Context;
  const payload = (req.payload ?? {}) as Record<string, unknown>;
  const projectKey = projectKeyFrom(context, payload as { projectKey?: string });
  const entry = buildRecordedDecision(payload, {
    projectKey,
    author: context.accountId ?? 'unknown',
  });
  await addRecordedDecision(entry);
  return loadReport({ projectKey, siteName: siteNameFrom(context), cloudId: context.cloudId });
});

export const handler = resolver.getDefinitions();
