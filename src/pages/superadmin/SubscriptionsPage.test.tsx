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

import { superAdminBillingOperationsApi } from '@/api/superAdminBillingOperations';
import type { GlobalSubscriptionRow } from '@/api/superAdminBillingOperations';
import SubscriptionsPage from './SubscriptionsPage';

vi.mock('@/api/superAdminBillingOperations', () => ({
  superAdminBillingOperationsApi: {
    planOptions: vi.fn(),
    currencyOptions: vi.fn(),
    subscriptions: vi.fn(),
    charges: vi.fn(),
    activity: vi.fn(),
    subscription: vi.fn(),
    charge: vi.fn(),
    exportCharges: vi.fn(),
    syncGateway: vi.fn(),
    retryCharge: vi.fn(),
    refundCharge: vi.fn(),
    setPaymentHold: vi.fn(),
  },
}));

const subscription: GlobalSubscriptionRow = {
  organisationId: 'org-1',
  organisationName: 'Acme HVAC',
  ownerEmail: 'owner@acme.test',
  planAccessSource: 'stripe_subscription',
  paymentHoldActive: false,
  subscriptionId: 'sub-1',
  status: 'active',
  gateway: 'stripe',
  source: null,
  cancelAtPeriodEnd: false,
  currentPeriodEnd: '2027-01-01T00:00:00.000Z',
  trialEndsAt: null,
  pendingPlanChangeAt: null,
  planId: 'plan-1',
  planName: 'Growth',
  interval: 'month',
  priceAmount: 4900,
  currency: 'usd',
};

function renderPage(initial = '/super-admin/subscriptions') {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initial]}>
        <Routes>
          <Route
            path="/super-admin/subscriptions"
            element={<SubscriptionsPage />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('SubscriptionsPage', () => {
  afterEach(cleanup);

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(superAdminBillingOperationsApi.planOptions).mockResolvedValue([
      { id: 'plan-1', name: 'Growth' },
    ]);
    vi.mocked(superAdminBillingOperationsApi.currencyOptions).mockResolvedValue(
      ['usd', 'inr'],
    );
    vi.mocked(superAdminBillingOperationsApi.subscriptions).mockResolvedValue({
      data: [subscription],
      total: 1,
      page: 1,
      limit: 20,
    });
    vi.mocked(superAdminBillingOperationsApi.charges).mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      limit: 20,
    });
    vi.mocked(superAdminBillingOperationsApi.activity).mockResolvedValue({
      data: [],
      total: 0,
      page: 1,
      limit: 20,
    });
    vi.mocked(superAdminBillingOperationsApi.subscription).mockResolvedValue({
      isCurrentSubscription: true,
      organisation: {
        id: 'org-1',
        name: 'Acme HVAC',
        ownerEmail: 'owner@acme.test',
        paymentHoldActive: false,
        manualHoldReason: null,
        planAccessSource: 'stripe_subscription',
      },
      subscription: {
        id: 'sub-1',
        status: 'active',
        gateway: 'stripe',
        source: null,
        providerStatus: null,
        stripeSubscriptionId: 'sub_provider',
        razorpaySubscriptionId: null,
        stripeCustomerId: 'cus_provider',
        razorpayCustomerId: null,
        currentPeriodStart: null,
        currentPeriodEnd: '2027-01-01T00:00:00.000Z',
        trialEndsAt: null,
        pendingPlanChangeAt: null,
        pendingPlanId: null,
        cancelAtPeriodEnd: false,
        canceledAt: null,
      },
      plan: { id: 'plan-1', name: 'Growth' },
      price: { amount: 4900, currency: 'usd', interval: 'month' },
      environment: 'production',
    });
  });

  it('defaults to Live and opens a scoped inspector without leaving the list', async () => {
    renderPage();
    await screen.findByText('Acme HVAC');
    expect(superAdminBillingOperationsApi.subscriptions).toHaveBeenCalledWith(
      expect.objectContaining({ environment: 'production', page: 1 }),
    );
    fireEvent.click(screen.getByText('Acme HVAC'));
    await waitFor(() =>
      expect(superAdminBillingOperationsApi.subscription).toHaveBeenCalledWith(
        'org-1',
        'production',
      ),
    );
    expect(
      await screen.findByRole('link', { name: /Manage organisation billing/ }),
    ).toHaveAttribute('href', '/super-admin/organisations/org-1/billing');
  });

  it('loads Test records only after the explicit mode selection', async () => {
    renderPage('/super-admin/subscriptions?mode=test&tab=charges');
    await waitFor(() =>
      expect(superAdminBillingOperationsApi.charges).toHaveBeenCalledWith(
        expect.objectContaining({ environment: 'sandbox' }),
      ),
    );
    expect(superAdminBillingOperationsApi.subscriptions).not.toHaveBeenCalled();
  });

  it('preserves a deep-linked Marketplace origin filter', async () => {
    renderPage('/super-admin/subscriptions?subscriptionOrigin=marketplace');
    await waitFor(() =>
      expect(superAdminBillingOperationsApi.subscriptions).toHaveBeenCalledWith(
        expect.objectContaining({ subscriptionOrigin: 'marketplace' }),
      ),
    );
  });

  it('requires the organisation name and an audit reason before gateway sync', async () => {
    vi.mocked(superAdminBillingOperationsApi.syncGateway).mockResolvedValue({
      subscriptionId: 'sub-1',
      gateway: 'stripe',
      status: 'active',
      environment: 'production',
    });
    renderPage();
    fireEvent.click(await screen.findByText('Acme HVAC'));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Sync Gateway' }),
    );
    const dialog = screen.getByRole('dialog', { name: 'Sync Gateway' });
    const submit = within(dialog).getByRole('button', { name: 'Sync Gateway' });
    expect(submit).toBeDisabled();
    fireEvent.change(
      within(dialog).getByLabelText(/Type Acme HVAC to confirm/),
      {
        target: { value: 'Acme HVAC' },
      },
    );
    fireEvent.change(within(dialog).getByLabelText(/Reason/), {
      target: { value: 'Missed provider webhook' },
    });
    await waitFor(() => expect(submit).toBeEnabled());
    fireEvent.click(submit);
    await waitFor(() =>
      expect(superAdminBillingOperationsApi.syncGateway).toHaveBeenCalledWith(
        'org-1',
        'production',
        'Missed provider webhook',
      ),
    );
  });
});
