import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import OrganisationsPage from './OrganisationsPage';

import type {
  AdminApiPlan,
  SuperAdminOrganisationListItem,
  SuperAdminPage,
} from '@/types';

const listRow = (
  overrides: Partial<SuperAdminOrganisationListItem> = {},
): SuperAdminOrganisationListItem => ({
  id: 'org-1',
  name: 'Northwind HVAC',
  slug: 'northwind',
  status: 'active',
  subscriptionStatus: 'active',
  owner: {
    id: 'user-1',
    email: 'owner@northwind.example',
    fullName: 'Owner Name',
    isActive: true,
  },
  plan: { id: 'plan-pro', name: 'Pro' },
  memberCount: 8,
  projectCount: 3,
  createdAt: new Date().toISOString(),
  ...overrides,
});

const planFixture = (overrides: Partial<AdminApiPlan> = {}): AdminApiPlan => ({
  id: 'plan-pro',
  name: 'Pro',
  description: null,
  sortOrder: 1,
  isActive: true,
  stripeProductId: 'prod_1',
  lockedFields: [],
  prices: [],
  features: {},
  ...overrides,
});

const mocks = vi.hoisted(() => ({
  page: null as SuperAdminPage<SuperAdminOrganisationListItem> | null,
  plans: [] as AdminApiPlan[],
  error: null as Error | null,
  provisionError: null as Error | null,
  lastParams: undefined as unknown,
  lastProvisionDto: undefined as unknown,
}));

vi.mock('@/api/superAdminOrganisations', () => ({
  superAdminOrganisationsApi: {
    list: vi.fn((params: unknown) => {
      mocks.lastParams = params;
      if (mocks.error) return Promise.reject(mocks.error);
      return Promise.resolve(mocks.page);
    }),
    provision: vi.fn((dto: unknown) => {
      mocks.lastProvisionDto = dto;
      if (mocks.provisionError) return Promise.reject(mocks.provisionError);
      return Promise.resolve({
        organisationId: 'org-new',
        slug: 'new-org',
        invitationId: 'inv-1',
        invitationSent: true,
        reused: false,
      });
    }),
  },
}));

vi.mock('@/api/billing', () => ({
  billingAdminApi: {
    listPlans: vi.fn(() => Promise.resolve(mocks.plans)),
  },
}));

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={queryClient}>
        <Routes>
          <Route
            path="/super-admin/organisations"
            element={<OrganisationsPage />}
          />
        </Routes>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  HTMLElement.prototype.scrollIntoView = vi.fn();
  mocks.page = { data: [listRow()], total: 1, page: 1, limit: 10 };
  mocks.plans = [
    planFixture({ id: 'plan-pro', name: 'Pro', isActive: true }),
    planFixture({ id: 'plan-legacy', name: 'Legacy', isActive: false }),
  ];
  mocks.error = null;
  mocks.provisionError = null;
  mocks.lastParams = undefined;
  mocks.lastProvisionDto = undefined;
});

afterEach(() => {
  cleanup();
});

