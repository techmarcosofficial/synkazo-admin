import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import InviteMemberDialog from './InviteMemberDialog';

const mockMutateAsync = vi.fn();

vi.mock('@/lib/synkazoAuth', () => ({
  useSynkazoAuth: () => ({
    currentUser: {
      id: 'admin-1',
      email: 'admin@acme.com',
      role: 'org_admin',
      organisationId: 'org-1',
    },
    hasPermission: () => true,
  }),
}));

vi.mock('@/queries/useInvitations', () => ({
  useCreateInvitationMutation: () => ({
    mutateAsync: mockMutateAsync,
    isPending: false,
  }),
}));

vi.mock('@/queries/useProjects', () => ({
  useProjectsQuery: () => ({
    data: [
      { id: 'proj-1', name: 'ServiceTitan 2', organisationId: 'org-1' },
      { id: 'proj-2', name: 'ServiceTitan', organisationId: 'org-1' },
    ],
    isLoading: false,
  }),
}));

describe('InviteMemberDialog', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    mockMutateAsync.mockReset().mockResolvedValue({});
  });

  afterEach(() => {
    cleanup();
  });

  it('shows horizontal Granular Capabilities on Step 2 and sends permissions with projectAccess', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const onOpenChange = vi.fn();

    render(
      <QueryClientProvider client={queryClient}>
        <InviteMemberDialog open={true} onOpenChange={onOpenChange} />
      </QueryClientProvider>,
    );

    await userEvent.type(
      screen.getByLabelText(/Email Address/i),
      'invitee@example.com',
    );
    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.click(await screen.findByText('ServiceTitan 2'));

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));

    expect(screen.getByText('Project Permissions')).toBeInTheDocument();
    expect(screen.getByText('Granular Capabilities')).toBeInTheDocument();
    expect(screen.getByLabelText('View Projects')).toBeChecked();
    expect(screen.getByLabelText('View Jobs')).toBeChecked();
    expect(screen.getByLabelText('Run Jobs')).toBeChecked();
    expect(screen.getByLabelText('Manage Connections')).not.toBeChecked();
    expect(screen.queryByText('project.view')).not.toBeInTheDocument();

    await userEvent.click(screen.getByLabelText('Edit Jobs'));
    await userEvent.click(screen.getByLabelText('Manage Connections'));
    await userEvent.click(
      screen.getByRole('button', { name: /Send Invitation/i }),
    );

    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledOnce());
    expect(mockMutateAsync).toHaveBeenCalledWith({
      email: 'invitee@example.com',
      role: 'editor',
      message: undefined,
      projectAccess: [{ projectId: 'proj-1', permissions: ['read', 'write'] }],
      permissions: [
        'project.view',
        'job.view',
        'job.run',
        'job.edit',
        'connection.manage',
      ],
    });
  });

  it('offers Select all projects in ProjectMultiSelect when inviting an editor', async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <InviteMemberDialog open={true} onOpenChange={vi.fn()} />
      </QueryClientProvider>,
    );

    await userEvent.type(
      screen.getByLabelText(/Email Address/i),
      'invitee-all@example.com',
    );
    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.click(await screen.findByText('Select all projects'));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await userEvent.click(
      screen.getByRole('button', { name: /Send Invitation/i }),
    );

    await waitFor(() => expect(mockMutateAsync).toHaveBeenCalledOnce());
    expect(mockMutateAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        email: 'invitee-all@example.com',
        projectAccess: [
          { projectId: 'proj-1', permissions: ['read', 'write'] },
          { projectId: 'proj-2', permissions: ['read', 'write'] },
        ],
      }),
    );
  });
});
