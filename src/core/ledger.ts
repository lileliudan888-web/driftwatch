import type { CommentRecord, Constraint } from './types.js';

/**
 * Decisions a person records from inside Driftwatch. They are written back in
 * the same `:::decision` block that teams use in Confluence, so a decision made
 * in the app is readable by the same parser — one ledger, two doors.
 */
export interface RecordedDecision {
  id: string;
  projectKey: string;
  statement: string;
  constraint: Constraint | null;
  decidedAt: string;
  author: string;
  scope: string[];
}

export const RECORDED_WORK_ITEM = 'DRIFTWATCH-LEDGER';
export const RECORDED_SOURCE_URL = 'https://driftwatch.local/ledger';

export function toDecisionBlock(entry: RecordedDecision): string {
  const lines = [':::decision', `statement: ${entry.statement}`];
  const constraint = entry.constraint;
  if (constraint) {
    lines.push(`kind: ${constraint.kind}`);
    switch (constraint.kind) {
      case 'deadline':
        lines.push(`date: ${constraint.date}`);
        if (constraint.target) lines.push(`target: ${constraint.target}`);
        break;
      case 'api-freeze':
        lines.push(`surface: ${constraint.surface}`);
        lines.push(`labels: ${constraint.labels.join(',')}`);
        break;
      case 'no-new-dependency':
        lines.push(`ecosystems: ${constraint.ecosystems.join(',')}`);
        break;
      case 'scope-cut':
        lines.push(`item: ${constraint.item}`);
        if (constraint.target) lines.push(`target: ${constraint.target}`);
        break;
      case 'owner':
        lines.push(`subject: ${constraint.subject}`);
        lines.push(`owner: ${constraint.person}`);
        break;
    }
  }
  if (entry.scope.length > 0) lines.push(`scope: ${entry.scope.join(',')}`);
  lines.push(`decided-at: ${entry.decidedAt}`, ':::');
  return lines.join('\n');
}

/** Present a recorded decision to the analyser as if it were a comment. */
export function toCommentRecord(entry: RecordedDecision): CommentRecord {
  return {
    id: `recorded-${entry.id}`,
    workItemKey: RECORDED_WORK_ITEM,
    body: toDecisionBlock(entry),
    author: entry.author,
    createdAt: entry.decidedAt,
    url: RECORDED_SOURCE_URL,
  };
}
