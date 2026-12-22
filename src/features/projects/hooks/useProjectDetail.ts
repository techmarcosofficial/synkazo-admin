import { useQuery, useQueryClient } from '@tanstack/react-query';

import { connectionsApi } from '@/api/connections';
import { jobsApi } from '@/api/jobs';
import { projectsApi } from '@/api/projects';
import { syncLogsApi } from '@/api/syncLogs';
import { useSynkazoAuth } from '@/lib/synkazoAuth';
import type { Connection, Job, Project, ProjectEnvironment } from '@/types';

export interface ProjectExt extends Project {
  activeEnvironment?: ProjectEnvironment;
  environmentActivatedAt?: string | null;
  lastSyncedAt?: string | null;
  description?: string;
  totalRecordsSynced?: number;
  totalErrorCount?: number;
}

export interface JobExt extends Job {
  syncDirection?: string;
  recordsSynced?: number;
  errorCount?: number;
  scheduleTimes?: string[];
  scheduleDays?: number[];
  scheduleMode?: string;
}

export type ConnectionExt = Connection;

export interface ProjectActivityLogMetadata {
  triggeredBy?: string;
  status?:
    | 'success'
    | 'partial'
    | 'failed'
    | 'cancelled'
    | 'limit_reached'
    | 'time_limit_reached';
  jobName?: string;
  projectName?: string;
  sourceObject?: string;
  destObject?: string;
  sourcePlatformId?: string;
  destPlatformId?: string;
  recordsFailed?: number;
}

export interface ProjectActivityLog {
  id: string;
  level: string;
  message: string;
  createdAt?: string;
  jobId?: string | null;
  jobRunId?: string | null;
  recordsProcessed?: number;
  durationMs?: number | null;
  metadata?: ProjectActivityLogMetadata | null;
}

export interface ProjectDetailData {
  project: ProjectExt;
  jobs: JobExt[];
  connections: ConnectionExt[];
  logs: ProjectActivityLog[];
}

export function projectDetailQueryKey(projectId: string) {
  return ['projects', 'detail-bundle', projectId] as const;
}

// One composite query for the whole ProjectDetail page — project, jobs,
// connections, and logs are loaded and refreshed together (matching the
// original page's single loadData() bootstrap), so they're modeled as one
// cached unit rather than four independent queries.
//
// projectId may be null/undefined for conditionally active consumers;
// `enabled` keeps the query dormant until an id is available.
export function useProjectDetailQuery(projectId: string | null | undefined) {
  const { hasPermission } = useSynkazoAuth();
  const canViewProject = hasPermission('project.view');
  const canViewJobs = hasPermission('job.view');
  const canViewLogs = hasPermission('logs.view');
  return useQuery({
    queryKey: projectDetailQueryKey(projectId ?? ''),
    select: (detail) =>
      canViewJobs && canViewLogs
        ? detail
        : {
            ...detail,
            jobs: canViewJobs ? detail.jobs : [],
            logs: canViewLogs ? detail.logs : [],
          },
    queryFn: async (): Promise<ProjectDetailData> => {
      const id = projectId!;
      const [proj, allJobs, allConns, logsRes] = await Promise.all([
        projectsApi.getProject(id),
        canViewJobs ? jobsApi.listJobs(id) : Promise.resolve([]),
        connectionsApi.listProjectConnections(id),
        canViewLogs
          ? syncLogsApi.listProjectSyncLogs(id, { limit: 50 })
          : Promise.resolve([]),
      ]);
      const rawLogs = ((logsRes as { data?: unknown[] }).data ||
        logsRes) as ProjectActivityLog[];
      return {
        project: proj as ProjectExt,
        jobs: (allJobs as JobExt[]).sort(
          (a, b) =>
            new Date(b.createdAt ?? 0).getTime() -
            new Date(a.createdAt ?? 0).getTime(),
        ),
        connections: allConns as ConnectionExt[],
        logs: rawLogs.sort(
          (a, b) =>
            new Date(b.createdAt ?? 0).getTime() -
            new Date(a.createdAt ?? 0).getTime(),
        ),
      };
    },
    enabled: !!projectId && canViewProject,
  });
}

// Optimistic cache patches for the handful of mutation sites on this page
// that used to call setProject()/setConnections() directly — keeps the UI
// responsive without waiting on the next refetch/SSE event.
export function useProjectDetailCacheHelpers(projectId: string) {
  const queryClient = useQueryClient();
  const key = projectDetailQueryKey(projectId);
  return {
    patchProject: (patch: Partial<ProjectExt>) =>
      queryClient.setQueryData<ProjectDetailData>(key, (old) =>
        old ? { ...old, project: { ...old.project, ...patch } } : old,
      ),
    setConnections: (conns: ConnectionExt[]) =>
      queryClient.setQueryData<ProjectDetailData>(key, (old) =>
        old ? { ...old, connections: conns } : old,
      ),
  };
}
