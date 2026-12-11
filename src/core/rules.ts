import type {
  ApiFreezeConstraint,
  DeadlineConstraint,
  Decision,
  DriftRuleId,
  Evidence,
  Finding,
  NoNewDependencyConstraint,
  OwnerConstraint,
  ProjectState,
  Release,
  ScopeCutConstraint,
  Severity,
  WorkItem,
} from './types';
import { daysBetween, formatDate, shortHash } from './text';

const SEVERITY_WEIGHT: Record<Severity, number> = {
  critical: 4,
  high: 3,
  medium: 2,
  low: 1,
};

const ECOSYSTEM_MANIFEST: Record<string, RegExp> = {
  node: /(^|\/)(package(-lock)?\.json|yarn\.lock|pnpm-lock\.yaml)$/,
  python: /(^|\/)(requirements[^/]*\.txt|pyproject\.toml|poetry\.lock|Pipfile)$/,
  go: /(^|\/)go\.(mod|sum)$/,
  rust: /(^|\/)Cargo\.(toml|lock)$/,
  java: /(^|\/)(pom\.xml|build\.gradle(\.kts)?)$/,
};

const ANY_MANIFEST = new RegExp(
  Object.values(ECOSYSTEM_MANIFEST).map((r) => r.source).join('|'),
);

function openItems(state: ProjectState): WorkItem[] {
  return state.workItems.filter((w) => w.statusCategory !== 'done');
}

function makeFinding(input: Omit<Finding, 'score'>): Finding {
  const recency = input.evidence.some((e) => e.at && daysBetween(e.at, new Date().toISOString()) <= 7)
    ? 1.15
    : 1;
  const score =
    SEVERITY_WEIGHT[input.severity] * (0.6 + 0.4 * input.confidence) * recency;
  return { ...input, score: Math.round(score * 1000) / 1000 };
}

function findingId(ruleId: DriftRuleId, key: string): string {
  return `f-${ruleId}-${shortHash(`${ruleId}:${key}`)}`;
}

function decisionEvidence(decision: Decision, detail: string): Evidence {
  return {
    label: decision.source.kind === 'confluence-page' ? decision.source.label : decision.source.label,
    url: decision.source.url,
    detail,
    at: decision.decidedAt,
  };
}

