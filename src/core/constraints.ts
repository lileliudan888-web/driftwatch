import type { Constraint } from './types.js';

export interface ParseContext {
  /** Labels that exist in the project, lowercase. */
  labels: string[];
  /** Version names that exist in the project, lowercase. */
  versions: string[];
  /** Issue keys that exist in the project, uppercase. */
  issueKeys: string[];
}

export interface ParsedConstraint {
  constraint: Constraint | null;
  scope: string[];
  /** Human hint of what was understood, for the ledger UI. */
  reason: string;
}

const MONTHS = [
  'jan', 'feb', 'mar', 'apr', 'may', 'jun',
  'jul', 'aug', 'sep', 'oct', 'nov', 'dec',
];

const MONTH_FULL = [
  'january', 'february', 'march', 'april', 'may', 'june',
  'july', 'august', 'september', 'october', 'november', 'december',
];

const DEP_MANIFEST_HINT: Array<[RegExp, string]> = [
  [/\b(node|npm|javascript|typescript|js|frontend)\b/i, 'node'],
  [/\b(python|pip|django|flask)\b/i, 'python'],
  [/\b(golang|\bgo\b)\b/i, 'go'],
  [/\b(rust|cargo)\b/i, 'rust'],
  [/\b(java|maven|gradle|kotlin)\b/i, 'java'],
];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/** Turn "20 Dec", "Dec 20th, 2026", "2026-12-20" into an ISO day. */
export function parseDate(input: string, fallbackYear: number): string | null {
  const iso = input.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  const slash = input.match(/\b(\d{1,2})\/(\d{1,2})\/(20\d{2})\b/);
  if (slash) {
    return `${slash[3]}-${pad2(Number(slash[1]))}-${pad2(Number(slash[2]))}`;
  }

  const dayMonth = input.match(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s*(20\d{2})?/i,
  );
  if (dayMonth) {
    const month = MONTHS.indexOf(dayMonth[2]!.toLowerCase()) + 1;
    const year = dayMonth[3] ? Number(dayMonth[3]) : fallbackYear;
    return `${year}-${pad2(month)}-${pad2(Number(dayMonth[1]))}`;
  }

  const monthDay = input.match(
    /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s*(20\d{2})?/i,
  );
  if (monthDay) {
    const month = MONTHS.indexOf(monthDay[1]!.toLowerCase()) + 1;
    const year = monthDay[3] ? Number(monthDay[3]) : fallbackYear;
    return `${year}-${pad2(month)}-${pad2(Number(monthDay[2]))}`;
  }

  return null;
}

const CUT_PATTERN =
  /\b(?:cut|cutting|drop|dropping|defer|deferring|remove|removing|punt|punting|leave out)\s+(?:the\s+)?([a-z0-9][^,.]{2,48}?)\s+(?:from|out of)\s+(?:this\s+|the\s+)?(release|version|sprint|scope|v?[\d.]+)/i;

function inferSurface(text: string): { surface: string; labels: string[] } {
  if (/\bgraphql\b/i.test(text)) return { surface: 'graphql', labels: ['graphql'] };
  if (/\bschema\b/i.test(text)) return { surface: 'schema', labels: ['schema'] };
  if (/\b(public|external)\b[^.]{0,20}\b(rest )?api\b/i.test(text)) {
    return { surface: 'public-rest-api', labels: ['api', 'public-api'] };
  }
  if (/\brest\b/i.test(text)) return { surface: 'rest-api', labels: ['api'] };
  return { surface: 'api', labels: ['api'] };
}

function ecosystemHints(text: string): string[] {
  const out: string[] = [];
  for (const [re, name] of DEP_MANIFEST_HINT) {
    if (re.test(text) && !out.includes(name)) out.push(name);
  }
  return out;
}

function mentionsLabel(lower: string, label: string): boolean {
  if (!label) return false;
  const variants = new Set([label]);
  if (label.endsWith('s')) variants.add(label.slice(0, -1));
  else variants.add(`${label}s`);
  if (label.endsWith('es')) variants.add(label.slice(0, -2));
  for (const variant of variants) {
    if (new RegExp(`\\b${escapeRe(variant)}\\b`).test(lower)) return true;
  }
  return false;
}

