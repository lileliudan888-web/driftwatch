/** Pure text helpers used by the extractor. Kept dependency-free and deterministic. */

const BULLET_PREFIX = /^\s*(?:[-*•]|\d+[.)])\s+/;

/** Strip Atlassian wiki markup and inline formatting so cues survive. */
export function normalizeText(input: string): string {
  return input
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\|([^\]]+)\]/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/[*_~`]+/g, '')
    .replace(/\{\{[^}]*\}\}/g, ' ')
    .replace(/\{code[^}]*\}/g, ' ')
    .replace(/\{noformat\}/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

/**
 * Split prose into sentences. Bullets start a new sentence, which matters
 * because teams write decisions one bullet at a time.
 */
export function splitSentences(input: string): string[] {
  const text = normalizeText(input);
  const out: string[] = [];
  let buffer = '';

  const flush = () => {
    const cleaned = buffer.replace(BULLET_PREFIX, '').replace(/\s+/g, ' ').trim();
    if (cleaned.length > 0) out.push(cleaned);
    buffer = '';
  };

  for (const line of text.split(/\n/)) {
    if (line.trim().length === 0) {
      flush();
      continue;
    }
    if (BULLET_PREFIX.test(line)) flush();
    const parts = line.split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/);
    for (const part of parts) {
      buffer = buffer ? `${buffer} ${part}` : part;
      if (/[.!?]\s*$/.test(part)) flush();
    }
    // A line that ends mid-sentence continues on the next line; only finished
    // sentences (and bullets) close a buffer.
  }
  flush();
  return out;
}

export function titleCase(input: string): string {
  return input.replace(/\b[a-z]/g, (m) => m.toUpperCase());
}

export function truncate(input: string, max = 160): string {
  if (input.length <= max) return input;
  return `${input.slice(0, max - 1).trimEnd()}…`;
}

/** Stable, readable id: `dec-<sourceKind>-<index>` with a hash suffix when needed. */
export function shortHash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36).slice(0, 6);
}

export function isoDay(iso: string): string {
  return iso.slice(0, 10);
}

/** Whole days between two ISO timestamps (b - a). */
export function daysBetween(a: string, b: string): number {
  const ms = Date.parse(b) - Date.parse(a);
  if (Number.isNaN(ms)) return 0;
  return Math.round(ms / 86400000);
}

export function formatDate(iso: string): string {
  const [y, m, d] = isoDay(iso).split('-');
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const idx = Number(m) - 1;
  const month = months[idx] ?? m;
  return `${Number(d)} ${month} ${y}`;
}
