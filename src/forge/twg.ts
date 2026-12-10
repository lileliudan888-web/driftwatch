import api from '@forge/api';
import type { PullRequest } from '../core/types.js';

/**
 * Teamwork Graph (Preview) access.
 *
 * Two rules shape this file:
 *  1. Every call runs as the current user, so results are permission-filtered
 *     for whoever is looking at the app — never for the app itself.
 *  2. Graph data is an enrichment, not a dependency: if a scope is missing or
 *     the graph lags, the app falls back to Jira/Confluence REST and still works.
 */

interface TwgResponse {
  data?: Record<string, unknown> | null;
  errors?: Array<Record<string, unknown>>;
}

export async function twgQuery<T>(
  query: string,
  variables?: Record<string, unknown>,
): Promise<T | null> {
  try {
    const response = (await api.asUser().requestTeamworkGraph(query, variables)) as TwgResponse;
    if (response.errors?.length) {
      console.warn(
        '[driftwatch] Teamwork Graph returned field errors; using what came back.',
        JSON.stringify(response.errors).slice(0, 400),
      );
    }
    return (response.data as T) ?? null;
  } catch (error) {
    console.warn(
      '[driftwatch] Teamwork Graph unavailable, continuing with REST data only:',
      (error as Error).message,
    );
    return null;
  }
}

const LINKED_PULL_REQUESTS = `
  query LinkedPullRequests($id: ID!) {
    jiraWorkItemLinkedExternalPullRequests(id: $id) {
      edges {
        node {
          id
          title
          url
          status
          openedAt
        }
      }
    }
  }
`;

interface TwgConnection {
  edges?: Array<{ node?: Record<string, unknown> }>;
}

function readString(node: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = node[key];
    if (typeof value === 'string' && value.length > 0) return value;
  }
  return null;
}

/**
 * Pull requests linked to a work item, as the graph knows them.
 * The Preview schema can return slightly different field names per connector,
 * so each field is read defensively rather than destructured.
 */
export async function linkedPullRequests(
  workItemAri: string,
  workItemKey: string,
): Promise<PullRequest[]> {
  const data = await twgQuery<{ jiraWorkItemLinkedExternalPullRequests?: TwgConnection }>(
    LINKED_PULL_REQUESTS,
    { id: workItemAri },
  );
  const edges = data?.jiraWorkItemLinkedExternalPullRequests?.edges ?? [];
  const out: PullRequest[] = [];
  for (const edge of edges) {
    const node = edge.node;
    if (!node) continue;
    const id = readString(node, 'id') ?? '';
    if (!id) continue;
    const status = (readString(node, 'status', 'state', 'pullRequestState') ?? 'open').toLowerCase();
    out.push({
      id,
      title: readString(node, 'title', 'name') ?? `${workItemKey} pull request`,
      url: readString(node, 'url', 'href') ?? '',
      state: status.includes('merged') ? 'merged' : status.includes('declin') ? 'declined' : 'open',
      workItemKey,
      files: [],
      addedDependencies: [],
      openedAt: readString(node, 'openedAt', 'createdAt') ?? new Date().toISOString(),
      author: readString(node, 'author', 'authorName') ?? 'unknown',
    });
  }
  return out;
}

/** Jira work item ARI, the identifier the graph expects. */
export function workItemAri(cloudId: string, issueId: string): string {
  return `ari:cloud:jira:${cloudId}:issue/${issueId}`;
}
