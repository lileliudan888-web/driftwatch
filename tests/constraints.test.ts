import { describe, expect, it } from 'vitest';
import { parseConstraint, parseDate, type ParseContext } from '../src/core/constraints.js';

const ctx: ParseContext = {
  labels: ['api', 'public-api', 'checkout', 'export', 'csv', 'graphql', 'webhooks', 'refunds'],
  versions: ['v2.4', 'v2.5', 'v2.6'],
  issueKeys: ['PAY-412', 'PAY-455'],
};

const AT = '2026-11-20T10:00:00Z';

describe('parseDate', () => {
  it('reads ISO days', () => {
    expect(parseDate('ship on 2026-12-18 please', 2026)).toBe('2026-12-18');
  });

  it('reads day-month and month-day forms', () => {
    expect(parseDate('ship 18 December', 2026)).toBe('2026-12-18');
    expect(parseDate('ship December 18th', 2026)).toBe('2026-12-18');
    expect(parseDate('ship 18 Dec 2027', 2026)).toBe('2027-12-18');
  });

  it('returns null when there is no date', () => {
    expect(parseDate('ship it when ready', 2026)).toBeNull();
  });
});

describe('parseConstraint', () => {
  it('reads a dependency freeze', () => {
    const out = parseConstraint(
      "We decided not to add any new third-party dependencies to the checkout service this quarter.",
      AT,
      ctx,
    );
    expect(out.constraint).toEqual({ kind: 'no-new-dependency', ecosystems: [] });
    expect(out.scope).toContain('checkout');
  });

  it('reads an API freeze and the surface it covers', () => {
    const out = parseConstraint(
      'Decision: we freeze the public REST API for v2.5.',
      AT,
      ctx,
    );
    expect(out.constraint).toEqual({
      kind: 'api-freeze',
      surface: 'public-rest-api',
      labels: ['api', 'public-api'],
    });
    expect(out.scope).toEqual(expect.arrayContaining(['api', 'public-api', 'v2.5']));
  });

  it('reads a GraphQL freeze as its own surface', () => {
    const out = parseConstraint('Decision: the GraphQL schema is frozen.', AT, ctx);
    expect(out.constraint).toEqual({ kind: 'api-freeze', surface: 'graphql', labels: ['graphql'] });
  });

  it('reads a deadline only when something ships', () => {
    const shipping = parseConstraint('We decided v2.5 ships on 18 December.', AT, ctx);
    expect(shipping.constraint).toEqual({ kind: 'deadline', date: '2026-12-18', target: 'v2.5' });

    const notShipping = parseConstraint('The offsite is on 18 December.', AT, ctx);
    expect(notShipping.constraint).toBeNull();
  });

  it('reads a scope cut', () => {
    const out = parseConstraint("We're cutting CSV export from v2.5 so the team can focus.", AT, ctx);
    expect(out.constraint).toEqual({ kind: 'scope-cut', item: 'csv export', target: 'v2.5' });
  });

  it('reads a named owner', () => {
    const out = parseConstraint('DRI for the refunds migration is @priya.n', AT, ctx);
    expect(out.constraint).toEqual({
      kind: 'owner',
      subject: 'the refunds migration',
      person: 'priya.n',
    });
  });

  it('leaves ordinary prose untyped instead of guessing', () => {
    const out = parseConstraint('I looked at the dashboard and it seems fine.', AT, ctx);
    expect(out.constraint).toBeNull();
    expect(out.reason).toBe('No typed constraint');
  });
});
