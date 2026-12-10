import type { ProjectState, WorkItem, Release, PullRequest, CommentRecord, PageRecord } from '../src/core/types.js';

export function item(partial: Partial<WorkItem> & { key: string; summary: string }): WorkItem {
  return {
    issueType: 'Story',
    status: 'To Do',
    statusCategory: 'todo',
    labels: [],
    components: [],
    assignee: null,
    fixVersions: [],
    updatedAt: '2026-11-01T00:00:00Z',
    url: `https://acme-demo.atlassian.net/browse/${partial.key}`,
    ...partial,
  };
}

export function release(partial: Partial<Release> & { name: string }): Release {
  return {
    status: 'unreleased',
    releaseDate: null,
    workItemKeys: [],
    url: `https://acme-demo.atlassian.net/projects/PAY/versions/${partial.name}`,
    ...partial,
  };
}

export function pr(partial: Partial<PullRequest> & { id: string; title: string }): PullRequest {
  return {
    url: `https://bitbucket.org/acme/payments/pull-requests/${partial.id}`,
    state: 'merged',
    workItemKey: null,
    files: [],
    addedDependencies: [],
    openedAt: '2026-11-15T00:00:00Z',
    author: 'dana.lee',
    ...partial,
  };
}

export function comment(partial: Partial<CommentRecord> & { id: string; body: string; createdAt: string }): CommentRecord {
  return {
    workItemKey: 'PAY-1',
    author: 'dana.lee',
    url: `https://acme-demo.atlassian.net/browse/PAY-1?focusedCommentId=${partial.id}`,
    ...partial,
  };
}

export function page(partial: Partial<PageRecord> & { id: string; title: string; body: string }): PageRecord {
  return {
    spaceKey: 'PAY',
    url: `https://acme-demo.atlassian.net/wiki/spaces/PAY/pages/${partial.id}`,
    updatedAt: '2026-11-01T00:00:00Z',
    contributors: ['dana.lee'],
    ...partial,
  };
}

export function state(partial: Partial<ProjectState> = {}): ProjectState {
  return {
    projectKey: 'PAY',
    projectName: 'Payments Platform',
    siteName: 'acme-demo.atlassian.net',
    capturedAt: '2026-12-10T00:00:00Z',
    workItems: [],
    releases: [],
    pullRequests: [],
    comments: [],
    pages: [],
    ...partial,
  };
}
