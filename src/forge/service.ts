import { analyze } from '../core/analyze.js';
import { toCommentRecord, type RecordedDecision } from '../core/ledger.js';
import type { Constraint, ProjectState, RadarReport, Severity } from '../core/types.js';
import { ForgeDataSource, type RadarDataSource } from './data-source.js';
import { DecisionStore } from './store.js';

const store = new DecisionStore();

export interface LoadOptions {
  projectKey: string;
  siteName: string;
  cloudId?: string;
  dataSource?: RadarDataSource;
  minSeverity?: Severity;
}

/** Assemble the snapshot (live sources + decisions recorded in the app) and analyse it. */
export async function loadReport(options: LoadOptions): Promise<RadarReport> {
  const dataSource =
    options.dataSource ?? new ForgeDataSource(options.siteName, options.cloudId ?? '');
  const [state, recorded] = await Promise.all([
    dataSource.load(options.projectKey),
    store.list(options.projectKey).catch(() => [] as RecordedDecision[]),
  ]);

  const withLedger: ProjectState = {
    ...state,
    projectName: state.projectName || options.projectKey,
    comments: [...state.comments, ...recorded.map(toCommentRecord)],
  };

  return analyze(withLedger, { minSeverity: options.minSeverity });
}

export async function addRecordedDecision(
  entry: RecordedDecision,
): Promise<RecordedDecision[]> {
  return store.add(entry);
}

export function listRecordedDecisions(projectKey: string): Promise<RecordedDecision[]> {
  return store.list(projectKey);
}

/** Turn a form/agent payload into a decision the ledger can store and re-read. */
export function constraintFromPayload(payload: Record<string, unknown>): Constraint | null {
  switch (String(payload.kind ?? '')) {
    case 'deadline':
      return {
        kind: 'deadline',
        date: String(payload.date ?? ''),
        target: payload.target ? String(payload.target) : null,
      };
    case 'api-freeze':
      return {
        kind: 'api-freeze',
        surface: String(payload.surface ?? 'api'),
        labels: String(payload.labels ?? 'api')
          .split(',')
          .map((l) => l.trim())
          .filter(Boolean),
      };
    case 'no-new-dependency':
      return {
        kind: 'no-new-dependency',
        ecosystems: String(payload.ecosystems ?? '')
          .split(',')
          .map((e) => e.trim())
          .filter(Boolean),
      };
    case 'scope-cut':
      return {
        kind: 'scope-cut',
        item: String(payload.item ?? '').toLowerCase(),
        target: payload.target ? String(payload.target) : null,
      };
    case 'owner':
      return {
        kind: 'owner',
        subject: String(payload.subject ?? '').toLowerCase(),
        person: String(payload.person ?? '').toLowerCase(),
      };
    default:
      return null;
  }
}

export function buildRecordedDecision(
  payload: Record<string, unknown>,
  meta: { projectKey: string; author: string },
): RecordedDecision {
  const statement = String(payload.statement ?? '').trim();
  if (statement.length < 8) {
    throw new Error('A decision needs a sentence someone can act on.');
  }
  return {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    projectKey: meta.projectKey,
    statement,
    constraint: constraintFromPayload(payload),
    decidedAt: new Date().toISOString(),
    author: meta.author,
    scope: String(payload.scope ?? '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  };
}
