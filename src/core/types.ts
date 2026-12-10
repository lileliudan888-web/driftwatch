/**
 * Driftwatch core domain model.
 *
 * Everything in `src/core` is pure TypeScript: no Forge imports, no network,
 * no clock of its own. The Forge app, the local dev server and the test suite
 * all run this same code, which is what makes the verdicts reproducible.
 */

export type ConstraintKind =
  | 'no-new-dependency'
  | 'api-freeze'
  | 'deadline'
  | 'scope-cut'
  | 'owner';

export interface NoNewDependencyConstraint {
  kind: 'no-new-dependency';
  /** e.g. ["node", "python"] when the text names ecosystems; empty = all. */
  ecosystems: string[];
}

export interface ApiFreezeConstraint {
  kind: 'api-freeze';
  /** Canonical surface name, e.g. "public-rest-api", "graphql", "schema". */
  surface: string;
  /** Labels this decision governs, used to find work still touching the API. */
  labels: string[];
}

export interface DeadlineConstraint {
  kind: 'deadline';
  /** ISO date (YYYY-MM-DD) asserted by the decision. */
  date: string;
  /** Release / version name the date applies to, when the text names one. */
  target: string | null;
}

export interface ScopeCutConstraint {
  kind: 'scope-cut';
  /** The thing being cut, e.g. "csv export". */
  item: string;
  /** Release / version the cut applies to, when known. */
  target: string | null;
}

export interface OwnerConstraint {
  kind: 'owner';
  /** What is owned, e.g. "billing migration". */
  subject: string;
  /** Person handle or display name as written in the source. */
  person: string;
}

export type Constraint =
  | NoNewDependencyConstraint
  | ApiFreezeConstraint
  | DeadlineConstraint
  | ScopeCutConstraint
  | OwnerConstraint;

export interface DecisionSource {
  kind: 'jira-comment' | 'jira-description' | 'confluence-page';
  /** Issue key, comment id or page id. */
  id: string;
  url: string;
  author: string;
  createdAt: string;
  /** Human label of the container, e.g. "PAY-412 comment" or page title. */
  label: string;
}

export interface Decision {
  id: string;
  /** One-line normalised statement. */
  statement: string;
  /** The sentence it came from, verbatim. */
  quote: string;
  constraint: Constraint | null;
  /** Lowercased tokens the decision governs: labels, versions, issue keys. */
  scope: string[];
  decidedAt: string;
  participants: string[];
  source: DecisionSource;
  /** 0..1 — how sure the extractor is that this sentence is a decision. */
  confidence: number;
  /** Set when a later decision restates this one. */
  supersededBy: string | null;
}

export type IssueStatusCategory = 'todo' | 'in-progress' | 'done';

export interface WorkItem {
  key: string;
  summary: string;
  issueType: string;
  status: string;
  statusCategory: IssueStatusCategory;
  labels: string[];
  components: string[];
  assignee: string | null;
  fixVersions: string[];
  updatedAt: string;
  url: string;
}

export interface PullRequest {
  id: string;
  title: string;
  url: string;
  state: 'open' | 'merged' | 'declined';
  workItemKey: string | null;
  /** Files the PR touched, repository-relative. */
  files: string[];
  /** Third-party dependencies the PR added, as declared by the scanner. */
  addedDependencies: string[];
  openedAt: string;
  author: string;
}

export interface Release {
  name: string;
  status: 'unreleased' | 'released' | 'archived';
  /** ISO date, or null when the version has no date set. */
  releaseDate: string | null;
  workItemKeys: string[];
  url: string;
}

export interface CommentRecord {
  id: string;
  workItemKey: string;
  body: string;
  author: string;
  createdAt: string;
  url: string;
}

export interface PageRecord {
  id: string;
  title: string;
  spaceKey: string;
  body: string;
  url: string;
  updatedAt: string;
  contributors: string[];
}

/** A snapshot of everything Driftwatch reasons about, already permission-filtered. */
export interface ProjectState {
  projectKey: string;
  projectName: string;
  siteName: string;
  capturedAt: string;
  workItems: WorkItem[];
  releases: Release[];
  pullRequests: PullRequest[];
  comments: CommentRecord[];
  pages: PageRecord[];
}

export type Severity = 'critical' | 'high' | 'medium' | 'low';

export interface Evidence {
  label: string;
  url: string;
  /** Why this artefact matters, in one clause. */
  detail: string;
  at?: string;
}

export interface Finding {
  id: string;
  ruleId: DriftRuleId;
  severity: Severity;
  title: string;
  /** What drifted, in plain language, with the numbers/dates spelled out. */
  detail: string;
  /** One concrete next step a human can take. */
  recommendation: string;
  decisionId: string;
  evidence: Evidence[];
  /** People from the decision thread who can settle it. */
  askPeople: string[];
  /** 0..1. */
  confidence: number;
  score: number;
}

export type DriftRuleId =
  | 'dependency-drift'
  | 'api-freeze-drift'
  | 'deadline-drift'
  | 'scope-cut-drift'
  | 'silent-supersede'
  | 'stale-decision'
  | 'owner-drift';

export interface RadarStats {
  decisions: number;
  structuredDecisions: number;
  workItems: number;
  openWorkItems: number;
  pullRequests: number;
  sourcesScanned: number;
}

export interface RadarReport {
  projectKey: string;
  projectName: string;
  siteName: string;
  generatedAt: string;
  verdict: {
    level: 'aligned' | 'watch' | 'at-risk';
    headline: string;
  };
  decisions: Decision[];
  findings: Finding[];
  stats: RadarStats;
}
