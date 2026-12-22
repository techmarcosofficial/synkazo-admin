import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import OrganisationActivityPage from './OrganisationActivityPage';

import { TooltipProvider } from '@/components/ui/tooltip';

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
}));

vi.mock('@/api/superAdminActivity', () => ({
  superAdminActivityApi: {
    list: mocks.list,
  },
}));

describe('OrganisationActivityPage', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    HTMLElement.prototype.hasPointerCapture = () => false;
    HTMLElement.prototype.setPointerCapture = () => {};
    HTMLElement.prototype.releasePointerCapture = () => {};

    mocks.list.mockResolvedValue({
      data: [
        {
          id: 'log-1',
          action: 'user.permissions_changed',
          resource: 'user',
          resourceId: 'user-1',
          severity: 'warning',
          actor: { id: 'sa-1', email: 'superadmin@synkazo.com' },
          details: null,
          createdAt: '2026-12-21T10:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      limit: 20,
    });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  function renderPage() {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    return render(
      <QueryClientProvider client={client}>
        <TooltipProvider>
          <MemoryRouter initialEntries={['/super-admin/organisations/org-1/activity']}>
            <Routes>
              <Route
                path="/super-admin/organisations/:organisationId/activity"
                element={<OrganisationActivityPage />}
              />
            </Routes>
          </MemoryRouter>
        </TooltipProvider>
      </QueryClientProvider>,
    );
  }

  it('filters by valid lowercase severity values (info, warning, critical), resource, and search', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('user.permissions_changed')).toBeInTheDocument();
    expect(screen.getByText('superadmin@synkazo.com')).toBeInTheDocument();
    expect(screen.getByText('20')).toBeInTheDocument();

    await user.click(
      screen.getByRole('combobox', { name: 'Filter activity by severity' }),
    );
    await user.click(screen.getByRole('option', { name: 'Critical' }));

    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        'org-1',
        expect.objectContaining({ severity: 'critical', page: 1 }),
      ),
    );

    await user.click(
      screen.getByRole('combobox', { name: 'Filter activity by resource' }),
    );
    await user.click(screen.getByRole('option', { name: 'Notes' }));

    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        'org-1',
        expect.objectContaining({
          severity: 'critical',
          resource: 'organisation_note',
          page: 1,
        }),
      ),
    );

    await user.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() =>
      expect(mocks.list).toHaveBeenLastCalledWith(
        'org-1',
        expect.objectContaining({
          severity: undefined,
          resource: undefined,
          search: undefined,
        }),
      ),
    );
  });
});
