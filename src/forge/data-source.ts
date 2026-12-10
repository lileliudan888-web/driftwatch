import api, { route } from '@forge/api';
import { adfToText, storageToText } from './adf';
import { linkedPullRequests, workItemAri } from './twg';
import type {
  CommentRecord,
  IssueStatusCategory,
  PageRecord,
  ProjectState,
  PullRequest,
  Release,
  WorkItem,
} from '../core/types';

/** Where Driftwatch gets its snapshot. One interface, two implementations. */
export interface RadarDataSource {
  load(projectKey: string): Promise<ProjectState>;
}

const MAX_ISSUES = 150;
const MAX_COMMENTS_PER_ISSUE = 40;
const MAX_PAGES = 20;

interface JiraIssue {
  id: string;
  key: string;
  fields: {
    summary?: string;
    status?: { name?: string; statusCategory?: { key?: string } };
    labels?: string[];
    components?: Array<{ name?: string }>;
    assignee?: { displayName?: string; accountId?: string } | null;
    fixVersions?: Array<{ name?: string }>;
    updated?: string;
    issuetype?: { name?: string };
  };
}

function statusCategoryOf(key: string | undefined): IssueStatusCategory {
  if (key === 'done') return 'done';
  if (key === 'indeterminate') return 'in-progress';
  return 'todo';
}

/**
 * Reads the project through the user's own permissions:
 * Jira REST for work items, versions and comments; Confluence REST for the
 * decision pages; Teamwork Graph for linked pull requests.
 */
export class ForgeDataSource implements RadarDataSource {
  private readonly issueIds = new Map<string, string>();

  constructor(
    private readonly siteName: string,
    private readonly cloudId: string = '',
  ) {}

  async load(projectKey: string): Promise<ProjectState> {
    const [issues, releases] = await Promise.all([
      this.issues(projectKey),
      this.releases(projectKey),
    ]);
    const [comments, pages, pullRequests] = await Promise.all([
      this.comments(issues),
      this.pages(),
      this.pullRequests(issues),
    ]);

    return {
      projectKey,
      projectName: projectKey,
      siteName: this.siteName,
      capturedAt: new Date().toISOString(),
      workItems: issues,
      releases,
      pullRequests,
      comments,
      pages,
    };
  }

  private async issues(projectKey: string): Promise<WorkItem[]> {
    const jql = `project = "${projectKey}" ORDER BY updated DESC`;
    const fields = 'summary,status,labels,components,assignee,fixVersions,updated,issuetype';
    let response;
    try {
      response = await api.asUser().requestJira(
        route`/rest/api/3/search/jql?jql=${jql}&maxResults=${MAX_ISSUES}&fields=${fields}`,
      );
    } catch (error) {
      // Never let a Forge auth error escape: the platform reads a raw 401 as a
      // lost consent and re-prompts, which loops. Surface a plain message.
      throw new Error(
        `Jira could not be read for ${projectKey} (${(error as Error).message}). ` +
          'Check that this account can see the project and has granted Driftwatch access.',
      );
    }
    if (!response.ok) {
      throw new Error(
        `Jira could not be read for ${projectKey} (HTTP ${response.status}). ` +
          'Check that this account can see the project and has granted Driftwatch access.',
      );
    }
    const body = (await response.json()) as { issues?: JiraIssue[] };
    return (body.issues ?? []).map((issue) => {
      this.issueIds.set(issue.key, issue.id);
      return {
      key: issue.key,
      summary: issue.fields.summary ?? '',
      issueType: issue.fields.issuetype?.name ?? 'Task',
      status: issue.fields.status?.name ?? 'Unknown',
      statusCategory: statusCategoryOf(issue.fields.status?.statusCategory?.key),
      labels: issue.fields.labels ?? [],
      components: (issue.fields.components ?? []).map((c) => c.name ?? '').filter(Boolean),
      assignee: issue.fields.assignee?.accountId ?? null,
      fixVersions: (issue.fields.fixVersions ?? []).map((v) => v.name ?? '').filter(Boolean),
      updatedAt: issue.fields.updated ?? new Date().toISOString(),
      url: `https://${this.siteName}/browse/${issue.key}`,
    };
    });
  }