/* ------------------------------------------------------------------ */
/* 1. Dependency freeze vs. what actually landed in the repo           */
/* ------------------------------------------------------------------ */
export function dependencyDrift(state: ProjectState, decisions: Decision[]): Finding[] {
  const out: Finding[] = [];
  for (const decision of decisions) {
    const c = decision.constraint;
    if (!c || c.kind !== 'no-new-dependency') continue;
    const constraint = c as NoNewDependencyConstraint;
    const manifests = constraint.ecosystems.length
      ? constraint.ecosystems.map((e) => ECOSYSTEM_MANIFEST[e] ?? ANY_MANIFEST)
      : [ANY_MANIFEST];

    // A decision that names a service only governs pull requests in that
    // service; a project-wide decision (no scope) governs all of them.
    const scopeTokens = decision.scope.filter((s) => !/^v?\d/.test(s));
    const inScope = (pullRequest: (typeof state.pullRequests)[number]): boolean => {
      if (scopeTokens.length === 0) return true;
      const pathHit = pullRequest.files.some((f) =>
        scopeTokens.some((token) => f.toLowerCase().includes(token)),
      );
      if (pathHit) return true;
      const linked = state.workItems.find((w) => w.key === pullRequest.workItemKey);
      return Boolean(
        linked?.labels.some((label) => scopeTokens.includes(label.toLowerCase())),
      );
    };

    const offenders = state.pullRequests.filter((pr) => {
      if (pr.openedAt < decision.decidedAt) return false;
      if (!inScope(pr)) return false;
      const touchesManifest = pr.files.some((f) => manifests.some((re) => re.test(f)));
      return touchesManifest || pr.addedDependencies.length > 0;
    });
    if (offenders.length === 0) continue;

    const added = offenders.flatMap((pr) => pr.addedDependencies);
    const severity: Severity = added.length > 0 ? 'high' : 'medium';
    const first = offenders[0]!;
    out.push(
      makeFinding({
        id: findingId('dependency-drift', decision.id),
        ruleId: 'dependency-drift',
        severity,
        title: `Dependency freeze is leaking into ${offenders.length} pull request${offenders.length > 1 ? 's' : ''}`,
        detail: `“${decision.statement}” (${formatDate(decision.decidedAt)}) froze new dependencies${
          constraint.ecosystems.length ? ` for ${constraint.ecosystems.join(', ')}` : ''
        }. Since then ${offenders.length} pull request${offenders.length > 1 ? 's' : ''} touched dependency manifests${
          added.length ? ` and added ${added.length} package${added.length > 1 ? 's' : ''} (${added.slice(0, 3).join(', ')}${added.length > 3 ? '…' : ''})` : ''
        }.`,
        recommendation:
          'Either renew the freeze explicitly (a new decision that names the exceptions) or revert the added dependency before the release ships, so the written decision and the code agree again.',
        decisionId: decision.id,
        evidence: [
          decisionEvidence(decision, `Recorded by ${decision.source.author}`),
          ...offenders.slice(0, 3).map((pr) => ({
            label: pr.title,
            url: pr.url,
            detail: `${pr.state} · ${pr.addedDependencies.length ? `adds ${pr.addedDependencies.join(', ')}` : 'edits a dependency manifest'}`,
            at: pr.openedAt,
          })),
        ],
        askPeople: [...new Set([first.author, ...decision.participants])].slice(0, 4),
        confidence: Math.min(0.95, decision.confidence + 0.05),
      }),
    );
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 2. API freeze vs. work still moving on that surface                 */
/* ------------------------------------------------------------------ */
function surfaceMatches(item: WorkItem, constraint: ApiFreezeConstraint): boolean {
  const labels = new Set(item.labels.map((l) => l.toLowerCase()));
  if (constraint.labels.some((l) => labels.has(l.toLowerCase()))) return true;
  // A bare "api" surface is matched by label only; otherwise "Checkout API"
  // in a component name would drag unrelated work into every API decision.
  if (constraint.surface === 'api') return false;
  const words = constraint.surface.split('-').filter((w) => w.length > 3 && w !== 'api');
  if (words.length === 0) return false;
  const haystack = `${item.summary} ${item.components.join(' ')}`.toLowerCase();
  return words.every((w) => haystack.includes(w));
}

export function apiFreezeDrift(state: ProjectState, decisions: Decision[]): Finding[] {
  const out: Finding[] = [];
  // Only the most recent decision per surface is operative; older ones are
  // history and are reported by silentSupersede instead of double-counted here.
  const operative = new Map<string, Decision>();
  for (const decision of decisions) {
    const c = decision.constraint;
    if (!c || c.kind !== 'api-freeze') continue;
    const current = operative.get((c as ApiFreezeConstraint).surface);
    if (!current || decision.decidedAt > current.decidedAt) {
      operative.set((c as ApiFreezeConstraint).surface, decision);
    }
  }
  for (const decision of operative.values()) {
    const c = decision.constraint;
    if (!c || c.kind !== 'api-freeze') continue;
    const constraint = c as ApiFreezeConstraint;
    const touched = openItems(state).filter(
      (item) =>
        surfaceMatches(item, constraint) &&
        (item.updatedAt >= decision.decidedAt || item.statusCategory === 'in-progress'),
    );
    if (touched.length === 0) continue;

    const inProgress = touched.filter((i) => i.statusCategory === 'in-progress');
    out.push(
      makeFinding({
        id: findingId('api-freeze-drift', decision.id),
        ruleId: 'api-freeze-drift',
        severity: inProgress.length > 0 ? 'high' : 'medium',
        title: `${constraint.surface} freeze vs. ${touched.length} open work item${touched.length > 1 ? 's' : ''}`,
        detail: `“${decision.statement}” froze ${constraint.surface} on ${formatDate(decision.decidedAt)}. ${touched.length} item${touched.length > 1 ? 's' : ''} on that surface ${touched.length > 1 ? 'are' : 'is'} still open${
          inProgress.length ? ` (${inProgress.length} in progress)` : ' and untouched'
        }: ${touched.slice(0, 3).map((i) => i.key).join(', ')}${touched.length > 3 ? '…' : ''}.`,
        recommendation: inProgress.length
          ? 'Confirm whether these items change the frozen contract. If they do, the freeze needs an explicit exception before merge, not after.'
          : 'Close or re-label these items so the frozen surface has no open work pointing at it.',
        decisionId: decision.id,
        evidence: [
          decisionEvidence(decision, `Recorded by ${decision.source.author}`),
          ...touched.slice(0, 3).map((item) => ({
            label: `${item.key} ${item.summary}`,
            url: item.url,
            detail: `${item.status} · ${item.assignee ?? 'unassigned'}`,
            at: item.updatedAt,
          })),
        ],
        askPeople: [...new Set([...touched.map((i) => i.assignee ?? '').filter(Boolean), ...decision.participants])].slice(0, 4),
        confidence: decision.confidence,
      }),
    );
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 3. A date the team decided vs. the date the release actually has    */
/* ------------------------------------------------------------------ */
/**
 * What a release-scoped decision points at.
 *
 * `missing` is a real answer, not a failure: the decision named a version
 * Jira does not have, and the caller must say so rather than check some
 * other release on its behalf.
 */
type ReleaseResolution =
  | { kind: 'resolved'; release: Release }
  | { kind: 'missing'; target: string }
  | { kind: 'unresolved' };

/** A resolution that points at a version, or at a version that is missing. */
type KnownTarget = Exclude<ReleaseResolution, { kind: 'unresolved' }>;

/** "v2.6", "V2.6" and "2.6" all name the same version. */
function versionKey(name: string): string {
  return name.trim().toLowerCase().replace(/^v(?=\d)/, '');
}

function findRelease(releases: Release[], name: string): Release | undefined {
  const key = versionKey(name);
  return releases.find((release) => versionKey(release.name) === key);
}

/** "the project has v2.4, v2.5" — for the reader of a missing-target finding. */
function describeVersions(state: ProjectState): string {
  const names = state.releases.map((r) => r.name);
  if (names.length === 0) return 'the project has no versions at all';
  const shown = names.slice(0, 5).join(', ');
  return `the project has ${shown}${names.length > 5 ? ', …' : ''}`;
}

function existingVersionsEvidence(state: ProjectState, decision: Decision): Evidence {
  const anchor = state.releases.find((r) => r.status === 'unreleased') ?? state.releases[0];
  return {
    label: 'Versions in this project',
    url: anchor?.url ?? decision.source.url,
    detail: state.releases.length
      ? state.releases
          .slice(0, 5)
          .map((r) => `${r.name} ${r.releaseDate ? formatDate(r.releaseDate) : 'no date'}`)
          .join(' · ')
      : 'no versions exist',
  };
}

/**
 * Which Jira version a release-scoped decision is about.
 *
 * A decision that names a version governs that version and nothing else.
 * When Jira has no version with that name the answer is `missing` — the old
 * behaviour of falling through to "the only unreleased version" is what made
 * a decision about v2.6 surface as a date drift on v2.5. Only a decision
 * that names no version may fall back to the single unreleased version.
 */
function resolveTargetRelease(
  state: ProjectState,
  constraint: DeadlineConstraint | ScopeCutConstraint,
  decision: Decision,
): ReleaseResolution {
  const target = constraint.target?.trim();
  if (target) {
    const direct = findRelease(state.releases, target);
    return direct ? { kind: 'resolved', release: direct } : { kind: 'missing', target };
  }
  const inScope = state.releases.filter((r) =>
    decision.scope.some((s) => versionKey(r.name) === versionKey(s)),
  );
  if (inScope.length === 1) return { kind: 'resolved', release: inScope[0]! };
  const unreleased = state.releases.filter((r) => r.status === 'unreleased');
  return unreleased.length === 1
    ? { kind: 'resolved', release: unreleased[0]! }
    : { kind: 'unresolved' };
}

function resolutionKey(resolution: ReleaseResolution, decision: Decision): string {
  if (resolution.kind === 'resolved') return `release:${versionKey(resolution.release.name)}`;
  if (resolution.kind === 'missing') return `missing:${versionKey(resolution.target)}`;
  return `unresolved:${decision.id}`;
}

export function deadlineDrift(state: ProjectState, decisions: Decision[]): Finding[] {
  const out: Finding[] = [];
  // One operative decision per release: the newest one wins, so a release is
  // never reported twice for two generations of the same date.
  const operative = new Map<string, { decision: Decision; resolution: KnownTarget }>();
  for (const decision of decisions) {
    const c = decision.constraint;
    if (!c || c.kind !== 'deadline') continue;
    const resolution = resolveTargetRelease(state, c as DeadlineConstraint, decision);
    if (resolution.kind === 'unresolved') continue;
    const key = resolutionKey(resolution, decision);
    const current = operative.get(key);
    if (!current || decision.decidedAt > current.decision.decidedAt) {
      operative.set(key, { decision, resolution });
    }
  }
  for (const { decision, resolution } of operative.values()) {
    const constraint = decision.constraint as DeadlineConstraint;

    // The decision named a version that does not exist. Say exactly that:
    // comparing some other release's date against it invents a drift.
    if (resolution.kind === 'missing') {
      out.push(
        makeFinding({
          id: findingId('deadline-drift', `${decision.id}:missing-target`),
          ruleId: 'deadline-drift',
          severity: 'medium',
          title: `${resolution.target} is not a version here, but the team decided it ships ${formatDate(constraint.date)}`,
          detail: `“${decision.statement}” (${formatDate(decision.decidedAt)}) commits ${resolution.target} to ${formatDate(constraint.date)}, but Jira has no version called ${resolution.target} — ${describeVersions(state)}. No release carries that date, so nothing will show it slipping; the date lives only in this sentence.`,
          recommendation: `Create ${resolution.target} in Jira with ${formatDate(constraint.date)} as its release date, or record a new decision that names the version the team actually ships, so the date is tracked somewhere the team reads.`,
          decisionId: decision.id,
          evidence: [
            decisionEvidence(decision, `Recorded by ${decision.source.author}`),
            existingVersionsEvidence(state, decision),
          ],
          askPeople: [...new Set(decision.participants)].slice(0, 4),
          confidence: 0.85,
        }),
      );
      continue;
    }

    const release = resolution.release;

    if (!release.releaseDate) {
      out.push(
        makeFinding({
          id: findingId('deadline-drift', `${decision.id}:unset`),
          ruleId: 'deadline-drift',
          severity: 'medium',
          title: `${release.name} has no date, but the team decided ${formatDate(constraint.date)}`,
          detail: `“${decision.statement}” (${formatDate(decision.decidedAt)}) commits ${release.name} to ${formatDate(constraint.date)}. The Jira version ${release.name} still has no release date, so every downstream plan reads it as “someday”.`,
          recommendation: `Set ${release.name}'s release date to ${formatDate(constraint.date)} — or record a new decision that changes it.`,
          decisionId: decision.id,
          evidence: [
            decisionEvidence(decision, `Recorded by ${decision.source.author}`),
            { label: `Version ${release.name}`, url: release.url, detail: 'no release date set' },
          ],
          askPeople: [...new Set(decision.participants)].slice(0, 4),
          confidence: 0.9,
        }),
      );
      continue;
    }

    if (release.releaseDate.slice(0, 10) !== constraint.date) {
      const gap = Math.abs(daysBetween(`${constraint.date}T00:00:00Z`, `${release.releaseDate.slice(0, 10)}T00:00:00Z`));
      out.push(
        makeFinding({
          id: findingId('deadline-drift', decision.id),
          ruleId: 'deadline-drift',
          severity:'high',
          title: `${release.name} date drifted ${gap} day${gap === 1 ? '' : 's'} from the decision`,
          detail: `The team decided ${release.name} ships on ${formatDate(constraint.date)} (“${decision.statement}”, ${formatDate(decision.decidedAt)}), but the Jira version is dated ${formatDate(release.releaseDate)}. Anyone reading the release is planning against the other date.`,
          recommendation: 'Make the two agree: update the version date, or record the new date as a decision so the change is visible instead of silent.',
          decisionId: decision.id,
          evidence: [
            decisionEvidence(decision, `Recorded by ${decision.source.author}`),
            { label: `Version ${release.name} (${formatDate(release.releaseDate)})`, url: release.url, detail: 'Jira version date' },
          ],
          askPeople: [...new Set(decision.participants)].slice(0, 4),
          confidence: 0.92,
        }),
      );
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 4. Something cut from the release that is still in it               */
/* ------------------------------------------------------------------ */
export function scopeCutDrift(state: ProjectState, decisions: Decision[]): Finding[] {
  const out: Finding[] = [];
  for (const decision of decisions) {
    const c = decision.constraint;
    if (!c || c.kind !== 'scope-cut') continue;
    const constraint = c as ScopeCutConstraint;
    const resolution = resolveTargetRelease(state, constraint, decision);
    const tokens = constraint.item.split(/\s+/).filter((t) => t.length > 3);

    // The cut names a version Jira does not have: report that, instead of
    // testing the cut against whichever release happened to be unreleased.
    if (resolution.kind === 'missing') {
      out.push(
        makeFinding({
          id: findingId('scope-cut-drift', `${decision.id}:missing-target`),
          ruleId: 'scope-cut-drift',
          severity: 'medium',
          title: `${resolution.target} is not a version here, so the “${constraint.item}” cut is not being enforced`,
          detail: `“${decision.statement}” (${formatDate(decision.decidedAt)}) cuts ${constraint.item} from ${resolution.target}, but Jira has no version called ${resolution.target} — ${describeVersions(state)}. There is no such release to take ${constraint.item} work out of, so the cut is visible only in this sentence.`,
          recommendation: `Create ${resolution.target}, or record the cut against the version that actually holds this scope, so ${constraint.item} work can be found and removed from it.`,
          decisionId: decision.id,
          evidence: [
            decisionEvidence(decision, `Recorded by ${decision.source.author}`),
            existingVersionsEvidence(state, decision),
          ],
          askPeople: [...new Set(decision.participants)].slice(0, 4),
          confidence: 0.85,
        }),
      );
      continue;
    }

    const release = resolution.kind === 'resolved' ? resolution.release : undefined;

    const stillIn = state.workItems.filter((item) => {
      if (release && !release.workItemKeys.includes(item.key)) return false;
      const haystack = `${item.summary} ${item.labels.join(' ')}`.toLowerCase();
      return tokens.length > 0 && tokens.every((t) => haystack.includes(t));
    });
    if (stillIn.length === 0) continue;

    out.push(
      makeFinding({
        id: findingId('scope-cut-drift', decision.id),
        ruleId: 'scope-cut-drift',
        severity: stillIn.some((i) => i.statusCategory !== 'todo') ? 'medium' : 'low',
        title: `“${constraint.item}” was cut but is still in ${release?.name ?? 'the release'}`,
        detail: `The team decided to cut ${constraint.item} from ${release?.name ?? 'the release'} (“${decision.statement}”, ${formatDate(decision.decidedAt)}), yet ${stillIn.length} item${stillIn.length > 1 ? 's' : ''} for it remain${stillIn.length > 1 ? '' : 's'} attached: ${stillIn.map((i) => i.key).join(', ')}.`,
        recommendation: `Remove ${stillIn.map((i) => i.key).join(', ')} from ${release?.name ?? 'the release'} or move them to the next version, so the scope everyone reads matches the decision.`,
        decisionId: decision.id,
        evidence: [
          decisionEvidence(decision, `Recorded by ${decision.source.author}`),
          ...stillIn.slice(0, 3).map((item) => ({
            label: `${item.key} ${item.summary}`,
            url: item.url,
            detail: `${item.status} · still linked to ${release?.name ?? 'release'}`,
            at: item.updatedAt,
          })),
        ],
        askPeople: [...new Set(decision.participants)].slice(0, 4),
        confidence: 0.88,
      }),
    );
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* 5. Two decisions that disagree, with nothing saying which won       */
/* ------------------------------------------------------------------ */
function constraintValue(constraint: Decision['constraint']): string | null {
  if (!constraint) return null;
  switch (constraint.kind) {
    case 'api-freeze':
      return `api-freeze:${constraint.surface}`;
    case 'deadline':
      return `deadline:${constraint.target ?? '*'}:${constraint.date}`;
    case 'scope-cut':
      return `scope-cut:${constraint.target ?? '*'}:${constraint.item}`;
    case 'no-new-dependency':
      return `no-new-dependency:${constraint.ecosystems.join(',')}`;
    case 'owner':
      return `owner:${constraint.subject}:${constraint.person}`;
    default:
      return null;
  }
}

export function silentSupersede(
  state: ProjectState,
  decisions: Decision[],
): { findings: Finding[]; decisions: Decision[] } {
  const findings: Finding[] = [];
  const ordered = [...decisions].sort((a, b) => a.decidedAt.localeCompare(b.decidedAt));
  const updated = decisions.map((d) => ({ ...d }));

  for (let i = 0; i < ordered.length; i += 1) {
    for (let j = i + 1; j < ordered.length; j += 1) {
      const older = ordered[i]!;
      const newer = ordered[j]!;
      if (!older.constraint || !newer.constraint) continue;
      if (older.constraint.kind !== newer.constraint.kind) continue;
      const sameSubject =
        older.scope.some((s) => newer.scope.includes(s)) ||
        (older.scope.length === 0 && newer.scope.length === 0);
      if (!sameSubject) continue;
      const a = constraintValue(older.constraint);
      const b = constraintValue(newer.constraint);
      if (!a || !b || a === b) continue;
      const gap = daysBetween(older.decidedAt, newer.decidedAt);
      if (gap > 180) continue;

      const target = updated.find((d) => d.id === older.id);
      if (!target || target.supersededBy) continue;
      target.supersededBy = newer.id;

      findings.push(
        makeFinding({
          id: findingId('silent-supersede', `${older.id}:${newer.id}`),
          ruleId: 'silent-supersede',
          severity: 'low',
          title: 'Two decisions disagree and neither says it replaces the other',
          detail: `“${older.statement}” (${formatDate(older.decidedAt)}) and “${newer.statement}” (${formatDate(newer.decidedAt)}) both claim the same ${older.constraint.kind} on the same scope, ${gap} day${gap === 1 ? '' : 's'} apart. The older one is still quoted in ${older.source.label}.`,
          recommendation: 'Mark the older decision as superseded and link the new one, so nobody plans from the stale half of the ledger.',
          decisionId: older.id,
          evidence: [
            decisionEvidence(older, 'Older decision'),
            {
              label: newer.source.label,
              url: newer.source.url,
              detail: `Newer decision: “${newer.statement}”`,
              at: newer.decidedAt,
            },
          ],
          askPeople: [...new Set([...older.participants, ...newer.participants])].slice(0, 4),
          confidence: 0.8,
        }),
      );
    }
  }
  return { findings, decisions: updated };
}

/* ------------------------------------------------------------------ */
/* 6. A decision nobody has re-confirmed while work keeps moving       */
/* ------------------------------------------------------------------ */
export function staleDecisions(state: ProjectState, decisions: Decision[]): Finding[] {
  const capturedAt = state.capturedAt;
  const candidates: Array<{ decision: Decision; hotItems: WorkItem[] }> = [];

  for (const decision of decisions) {
    if (!decision.constraint || decision.supersededBy) continue;
    const age = daysBetween(decision.decidedAt, capturedAt);
    if (age < 30) continue;
    const scopeItems = state.workItems.filter((item) => {
      if (decision.scope.length === 0) return false;
      const haystack = `${item.labels.join(' ')} ${item.fixVersions.join(' ')} ${item.key}`.toLowerCase();
      return decision.scope.some((s) => haystack.includes(s.toLowerCase()));
    });
    const hot = scopeItems.filter((item) => {
      if (item.statusCategory === 'done') return false;
      return daysBetween(item.updatedAt, capturedAt) <= 21;
    });
    if (hot.length === 0) continue;
    candidates.push({ decision, hotItems: hot });
  }

  return candidates
    .sort((a, b) => daysBetween(b.decision.decidedAt, capturedAt) - daysBetween(a.decision.decidedAt, capturedAt))
    .slice(0, 3)
    .map(({ decision, hotItems }) => {
      const age = daysBetween(decision.decidedAt, capturedAt);
      return makeFinding({
        id: findingId('stale-decision', decision.id),
        ruleId: 'stale-decision',
        severity: 'low',
        title: `${age}-day-old decision still steering live work`,
        detail: `“${decision.statement}” was recorded ${age} days ago and is still the only word on the subject, while ${hotItems.length} item${hotItems.length > 1 ? 's' : ''} it governs ${hotItems.length > 1 ? 'have' : 'has'} moved in the last three weeks (${hotItems.slice(0, 3).map((i) => i.key).join(', ')}).`,
        recommendation: 'Re-confirm it in one line on the source thread — a stale “decided” is read as “still true” by everyone who finds it later.',
        decisionId: decision.id,
        evidence: [
          decisionEvidence(decision, `Recorded ${age} days before this report`),
          ...hotItems.slice(0, 3).map((item) => ({
            label: `${item.key} ${item.summary}`,
            url: item.url,
            detail: `${item.status} · updated recently`,
            at: item.updatedAt,
          })),
        ],
        askPeople: [...new Set(decision.participants)].slice(0, 4),
        confidence: 0.7,
      });
    });
}

/* ------------------------------------------------------------------ */
/* 7. The named owner is not the person doing the work                 */
/* ------------------------------------------------------------------ */
export function ownerDrift(state: ProjectState, decisions: Decision[]): Finding[] {
  const out: Finding[] = [];
  for (const decision of decisions) {
    const c = decision.constraint;
    if (!c || c.kind !== 'owner') continue;
    const constraint = c as OwnerConstraint;
    const tokens = constraint.subject.split(/\s+/).filter((t) => t.length > 3);
    if (tokens.length === 0) continue;
    const subjectItems = openItems(state).filter((item) => {
      const haystack = `${item.summary} ${item.labels.join(' ')}`.toLowerCase();
      return tokens.every((t) => haystack.includes(t));
    });
    const misfiled = subjectItems.filter(
      (item) =>
        item.assignee !== null &&
        item.assignee.toLowerCase() !== constraint.person &&
        !item.assignee.toLowerCase().includes(constraint.person),
    );
    if (misfiled.length === 0) continue;

    out.push(
      makeFinding({
        id: findingId('owner-drift', decision.id),
        ruleId: 'owner-drift',
        severity: 'low',
        title: `Owner of ${constraint.subject} does not match the assignees`,
        detail: `“${decision.statement}” names ${constraint.person} as owner of ${constraint.subject}, but ${misfiled.length} open item${misfiled.length > 1 ? 's are' : ' is'} assigned to someone else (${[...new Set(misfiled.map((i) => i.assignee))].join(', ')}).`,
        recommendation: `Either reassign the work to ${constraint.person} or record who actually owns it now.`,
        decisionId: decision.id,
        evidence: [
          decisionEvidence(decision, `Owner recorded as ${constraint.person}`),
          ...misfiled.slice(0, 3).map((item) => ({
            label: `${item.key} ${item.summary}`,
            url: item.url,
            detail: `assigned to ${item.assignee}`,
            at: item.updatedAt,
          })),
        ],
        askPeople: [...new Set([constraint.person, ...misfiled.map((i) => i.assignee ?? '')].filter(Boolean))].slice(0, 4),
        confidence: 0.75,
      }),
    );
  }
  return out;
}
