import { describe, expect, it } from 'vitest';
import { extractDecisions } from '../src/core/extract.js';
import {
  apiFreezeDrift,
  deadlineDrift,
  dependencyDrift,
  ownerDrift,
  scopeCutDrift,
  silentSupersede,
  staleDecisions,
} from '../src/core/rules.js';
import { comment, item, page, pr, release, state } from './helpers.js';

function decisionsOf(s: Parameters<typeof extractDecisions>[0]) {
  return extractDecisions(s);
}

describe('dependencyDrift', () => {
  const decision = comment({
    id: '10',
    body: 'We decided not to add any new third-party dependencies to the checkout service.',
    createdAt: '2026-11-12T00:00:00Z',
  });

  it('flags a dependency added after the freeze', () => {
    const s = state({
      comments: [decision],
      pullRequests: [
        pr({
          id: '1',
          title: 'feat: stripe sdk',
          files: ['services/checkout/package.json'],
          addedDependencies: ['stripe@14.2.0'],
          openedAt: '2026-12-01T00:00:00Z',
        }),
      ],
    });
    const [finding] = dependencyDrift(s, decisionsOf(s));
    expect(finding?.severity).toBe('high');
    expect(finding?.detail).toContain('stripe@14.2.0');
  });

  it('ignores pull requests opened before the decision', () => {
    const s = state({
      comments: [decision],
      pullRequests: [
        pr({
          id: '2',
          title: 'feat: stripe sdk',
          files: ['services/checkout/package.json'],
          addedDependencies: ['stripe@14.2.0'],
          openedAt: '2026-11-01T00:00:00Z',
        }),
      ],
    });
    expect(dependencyDrift(s, decisionsOf(s))).toHaveLength(0);
  });

  it('ignores pull requests that touch no manifest', () => {
    const s = state({
      comments: [decision],
      pullRequests: [
        pr({
          id: '3',
          title: 'refactor',
          files: ['services/checkout/src/index.ts'],
          openedAt: '2026-12-01T00:00:00Z',
        }),
      ],
    });
    expect(dependencyDrift(s, decisionsOf(s))).toHaveLength(0);
  });
});

describe('apiFreezeDrift', () => {
  const decision = comment({
    id: '11',
    body: 'Decision: we freeze the public REST API for v2.5.',
    createdAt: '2026-11-20T00:00:00Z',
  });

  it('flags open work on the frozen surface', () => {
    const s = state({
      comments: [decision],
      workItems: [
        item({
          key: 'PAY-2',
          summary: 'Add cursor pagination',
          labels: ['api'],
          status: 'In Progress',
          statusCategory: 'in-progress',
          updatedAt: '2026-12-06T00:00:00Z',
        }),
      ],
    });
    const [finding] = apiFreezeDrift(s, decisionsOf(s));
    expect(finding?.severity).toBe('high');
    expect(finding?.title).toContain('public-rest-api');
  });

  it('does not flag finished work', () => {
    const s = state({
      comments: [decision],
      workItems: [
        item({
          key: 'PAY-3',
          summary: 'Add cursor pagination',
          labels: ['api'],
          status: 'Done',
          statusCategory: 'done',
          updatedAt: '2026-11-25T00:00:00Z',
        }),
      ],
    });
    expect(apiFreezeDrift(s, decisionsOf(s))).toHaveLength(0);
  });

  it('keeps only the newest decision per surface', () => {
    const s = state({
      comments: [
        decision,
        comment({
          id: '12',
          body: 'Decision: we freeze the public REST API for v2.5 again, firmly.',
          createdAt: '2026-11-28T00:00:00Z',
        }),
      ],
      workItems: [
        item({
          key: 'PAY-4',
          summary: 'Endpoint change',
          labels: ['api'],
          status: 'In Progress',
          statusCategory: 'in-progress',
          updatedAt: '2026-12-06T00:00:00Z',
        }),
      ],
    });
    expect(apiFreezeDrift(s, decisionsOf(s))).toHaveLength(1);
  });
});

describe('deadlineDrift', () => {
  it('flags a release dated differently from the decision', () => {
    const s = state({
      comments: [
        comment({
          id: '20',
          body: 'We decided v2.5 ships on 2026-12-18.',
          createdAt: '2026-11-04T00:00:00Z',
        }),
      ],
      releases: [release({ name: 'v2.5', releaseDate: '2026-12-04T00:00:00Z' })],
    });
    const [finding] = deadlineDrift(s, decisionsOf(s));
    expect(finding?.severity).toBe('high');
    expect(finding?.detail).toContain('18 Dec 2026');
    expect(finding?.detail).toContain('4 Dec 2026');
  });

  it('flags a release with no date at all', () => {
    const s = state({
      comments: [
        comment({
          id: '21',
          body: 'We decided v2.5 ships on 2026-12-18.',
          createdAt: '2026-11-04T00:00:00Z',
        }),
      ],
      releases: [release({ name: 'v2.5', releaseDate: null })],
    });
    const [finding] = deadlineDrift(s, decisionsOf(s));
    expect(finding?.severity).toBe('medium');
  });

  it('says nothing when the dates agree', () => {
    const s = state({
      comments: [
        comment({
          id: '22',
          body: 'We decided v2.5 ships on 2026-12-18.',
          createdAt: '2026-11-04T00:00:00Z',
        }),
      ],
      releases: [release({ name: 'v2.5', releaseDate: '2026-12-18T00:00:00Z' })],
    });
    expect(deadlineDrift(s, decisionsOf(s))).toHaveLength(0);
  });
});

