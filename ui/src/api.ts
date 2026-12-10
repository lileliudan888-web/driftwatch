import fixture from '../../fixtures/pay-project.json';
import { analyze } from '../../src/core/analyze.js';
import type { ProjectState, RadarReport } from '../../src/core/types.js';

export type DataMode = 'forge' | 'snapshot';

export interface RadarResponse {
  report: RadarReport;
  mode: DataMode;
}

/**
 * Inside Jira the app talks to its own resolver; opened as a plain page it runs
 * the identical engine over the bundled demo snapshot, so a reviewer can see
 * the product without installing anything.
 */
export function isForgeHost(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function loadRadar(projectKey?: string): Promise<RadarResponse> {
  if (isForgeHost()) {
    const { invoke } = await import('@forge/bridge');
    const report = (await invoke('getRadar', projectKey ? { projectKey } : undefined)) as RadarReport;
    return { report, mode: 'forge' };
  }
  return { report: analyze(fixture as unknown as ProjectState), mode: 'snapshot' };
}

export async function recordDecision(payload: Record<string, unknown>): Promise<RadarResponse> {
  if (!isForgeHost()) {
    throw new Error('Recording needs a Jira site — this page is running the demo snapshot.');
  }
  const { invoke } = await import('@forge/bridge');
  const report = (await invoke('recordDecision', payload)) as RadarReport;
  return { report, mode: 'forge' };
}