function scopeFrom(
  text: string,
  ctx: ParseContext,
  extra: string[] = [],
): string[] {
  const lower = text.toLowerCase();
  const scope = new Set<string>(extra.map((s) => s.toLowerCase()));
  for (const label of ctx.labels) {
    if (mentionsLabel(lower, label)) scope.add(label);
  }
  for (const version of ctx.versions) {
    if (version && lower.includes(version)) scope.add(version);
  }
  for (const key of ctx.issueKeys) {
    if (text.includes(key)) scope.add(key.toLowerCase());
  }
  return [...scope];
}

function escapeRe(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Read one sentence and decide whether it asserts a machine-checkable
 * constraint. Everything it cannot type stays `null` — Driftwatch never
 * invents a constraint it cannot quote.
 */
export function parseConstraint(
  sentence: string,
  decidedAt: string,
  ctx: ParseContext,
): ParsedConstraint {
  const text = sentence.trim();
  const year = Number(decidedAt.slice(0, 4)) || new Date().getUTCFullYear();

  // 1. Dependency freeze — "no new third-party dependencies", "dependency freeze".
  if (
    /\b(no|zero)\s+(new\s+|additional\s+)?(third[- ]party\s+)?(dependenc|librar|package)/i.test(text) ||
    /\b(not|n't)\s+(to\s+)?(add|introduce|pull in|take on)\s+(any\s+)?(new\s+)?(third[- ]party\s+)?(dependenc|package|librar)/i.test(text) ||
    /\bdependenc(y|ies)\s+(freeze|frozen|lock(ed)?)\b/i.test(text)
  ) {
    return {
      constraint: { kind: 'no-new-dependency', ecosystems: ecosystemHints(text) },
      scope: scopeFrom(text, ctx),
      reason: 'Dependency freeze',
    };
  }

  // 2. API / contract freeze.
  const freezeVerb =
    /\b(freeze|freeze|freezes|freezing|frozen|locked|locking|lock|no\s+(more\s+)?changes?|change[- ]freeze)\b/i;
  const apiSubject = /\b(api|endpoint|schema|contract|interface|payload|graphql)\b/i;
  if (freezeVerb.test(text) && apiSubject.test(text) && !CUT_PATTERN.test(text)) {
    const { surface, labels } = inferSurface(text);
    const presentLabels = labels.filter((l) => ctx.labels.includes(l));
    return {
      constraint: { kind: 'api-freeze', surface, labels },
      scope: scopeFrom(text, ctx, [surface, ...presentLabels]),
      reason: `API freeze on ${surface}`,
    };
  }

  // 3. Deadline — only when the sentence is about shipping something.
  const shipVerb = /\b(ship|ships|shipping|release|releasing|deliver|launch|go[- ]live|cut\s+v?\d|deploy|deadline|timeline)\b/i;
  const date = parseDate(text, year);
  if (date && shipVerb.test(text)) {
    const version = ctx.versions.find((v) => text.toLowerCase().includes(v));
    return {
      constraint: { kind: 'deadline', date, target: version ?? null },
      scope: scopeFrom(text, ctx, version ? [version] : []),
      reason: `Deadline ${date}${version ? ` for ${version}` : ''}`,
    };
  }

  // 4. Scope cut — "we are cutting CSV export from 2.4".
  const cut = text.match(CUT_PATTERN);
  if (cut) {
    const item = cut[1]!.trim().toLowerCase();
    const version = ctx.versions.find((v) => text.toLowerCase().includes(v));
    return {
      constraint: { kind: 'scope-cut', item, target: version ?? null },
      scope: scopeFrom(text, ctx, version ? [version] : []),
      reason: `Scope cut: ${item}`,
    };
  }

  // 5. Ownership — "DRI for the billing migration is @dana".
  const owner = text.match(
    /\b(?:dri|owner|lead)\s*(?:for\s+([^,.]{2,40}?))?\s*(?:is|=|:)\s*@?([\w.-]{2,40})/i,
  );
  if (owner) {
    return {
      constraint: {
        kind: 'owner',
        subject: (owner[1] ?? 'this work').trim().toLowerCase(),
        person: owner[2]!.replace(/[.,]$/, '').toLowerCase(),
      },
      scope: scopeFrom(text, ctx),
      reason: 'Owner named',
    };
  }

  return { constraint: null, scope: scopeFrom(text, ctx), reason: 'No typed constraint' };
}