describe('OrganisationsPage', () => {
  it('opens organisation details from the default card and the list view', async () => {
    renderAt('/super-admin/organisations');

    expect(await screen.findByText('Northwind HVAC')).toBeInTheDocument();
    const directoryHeading = screen.getByRole('heading', {
      level: 1,
      name: 'Organisations',
    });
    const pageHeader = directoryHeading.closest('header');
    expect(pageHeader).not.toBeNull();
    const results = screen.getByRole('region', {
      name: 'Organisation results',
    });
    expect(
      within(pageHeader as HTMLElement).getByRole('button', {
        name: 'Provision organisation',
      }),
    ).toBeInTheDocument();
    // The description now lives in the header's info tooltip.
    expect(
      within(pageHeader as HTMLElement).getByRole('button', {
        name: /more information/i,
      }),
    ).toBeInTheDocument();
    expect(
      within(pageHeader as HTMLElement).getByLabelText('1 organisation total'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Manage organisations')).not.toBeInTheDocument();
    expect(
      screen.getByText('Owner: owner@northwind.example'),
    ).toBeInTheDocument();
    expect(screen.getByText('Plan: Pro')).toBeInTheDocument();
    expect(screen.getByText('View')).toBeInTheDocument();
    expect(screen.queryByText('View organisation')).not.toBeInTheDocument();
    expect(screen.queryByText('northwind')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    const countBadge = within(pageHeader as HTMLElement).getByLabelText(
      '1 organisation total',
    );
    expect(countBadge).not.toHaveAttribute('data-appearance', 'tinted');
    expect(screen.getByText('Active')).not.toHaveAttribute(
      'data-appearance',
      'tinted',
    );

    const nameLink = screen.getByText('Northwind HVAC').closest('a');
    expect(nameLink).toHaveAttribute(
      'href',
      '/super-admin/organisations/org-1/overview',
    );
    expect(nameLink).toHaveClass('after:inset-0');

    fireEvent.click(screen.getByLabelText('List view'));
    const tableCard = screen.getByRole('table').closest('[data-slot="card"]');
    expect(tableCard).not.toBeNull();
    expect(tableCard).not.toContainElement(pageHeader);
    expect(screen.getByText('owner@northwind.example')).toBeInTheDocument();
    expect(screen.queryByText('northwind')).not.toBeInTheDocument();
  });

  it('forwards status URL params to the query so deep-links pre-filter', async () => {
    renderAt('/super-admin/organisations?status=suspended');
    await screen.findByText('Northwind HVAC');
    expect((mocks.lastParams as { status?: string })?.status).toBe('suspended');
  });

  it('clears a directory search from the search field', async () => {
    renderAt('/super-admin/organisations?search=northwind');
    await screen.findByText('Northwind HVAC');

    const search = screen.getByRole('textbox', {
      name: 'Search organisations',
    });
    expect(search).toHaveValue('northwind');
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(search).toHaveValue('');
  });

  it('forwards subscriptionStatus URL params to the query', async () => {
    renderAt('/super-admin/organisations?subscriptionStatus=past_due');
    await screen.findByText('Northwind HVAC');
    expect(
      (mocks.lastParams as { subscriptionStatus?: string })?.subscriptionStatus,
    ).toBe('past_due');
  });

  it('forwards planId URL params and normalizes FREE_PLAN_ID to free', async () => {
    renderAt('/super-admin/organisations?planId=plan-pro');
    await screen.findByText('Northwind HVAC');
    expect((mocks.lastParams as { planId?: string })?.planId).toBe('plan-pro');

    cleanup();
    renderAt(
      '/super-admin/organisations?planId=00000000-0000-0000-0000-000000000001',
    );
    await screen.findByText('Northwind HVAC');
    expect((mocks.lastParams as { planId?: string })?.planId).toBe('free');
  });

  it('filters organisations by plan and clears the plan filter', async () => {
    renderAt('/super-admin/organisations');
    await screen.findByText('Northwind HVAC');

    const planTrigger = screen.getByRole('combobox', {
      name: 'Filter organisations by plan',
    });
    fireEvent.click(planTrigger);

    expect(
      await screen.findByRole('option', { name: 'Free' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'Legacy (Inactive)' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('option', { name: 'Pro' }));

    await waitFor(() =>
      expect((mocks.lastParams as { planId?: string })?.planId).toBe(
        'plan-pro',
      ),
    );

    const pageHeader = screen
      .getByRole('heading', { level: 1, name: 'Organisations' })
      .closest('header') as HTMLElement;
    const clearButton = within(pageHeader).getByRole('button', {
      name: 'Clear filters',
    });
    expect(clearButton).toHaveTextContent('');
    fireEvent.click(clearButton);

    await waitFor(() =>
      expect((mocks.lastParams as { planId?: string })?.planId).toBeUndefined(),
    );
  });

  it('requires owner email in Provision dialog and shows owner-exists warning beneath the input', async () => {
    mocks.provisionError = Object.assign(new Error('Conflict'), {
      response: {
        status: 409,
        data: {
          code: 'OWNER_EMAIL_EXISTS',
          message:
            'This email is already associated with an organisation owner.',
        },
      },
    });

    renderAt('/super-admin/organisations');
    await screen.findByText('Northwind HVAC');

    fireEvent.click(
      screen.getByRole('button', { name: 'Provision organisation' }),
    );

    expect(
      await screen.findByText('Provision a new organisation'),
    ).toBeInTheDocument();
    expect(screen.getByText('(auto-generated)')).toBeInTheDocument();
    expect(
      screen.queryByText(/Creates a fresh customer organisation/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Idempotency key/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Leave blank to create an ownerless org/i),
    ).not.toBeInTheDocument();

    const submitButton = screen.getByRole('button', { name: 'Provision' });
    fireEvent.change(screen.getByLabelText(/Organisation name/i), {
      target: { value: 'Acme Corp' },
    });
    const slugInput = screen.getByLabelText(/Slug/i);
    expect(slugInput).toHaveValue('acme-corp');
    fireEvent.change(slugInput, {
      target: { value: 'Acme_Corp-2026 !@#$' },
    });
    expect(slugInput).toHaveValue('Acme_Corp-2026');

    fireEvent.change(screen.getByLabelText(/Reason/i), {
      target: { value: 'Enterprise onboarding request' },
    });
    expect(submitButton).toBeDisabled();

    const ownerEmailInput = screen.getByLabelText(/Owner email/i);
    fireEvent.change(ownerEmailInput, {
      target: { value: 'owner@northwind.example' },
    });
    expect(submitButton).toBeEnabled();

    fireEvent.click(submitButton);

    expect(
      await screen.findByText(
        'This email is already associated with an organisation owner.',
      ),
    ).toBeInTheDocument();
    expect(ownerEmailInput).toHaveAttribute('aria-invalid', 'true');

    fireEvent.change(ownerEmailInput, {
      target: { value: 'new-owner@acme.example' },
    });
    expect(
      screen.queryByText(
        'This email is already associated with an organisation owner.',
      ),
    ).not.toBeInTheDocument();
  });

  it('renders an error state with a retry action when the list call fails', async () => {
    mocks.page = null;
    mocks.error = new Error('backend unavailable');

    renderAt('/super-admin/organisations');

    expect(
      await screen.findByText('Could not load organisations'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry/i })).toBeInTheDocument();
  });

  it('renders an empty state when the list is genuinely empty', async () => {
    mocks.page = { data: [], total: 0, page: 1, limit: 10 };

    renderAt('/super-admin/organisations');

    expect(await screen.findByText('No organisations yet')).toBeInTheDocument();
  });
});
