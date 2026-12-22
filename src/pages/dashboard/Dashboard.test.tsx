import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import Dashboard from './Dashboard';

const authState = vi.hoisted(() => ({
  role: 'editor' as 'editor' | 'org_admin',
  permissions: new Set<string>(['project.view', 'job.view']),
}));

vi.mock('@/lib/synkazoAuth', () => ({
  useSynkazoAuth: () => ({
    currentUser: {
      id: 'user-1',
      email: 'qf4@example.com',
      fullName: 'QF 4',
      role: authState.role,
      organisationId: 'org-1',
    },
    hasRole: (r: string) => authState.role === r,
    hasPermission: (p: string) => authState.permissions.has(p),
  }),
}));

vi.mock('@/queries/useDashboard', () => ({
  useDashboardSummaryQuery: () => ({
    data: undefined,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useDashboardSyncMetricsQuery: () => ({
    data: undefined,
    isLoading: false,
    isPlaceholderData: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useOrgSyncLogsQuery: () => ({
    data: { data: [], total: 0, page: 1, limit: 7 },
    isLoading: false,
    isPlaceholderData: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock('@/queries/useProjects', () => ({
  useProjectsQuery: () => ({
    data: [{ id: 'proj-1', name: 'ServiceTitan', status: 'active' }],
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock('@/queries/useJobs', () => ({
  useJobsQuery: () => ({
    data: [
      {
        id: 'job-1',
        name: 'Sync Contacts',
        projectId: 'proj-1',
        status: 'active',
        isEnabled: true,
        recordsSynced: 42,
      },
    ],
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock('@/queries/useConnections', () => ({
  useConnectionsQuery: () => ({
    data: [],
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock('@/components/shared/AccountContextAlert', () => ({
  default: () => null,
}));

describe('Dashboard for editors', () => {
  beforeEach(() => {
    authState.role = 'editor';
    authState.permissions = new Set(['project.view', 'job.view']);
  });

  afterEach(() => {
    cleanup();
  });

  it('renders dashboard stats for an editor without showing Something went wrong', () => {
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();
    expect(screen.getByText('Total Projects')).toBeInTheDocument();
    expect(screen.getByText('Active Sync Jobs')).toBeInTheDocument();
    expect(screen.getByText('Records Synced')).toBeInTheDocument();
    expect(screen.queryByText('Sync Metrics')).not.toBeInTheDocument();
  });

  it('shows Permission required when project.view is missing', () => {
    authState.permissions = new Set(['job.view']);
    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Dashboard />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.queryByText('Something went wrong')).not.toBeInTheDocument();
    expect(screen.getByText('Permission required')).toBeInTheDocument();
  });
});
