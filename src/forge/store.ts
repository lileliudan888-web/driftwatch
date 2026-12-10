import { kvs } from '@forge/kvs';
import type { RecordedDecision } from '../core/ledger.js';

/**
 * Recorded decisions live in Forge storage, per project. Small, append-only,
 * and scoped to the installation — no external database to run.
 */
const key = (projectKey: string) => `driftwatch:decisions:${projectKey}`;

export class DecisionStore {
  async list(projectKey: string): Promise<RecordedDecision[]> {
    const stored = await kvs.get<RecordedDecision[]>(key(projectKey));
    return stored ?? [];
  }

  async add(entry: RecordedDecision): Promise<RecordedDecision[]> {
    const existing = await this.list(entry.projectKey);
    const next = [entry, ...existing].slice(0, 500);
    await kvs.set(key(entry.projectKey), next);
    return next;
  }
}