  private async releases(projectKey: string): Promise<Release[]> {
    let response;
    try {
      response = await api.asUser().requestJira(
        route`/rest/api/3/project/${projectKey}/versions`,
      );
    } catch (error) {
      console.warn('[driftwatch] Jira versions unavailable:', (error as Error).message);
      return [];
    }
    if (!response.ok) return [];
    const versions = (await response.json()) as Array<{
      id: string;
      name: string;
      released?: boolean;
      archived?: boolean;
      releaseDate?: string;
    }>;
    return versions.map((version) => ({
      name: version.name,
      status: version.archived ? 'archived' : version.released ? 'released' : 'unreleased',
      releaseDate: version.releaseDate ?? null,
      workItemKeys: [],
      url: `https://${this.siteName}/projects/${projectKey}/versions/${version.id}`,
    }));
  }

  private async comments(issues: WorkItem[]): Promise<CommentRecord[]> {
    const out: CommentRecord[] = [];
    // Only issues updated in the recent past can carry live decisions; going
    // wider costs API calls without adding ledger entries.
    const candidates = issues.slice(0, 60);
    for (const issue of candidates) {
      let response;
      try {
        response = await api.asUser().requestJira(
          route`/rest/api/3/issue/${issue.key}/comment?maxResults=${MAX_COMMENTS_PER_ISSUE}&orderBy=-created`,
        );
      } catch (error) {
        console.warn('[driftwatch] comments unavailable for', issue.key, (error as Error).message);
        continue;
      }
      if (!response.ok) continue;
      const body = (await response.json()) as {
        comments?: Array<{
          id: string;
          body?: unknown;
          author?: { displayName?: string; accountId?: string };
          created?: string;
        }>;
      };
      for (const comment of body.comments ?? []) {
        const text = adfToText(comment.body);
        if (!text) continue;
        out.push({
          id: comment.id,
          workItemKey: issue.key,
          body: text,
          author: comment.author?.accountId ?? comment.author?.displayName ?? 'unknown',
          createdAt: comment.created ?? issue.updatedAt,
          url: `https://${this.siteName}/browse/${issue.key}?focusedCommentId=${comment.id}`,
        });
      }
    }
    return out;
  }

  private async pages(): Promise<PageRecord[]> {
    const cql = 'type=page AND (text~":::decision" OR title~"decision")';
    let response;
    try {
      // Confluence content is read through the Confluence API; asking the Jira
      // token service for a /wiki path is what produced a 401 here.
      response = await api.asUser().requestConfluence(
        route`/rest/api/content/search?cql=${cql}&limit=${MAX_PAGES}&expand=body.storage,version,history`,
      );
    } catch (error) {
      console.warn('[driftwatch] Confluence pages unavailable:', (error as Error).message);
      return [];
    }
    if (!response.ok) return [];
    const body = (await response.json()) as {
      results?: Array<{
        id: string;
        title: string;
        space?: { key?: string };
        body?: { storage?: { value?: string } };
        version?: { when?: string; by?: { displayName?: string; accountId?: string } };
        _links?: { webui?: string };
      }>;
    };
    return (body.results ?? []).map((page) => ({
      id: page.id,
      title: page.title,
      spaceKey: page.space?.key ?? 'UNKNOWN',
      body: storageToText(page.body?.storage?.value ?? ''),
      url: `https://${this.siteName}${page._links?.webui ?? `/wiki/pages/${page.id}`}`,
      updatedAt: page.version?.when ?? new Date().toISOString(),
      contributors: page.version?.by?.accountId ? [page.version.by.accountId] : [],
    }));
  }

  private async pullRequests(issues: WorkItem[]): Promise<PullRequest[]> {
    if (!this.cloudId) return [];
    const out: PullRequest[] = [];
    for (const issue of issues.slice(0, 40)) {
      const issueId = this.issueIds.get(issue.key) ?? issue.key;
      const ari = workItemAri(this.cloudId, issueId);
      const linked = await linkedPullRequests(ari, issue.key);
      out.push(...linked);
    }
    return out;
  }
}
