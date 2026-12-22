import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import OrganisationSupportPage from './OrganisationSupportPage';

const mocks = vi.hoisted(() => ({
  org: {
    id: 'org-1',
    name: 'Quantum 4',
    slug: 'quantum-4',
    status: 'active',
    plan: { id: 'plan-1', name: 'Elite' },
    owner: {
      id: 'owner-1',
      email: 'owner@quantum4.io',
      fullName: 'Jane Owner',
    },
    paymentHoldActive: false,
    syncHealth: {
      isWorkHeld: false,
    },
  },
}));

vi.mock('@/queries/useSuperAdmin', () => ({
  useSuperAdminOrganisationQuery: () => ({
    data: mocks.org,
    isLoading: false,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useSuperAdminNotesQuery: () => ({
    data: [],
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useCreateSuperAdminNoteMutation: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
  useDeleteSuperAdminNoteMutation: () => ({
    mutateAsync: vi.fn(),
    isPending: false,
  }),
}));

describe('OrganisationSupportPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it('renders support contact and account overview without the audit trail link', () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter
          initialEntries={['/super-admin/organisations/org-1/support']}
        >
          <Routes>
            <Route
              path="/super-admin/organisations/:organisationId/support"
              element={<OrganisationSupportPage />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(screen.getByText('Support & Escalation')).toBeInTheDocument();
    expect(screen.getByText('Jane Owner')).toBeInTheDocument();
    expect(screen.getByText('owner@quantum4.io')).toBeInTheDocument();
    expect(screen.getByText('Elite')).toBeInTheDocument();
    expect(screen.getByText('Good standing')).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: /View Organisation Audit Trail/i }),
    ).not.toBeInTheDocument();
  });
});