describe('target release resolution', () => {
  const pageWith = (body: string) =>
    page({ id: '900', title: 'Payments — release decisions', body });

  it('does not fall back to another unreleased version when the named version is missing', () => {
    // The decision names v2.6, which Jira does not have. v2.5 is the only
    // unreleased version, so the old resolver compared v2.5 against a date
    // decided for v2.6 and reported a drift that never existed.
    const s = state({
      pages: [
        pageWith(
          [
            ':::decision',
            'kind: deadline',
            'target: v2.6',
            'date: 2026-12-18',
            'statement: Ship v2.6 on 18 December',
            ':::',
          ].join('\n'),
        ),
      ],
      releases: [
        release({ name: 'v2.4', status: 'released', releaseDate: '2026-10-30T00:00:00Z' }),
        release({ name: 'v2.5', releaseDate: '2026-12-04T00:00:00Z' }),
      ],
    });
    const findings = deadlineDrift(s, decisionsOf(s));
    expect(findings).toHaveLength(1);
    const [finding] = findings;
    expect(finding?.severity).toBe('medium');
    expect(finding?.title).toContain('v2.6');
    expect(finding?.title).not.toContain('drifted');
    expect(finding?.detail).toContain('18 Dec 2026');
    expect(finding?.detail).toContain('v2.6');
  });

  it('still compares against the only unreleased version when no version is named', () => {
    const s = state({
      pages: [
        pageWith(
          [
            ':::decision',
            'kind: deadline',
            'date: 2026-12-18',
            'statement: Ship the next release on 18 December',
            ':::',
          ].join('\n'),
        ),
      ],
      releases: [release({ name: 'v2.5', releaseDate: '2026-12-04T00:00:00Z' })],
    });
    const [finding] = deadlineDrift(s, decisionsOf(s));
    expect(finding?.severity).toBe('high');
    expect(finding?.title).toContain('v2.5');
    expect(finding?.title).toContain('drifted');
  });

  it('says nothing when an unnamed target is ambiguous between two unreleased versions', () => {
    const s = state({
      pages: [
        pageWith(
          [
            ':::decision',
            'kind: deadline',
            'date: 2026-12-18',
            'statement: Ship the next release on 18 December',
            ':::',
          ].join('\n'),
        ),
      ],
      releases: [
        release({ name: 'v2.5', releaseDate: '2026-12-04T00:00:00Z' }),
        release({ name: 'v2.6', releaseDate: '2027-01-15T00:00:00Z' }),
      ],
    });
    expect(deadlineDrift(s, decisionsOf(s))).toHaveLength(0);
  });

  it('matches a version name with or without its leading v', () => {
    const s = state({
      pages: [
        pageWith(
          [
            ':::decision',
            'kind: deadline',
            'target: 2.6',
            'date: 2026-12-18',
            'statement: Ship v2.6 on 18 December',
            ':::',
          ].join('\n'),
        ),
      ],
      releases: [release({ name: 'v2.6', releaseDate: '2026-12-20T00:00:00Z' })],
    });
    const [finding] = deadlineDrift(s, decisionsOf(s));
    expect(finding?.title).toContain('v2.6');
    expect(finding?.title).toContain('drifted');
  });

  it('reports a scope cut against a missing version instead of the wrong release', () => {
    const s = state({
      pages: [
        pageWith(
          [
            ':::decision',
            'kind: scope-cut',
            'target: v2.6',
            'item: csv export',
            'statement: Cut CSV export from v2.6',
            ':::',
          ].join('\n'),
        ),
      ],
      releases: [release({ name: 'v2.5', workItemKeys: ['PAY-5'] })],
      workItems: [item({ key: 'PAY-5', summary: 'CSV export for finance', labels: ['export'] })],
    });
    const findings = scopeCutDrift(s, decisionsOf(s));
    expect(findings).toHaveLength(1);
    const [finding] = findings;
    expect(finding?.severity).toBe('medium');
    expect(finding?.title).toContain('v2.6');
    expect(finding?.detail).not.toContain('still in v2.5');
  });
});

