import type {
  CommentRecord,
  Decision,
  PageRecord,
  ProjectState,
} from './types.js';
import { parseConstraint, type ParseContext } from './constraints.js';
import { shortHash, splitSentences, truncate } from './text.js';

interface Cue {
  re: RegExp;
  weight: number;
}

/**
 * Language that marks a decision. Weights are deliberately conservative:
 * hedged language ("I think we should") scores below the 0.5 threshold and
 * never reaches the ledger, because a false decision is worse than a missing one.
 */
const CUES: Cue[] = [
  { re: /\bwe(?:'ve| have)?\s+decided\b/i, weight: 0.95 },
  { re: /\bdecision\s*[:—-]/i, weight: 0.95 },
  { re: /\bdecided\s+(?:to|that|on)\b/i, weight: 0.9 },
  { re: /\b(?:agreed|agreement)\b[^.]{0,40}\b(?:to|on|that)\b/i, weight: 0.88 },
  { re: /\bwe(?:'re| are)\s+going\s+with\b/i, weight: 0.85 },
  { re: /\bfinal\s+call\b/i, weight: 0.82 },
  { re: /\bwe(?:'ll| will)\s+(?:not|no longer)\b/i, weight: 0.75 },
  { re: /\bwe(?:'re| are)\s+(?:cutting|dropping|deferring|removing|punting)\b/i, weight: 0.9 },
  { re: /\bdri\s+(?:for|is|=)\b/i, weight: 0.85 },
  { re: /\blet'?s\s+(?:go\s+with|use|keep|switch\s+to|not)\b/i, weight: 0.7 },
  { re: /\bi\s+think\s+we\s+should\b/i, weight: 0.3 },
  { re: /\bmaybe\s+we\b/i, weight: 0.15 },
];

const DECISION_THRESHOLD = 0.5;

export function cueConfidence(sentence: string): number {
  let best = 0;
  for (const cue of CUES) {
    if (cue.re.test(sentence) && cue.weight > best) best = cue.weight;
  }
  return best;
}

/** Pull the account handles a sentence mentions, so we can say who to ask. */
export function mentionedPeople(text: string): string[] {
  const out = new Set<string>();
  for (const match of text.matchAll(/@([\w.-]{2,40})/g)) {
    out.add(match[1]!.toLowerCase());
  }
  return [...out];
}

function cleanStatement(sentence: string): string {
  let s = sentence.trim();
  s = s.replace(/^decision\s*[:—-]\s*/i, '');
  s = s.replace(/^we(?:'ve| have)?\s+decided\s+(?:to|that|on)\s+/i, '');
  s = s.replace(/^we(?:'re| are)\s+going\s+with\s+/i, '');
  s = s.replace(/^(?:and|so|ok|okay|also)[,:]?\s+/i, '');
  s = s.replace(/[.!?]+$/, '');
  if (s.length === 0) return sentence.trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

interface StructuredBlock {
  statement: string;
  fields: Record<string, string>;
}

/** Read `:::decision` … `:::` blocks used by teams that keep a written ledger. */
export function parseStructuredBlocks(body: string): StructuredBlock[] {
  const blocks: StructuredBlock[] = [];
  const re = /(?::::decision|\[decision\])([\s\S]*?)(?:::|\[\/decision\])/gi;
  for (const match of body.matchAll(re)) {
    const inner = match[1] ?? '';
    const fields: Record<string, string> = {};
    const lines: string[] = [];
    for (const rawLine of inner.split(/\n+/)) {
      const line = rawLine.trim();
      if (!line) continue;
      const kv = line.match(/^([a-z][a-z-]{1,20})\s*:\s*(.+)$/i);
      if (kv) {
        fields[kv[1]!.toLowerCase()] = (kv[2] ?? '').trim();
      } else {
        lines.push(line);
      }
    }
    const statement = (fields.statement ?? lines.join(' ')).trim();
    if (statement) blocks.push({ statement, fields });
  }
  return blocks;
}

function contextFor(state: ProjectState): ParseContext {
  return {
    labels: [...new Set(state.workItems.flatMap((w) => w.labels.map((l) => l.toLowerCase())))],
    versions: [...new Set(state.releases.map((r) => r.name.toLowerCase()))],
    issueKeys: state.workItems.map((w) => w.key),
  };
}

function decisionFromBlock(
  block: StructuredBlock,
  source: Decision['source'],
  participants: string[],
  sourceAt: string,
  ctx: ParseContext,
  index: number,
): Decision {
  const parsed = parseConstraint(`${block.statement} ${Object.values(block.fields).join(' ')}`, sourceAt, ctx);
  const forcedKind = block.fields.kind?.toLowerCase();
  let constraint = parsed.constraint;
  if (forcedKind === 'deadline' && block.fields.date) {
    constraint = { kind: 'deadline', date: block.fields.date, target: block.fields.target ?? null };
  } else if (forcedKind === 'api-freeze') {
    constraint = {
      kind: 'api-freeze',
      surface: block.fields.surface ?? 'api',
      labels: (block.fields.labels ?? 'api').split(',').map((s) => s.trim()).filter(Boolean),
    };
  } else if (forcedKind === 'no-new-dependency') {
    constraint = {
      kind: 'no-new-dependency',
      ecosystems: (block.fields.ecosystems ?? '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    };
  } else if (forcedKind === 'scope-cut') {
    constraint = {
      kind: 'scope-cut',
      item: (block.fields.item ?? block.statement).toLowerCase(),
      target: block.fields.target ?? null,
    };
  } else if (forcedKind === 'owner') {
    constraint = {
      kind: 'owner',
      subject: (block.fields.subject ?? block.statement).toLowerCase(),
      person: (block.fields.owner ?? block.fields.person ?? '').toLowerCase(),
    };
  }

  const statedAt = block.fields['decided-at'] ?? block.fields.decidedat ?? sourceAt;
  return {
    id: `dec-${shortHash(`${source.kind}:${source.id}:block:${index}`)}`,
    statement: cleanStatement(block.statement),
    quote: block.statement,
    constraint,
    scope: [...new Set([...parsed.scope, ...(block.fields.scope ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean)])],
    decidedAt: statedAt,
    participants,
    source,
    confidence: 1,
    supersededBy: null,
  };
}

function extractFromText(
  body: string,
  source: Decision['source'],
  participants: string[],
  ctx: ParseContext,
  out: Decision[],
): void {
  const seen = new Set<string>();
  splitSentences(body).forEach((sentence, index) => {
    const confidence = cueConfidence(sentence);
    if (confidence < DECISION_THRESHOLD) return;
    const key = sentence.toLowerCase().replace(/\s+/g, ' ');
    if (seen.has(key)) return;
    seen.add(key);
    const parsed = parseConstraint(sentence, source.createdAt, ctx);
    out.push({
      id: `dec-${shortHash(`${source.kind}:${source.id}:s${index}`)}`,
      statement: truncate(cleanStatement(sentence), 200),
      quote: sentence,
      constraint: parsed.constraint,
      scope: parsed.scope,
      decidedAt: source.createdAt,
      participants,
      source,
      confidence,
      supersededBy: null,
    });
  });
}

/**
 * Read every comment and page in the snapshot and return the decision ledger.
 * Order is newest-first so downstream rules can reason about "later" cheaply.
 */
export function extractDecisions(state: ProjectState): Decision[] {
  const ctx = contextFor(state);
  const decisions: Decision[] = [];

  for (const comment of state.comments) {
    const source: Decision['source'] = {
      kind: 'jira-comment',
      id: comment.id,
      url: comment.url,
      author: comment.author,
      createdAt: comment.createdAt,
      label: `${comment.workItemKey} comment`,
    };
    const participants = [...new Set([comment.author, ...mentionedPeople(comment.body)])];
    const blocks = parseStructuredBlocks(comment.body);
    blocks.forEach((block, i) => {
      decisions.push(decisionFromBlock(block, source, participants, comment.createdAt, ctx, i));
    });
    if (blocks.length === 0) extractFromText(comment.body, source, participants, ctx, decisions);
  }

  for (const page of state.pages) {
    const source: Decision['source'] = {
      kind: 'confluence-page',
      id: page.id,
      url: page.url,
      author: page.contributors[0] ?? 'unknown',
      createdAt: page.updatedAt,
      label: page.title,
    };
    const participants = [...new Set([...page.contributors, ...mentionedPeople(page.body)])];
    const blocks = parseStructuredBlocks(page.body);
    blocks.forEach((block, i) => {
      decisions.push(decisionFromBlock(block, source, participants, page.updatedAt, ctx, i));
    });
    if (blocks.length === 0) extractFromText(page.body, source, participants, ctx, decisions);
  }

  return decisions.sort((a, b) => b.decidedAt.localeCompare(a.decidedAt));
}

export function isComment(record: CommentRecord | PageRecord): record is CommentRecord {
  return (record as CommentRecord).workItemKey !== undefined;
}
