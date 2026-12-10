import { describe, expect, it } from 'vitest';
import { adfToText, storageToText } from '../src/forge/adf.js';
import { toCommentRecord, toDecisionBlock, type RecordedDecision } from '../src/core/ledger.js';
import { extractDecisions } from '../src/core/extract.js';
import { state } from './helpers.js';

describe('adfToText', () => {
  it('flattens paragraphs, lists and mentions', () => {
    const adf = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'We decided to freeze the API.' }] },
        {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                { type: 'paragraph', content: [{ type: 'text', text: 'No new endpoints.' }] },
              ],
            },
          ],
        },
        {
          type: 'paragraph',
          content: [
            { type: 'mention', attrs: { text: '@priya.n' } },
            { type: 'text', text: ' owns it.' },
          ],
        },
      ],
    };
    const text = adfToText(adf);
    expect(text).toContain('We decided to freeze the API.');
    expect(text).toContain('No new endpoints.');
    expect(text).toContain('@priya.n owns it.');
  });
});

describe('storageToText', () => {
  it('keeps list items and drops markup', () => {
    const storage =
      '<p>Decisions for v2.5</p><ul><li>We decided to freeze the API.</li></ul><p>&nbsp;</p>';
    const text = storageToText(storage);
    expect(text).toContain('Decisions for v2.5');
    expect(text).toContain('- We decided to freeze the API.');
    expect(text).not.toContain('<');
  });
});

describe('recorded decisions', () => {
  const base: RecordedDecision = {
    id: 'abc123',
    projectKey: 'PAY',
    statement: 'Freeze the public REST API for v2.5',
    constraint: { kind: 'api-freeze', surface: 'public-rest-api', labels: ['api'] },
    decidedAt: '2026-12-01T09:00:00Z',
    author: 'dana.lee',
    scope: ['api', 'v2.5'],
  };

  it('writes a block the parser reads back', () => {
    const block = toDecisionBlock(base);
    expect(block.startsWith(':::decision')).toBe(true);
    expect(block).toContain('kind: api-freeze');
    expect(block).toContain('surface: public-rest-api');
  });

  it('round-trips through extraction with the same constraint', () => {
    const [decision] = extractDecisions(
      state({ comments: [toCommentRecord(base)], releases: [] }),
    );
    expect(decision?.statement).toBe('Freeze the public REST API for v2.5');
    expect(decision?.constraint).toEqual({
      kind: 'api-freeze',
      surface: 'public-rest-api',
      labels: ['api'],
    });
    expect(decision?.decidedAt).toBe('2026-12-01T09:00:00Z');
    expect(decision?.source.author).toBe('dana.lee');
  });

  it('round-trips an owner decision', () => {
    const owner: RecordedDecision = {
      ...base,
      statement: 'priya.n owns the refunds migration',
      constraint: { kind: 'owner', subject: 'the refunds migration', person: 'priya.n' },
    };
    const [decision] = extractDecisions(state({ comments: [toCommentRecord(owner)] }));
    expect(decision?.constraint).toEqual({
      kind: 'owner',
      subject: 'the refunds migration',
      person: 'priya.n',
    });
  });

  it('round-trips a deadline decision', () => {
    const deadline: RecordedDecision = {
      ...base,
      statement: 'Ship v2.5 on 18 December',
      constraint: { kind: 'deadline', date: '2026-12-18', target: 'v2.5' },
    };
    const [decision] = extractDecisions(state({ comments: [toCommentRecord(deadline)] }));
    expect(decision?.constraint).toEqual({
      kind: 'deadline',
      date: '2026-12-18',
      target: 'v2.5',
    });
  });
});
