import { describe, expect, it } from 'vitest';
import { cueConfidence, extractDecisions, parseStructuredBlocks } from '../src/core/extract.js';
import { comment, page, state } from './helpers.js';

describe('cueConfidence', () => {
  it('scores explicit decision language high', () => {
    expect(cueConfidence('We decided to freeze the API.')).toBeGreaterThanOrEqual(0.9);
    expect(cueConfidence('Decision: freeze the API.')).toBeGreaterThanOrEqual(0.9);
  });

  it('scores hedged language low enough to be ignored', () => {
    expect(cueConfidence('I think we should freeze the API.')).toBeLessThan(0.5);
    expect(cueConfidence('Maybe we freeze the API.')).toBeLessThan(0.5);
  });
});

describe('parseStructuredBlocks', () => {
  it('reads a decision block and its fields', () => {
    const blocks = parseStructuredBlocks(
      'Intro.\n:::decision\nkind: deadline\ntarget: v2.5\ndate: 2026-12-18\nstatement: Ship v2.5 on 18 December\n:::\nOutro.',
    );
    expect(blocks).toHaveLength(1);
    expect(blocks[0]?.fields.kind).toBe('deadline');
    expect(blocks[0]?.fields.target).toBe('v2.5');
    expect(blocks[0]?.statement).toBe('Ship v2.5 on 18 December');
  });

  it('reads the [decision] variant', () => {
    const blocks = parseStructuredBlocks('[decision]\nstatement: Keep retries at 3\n[/decision]');
    expect(blocks[0]?.statement).toBe('Keep retries at 3');
  });
});

describe('extractDecisions', () => {
  it('keeps explicit decisions and drops hedged remarks', () => {
    const decisions = extractDecisions(
      state({
        comments: [
          comment({
            id: '1',
            body: 'We decided to freeze the public REST API for v2.5\n\nI think we should also rename the endpoint.',
            createdAt: '2026-11-20T00:00:00Z',
          }),
        ],
      }),
    );
    expect(decisions).toHaveLength(1);
    expect(decisions[0]?.statement).toBe('Freeze the public REST API for v2.5');
    expect(decisions[0]?.constraint?.kind).toBe('api-freeze');
    expect(decisions[0]?.confidence).toBeGreaterThanOrEqual(0.9);
  });

  it('records who to ask from the thread', () => {
    const [decision] = extractDecisions(
      state({
        comments: [
          comment({
            id: '2',
            body: 'Decision: we freeze the public REST API. @priya.n @marco.russo',
            author: 'dana.lee',
            createdAt: '2026-11-20T00:00:00Z',
          }),
        ],
      }),
    );
    expect(decision?.participants).toEqual(expect.arrayContaining(['dana.lee', 'priya.n', 'marco.russo']));
  });

  it('uses the block, not the prose around it, on a ledger page', () => {
    const decisions = extractDecisions(
      state({
        pages: [
          page({
            id: '9',
            title: 'Release decisions',
            updatedAt: '2026-11-04T00:00:00Z',
            body: 'We decided nothing here, this is just a header.\n\n:::decision\nkind: deadline\ntarget: v2.5\ndate: 2026-12-18\nstatement: Ship v2.5 on 18 December\n:::',
          }),
        ],
      }),
    );
    expect(decisions).toHaveLength(1);
    expect(decisions[0]?.statement).toBe('Ship v2.5 on 18 December');
    expect(decisions[0]?.constraint).toEqual({ kind: 'deadline', date: '2026-12-18', target: 'v2.5' });
    expect(decisions[0]?.source.kind).toBe('confluence-page');
    expect(decisions[0]?.confidence).toBe(1);
  });

  it('orders the ledger newest first', () => {
    const decisions = extractDecisions(
      state({
        comments: [
          comment({ id: 'a', body: 'We decided to freeze the API.', createdAt: '2026-11-20T00:00:00Z' }),
          comment({ id: 'b', body: 'We decided to freeze the API early.', createdAt: '2026-11-28T00:00:00Z' }),
        ],
      }),
    );
    expect(decisions.map((d) => d.decidedAt)).toEqual([
      '2026-11-28T00:00:00Z',
      '2026-11-20T00:00:00Z',
    ]);
  });
});