describe('scopeCutDrift', () => {
  it('flags work that is still in the release', () => {
    const s = state({
      comments: [
        comment({
          id: '30',
          body: "We're cutting CSV export from v2.5 so the team can focus.",
          createdAt: '2026-11-19T00:00:00Z',
        }),
      ],
      releases: [release({ name: 'v2.5', workItemKeys: ['PAY-5', 'PAY-6'] })],
      workItems: [
        item({
          key: 'PAY-5',
          summary: 'CSV export for finance',
          labels: ['export'],
          status: 'In Progress',
          statusCategory: 'in-progress',
          updatedAt: '2026-12-01T00:00:00Z',
        }),
      ],
    });
    const [finding] = scopeCutDrift(s, decisionsOf(s));
    expect(finding?.severity).toBe('medium');
    expect(finding?.detail).toContain('PAY-5');
  });
});

describe('ownerDrift', () => {
  it('flags work assigned to someone other than the named owner', () => {
    const s = state({
      comments: [
        comment({
          id: '40',
          body: 'DRI for the refunds migration is @priya.n',
          createdAt: '2026-11-25T00:00:00Z',
        }),
      ],
      workItems: [
        item({
          key: 'PAY-7',
          summary: 'Refunds migration: backfill',
          status: 'In Progress',
          statusCategory: 'in-progress',
          assignee: 'marco.russo',
          updatedAt: '2026-12-02T00:00:00Z',
        }),
      ],
    });
    const [finding] = ownerDrift(s, decisionsOf(s));
    expect(finding?.severity).toBe('low');
    expect(finding?.detail).toContain('marco.russo');
  });
});

describe('silentSupersede', () => {
  it('links a newer decision over an older one on the same scope', () => {
    const s = state({
      releases: [release({ name: 'v2.5', releaseDate: '2026-12-18T00:00:00Z' })],
      comments: [
        comment({
          id: '50',
          body: 'We decided v2.5 ships on 2026-11-27.',
          createdAt: '2026-10-30T00:00:00Z',
        }),
        comment({
          id: '51',
          body: 'We decided v2.5 ships on 2026-12-18.',
          createdAt: '2026-11-04T00:00:00Z',
        }),
      ],
    });
    const decisions = decisionsOf(s);
    const { findings, decisions: updated } = silentSupersede(s, decisions);
    expect(findings).toHaveLength(1);
    const older = updated.find((d) => d.decidedAt === '2026-10-30T00:00:00Z');
    expect(older?.supersededBy).toBeTruthy();
  });

  it('does not pair decisions about different scopes', () => {
    const s = state({
      comments: [
        comment({
          id: '52',
          body: 'We decided not to add any new third-party dependencies to the checkout service.',
          createdAt: '2026-11-01T00:00:00Z',
        }),
        comment({
          id: '53',
          body: 'We decided not to add any new third-party dependencies to the webhook dispatcher.',
          createdAt: '2026-11-08T00:00:00Z',
        }),
      ],
      workItems: [
        item({ key: 'PAY-8', summary: 'Checkout', labels: ['checkout'] }),
        item({ key: 'PAY-9', summary: 'Webhooks', labels: ['webhooks'] }),
      ],
    });
    const { findings } = silentSupersede(s, decisionsOf(s));
    expect(findings).toHaveLength(0);
  });
});

describe('staleDecisions', () => {
  it('nudges a decision older than 30 days that still governs moving work', () => {
    const s = state({
      comments: [
        comment({
          id: '60',
          body: 'We decided not to add any new third-party dependencies to the webhook dispatcher.',
          createdAt: '2026-10-05T00:00:00Z',
        }),
      ],
      workItems: [
        item({
          key: 'PAY-10',
          summary: 'Webhook signature v2',
          labels: ['webhooks'],
          status: 'In Progress',
          statusCategory: 'in-progress',
          updatedAt: '2026-12-01T00:00:00Z',
        }),
      ],
    });
    const [finding] = staleDecisions(s, decisionsOf(s));
    expect(finding?.severity).toBe('low');
    expect(finding?.title).toContain('66-day-old');
  });

  it('ignores fresh decisions', () => {
    const s = state({
      comments: [
        comment({
          id: '61',
          body: 'We decided not to add any new third-party dependencies to the webhook dispatcher.',
          createdAt: '2026-12-01T00:00:00Z',
        }),
      ],
      workItems: [
        item({
          key: 'PAY-11',
          summary: 'Webhook signature v2',
          labels: ['webhooks'],
          status: 'In Progress',
          statusCategory: 'in-progress',
          updatedAt: '2026-12-05T00:00:00Z',
        }),
      ],
    });
    expect(staleDecisions(s, decisionsOf(s))).toHaveLength(0);
  });
});
