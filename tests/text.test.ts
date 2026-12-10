import { describe, expect, it } from 'vitest';
import { daysBetween, formatDate, normalizeText, splitSentences, truncate } from '../src/core/text.js';

describe('normalizeText', () => {
  it('strips wiki markup and inline formatting', () => {
    expect(normalizeText('See [the spec|https://x.test/spec] for *details*')).toBe(
      'See the spec for details',
    );
    expect(normalizeText('{code}npm i{code}')).toBe('npm i');
  });
});

describe('splitSentences', () => {
  it('splits prose into sentences', () => {
    expect(splitSentences('We decided X. Then Y happened.')).toEqual([
      'We decided X.',
      'Then Y happened.',
    ]);
  });

  it('starts a new sentence at each bullet', () => {
    const body = '- We decided to freeze the API.\n- We cut CSV export from v2.5.';
    expect(splitSentences(body)).toEqual([
      'We decided to freeze the API.',
      'We cut CSV export from v2.5.',
    ]);
  });

  it('keeps a sentence spanning two lines together', () => {
    const body = 'We decided not to add any new\nthird-party dependencies this quarter.';
    expect(splitSentences(body)).toEqual([
      'We decided not to add any new third-party dependencies this quarter.',
    ]);
  });
});

describe('date helpers', () => {
  it('counts whole days between timestamps', () => {
    expect(daysBetween('2026-11-20T00:00:00Z', '2026-12-04T00:00:00Z')).toBe(14);
    expect(daysBetween('2026-12-04T00:00:00Z', '2026-11-20T00:00:00Z')).toBe(-14);
  });

  it('formats an ISO day for humans', () => {
    expect(formatDate('2026-12-04T10:00:00Z')).toBe('4 Dec 2026');
  });

  it('truncates long text with an ellipsis', () => {
    expect(truncate('a'.repeat(20), 10)).toHaveLength(10);
  });
});
