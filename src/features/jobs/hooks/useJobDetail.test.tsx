import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useJobDetailQuery } from './useJobDetail';

import { jobsApi } from '@/api/jobs';
import { syncLogsApi } from '@/api/syncLogs';

const authState = vi.hoisted(() => ({
  permissions: new Set<string>(['project.view', 'job.view']),
}));

vi.mock('@/lib/synkazoAuth', () => ({
  useSynkazoAuth: () => ({
    hasPermission: (p: string) => authState.permissions.has(p),
  }),
}));

vi.mock('@/api/jobs', () => ({
  jobsApi: {
    getJob: vi.fn(),
    listFieldMappings: vi.fn(),
    getPipelineStatus: vi.fn(),
  },
}));

vi.mock('@/api/syncLogs', () => ({
  syncLogsApi: {
    listRunLogs: vi.fn(),
  },
}));

vi.mock('@/api/connections', () => ({
  connectionsApi: {
    listProjectConnections: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock('@/api/projects', () => ({
  projectsApi: {
    getProject: vi.fn().mockResolvedValue({ id: 'proj-1', name: 'Project 1' }),
  },
}));

describe('useJobDetailQuery', () => {
  beforeEach(() => {
    authState.permissions = new Set(['project.view', 'job.view']);
    vi.mocked(jobsApi.getJob).mockResolvedValue({
      id: 'job-1',
      name: 'Contacts Sync',
      projectId: 'proj-1',
    } as never);
    vi.mocked(jobsApi.listFieldMappings).mockResolvedValue([]);
    vi.mocked(jobsApi.getPipelineStatus).mockResolvedValue({
      required: false,
      configured: true,
    } as never);
    vi.mocked(syncLogsApi.listRunLogs).mockRejectedValue({
      response: { status: 403 },
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  function wrapper({ children }: { children: ReactNode }) {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  }

  it('loads job detail cleanly even when user does not have logs.view permission', async () => {
    const { result } = renderHook(() => useJobDetailQuery('proj-1', 'job-1'), {
      wrapper,
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(syncLogsApi.listRunLogs).not.toHaveBeenCalled();
    expect(result.current.data?.job.name).toBe('Contacts Sync');
    expect(result.current.data?.runLogs).toEqual([]);
  });

  it('does not fetch job detail when job.view permission is missing', () => {
    authState.permissions = new Set(['project.view']);
    const { result } = renderHook(() => useJobDetailQuery('proj-1', 'job-1'), {
      wrapper,
    });

    expect(result.current.fetchStatus).toBe('idle');
    expect(jobsApi.getJob).not.toHaveBeenCalled();
  });
});
