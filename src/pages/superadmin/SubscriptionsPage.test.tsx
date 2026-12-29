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
import type {
  GlobalBillingActivityRow,
  GlobalChargeRow,
  GlobalSubscriptionRow,
} from '@/api/superAdminBillingOperations';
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
  createdAt: '2026-06-15T10:00:00.000Z',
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

const chargeRow: GlobalChargeRow = {
  id: 'ord-1',
  subscriptionId: 'sub-1',
  organisationId: 'org-1',
  organisationName: 'Acme HVAC',
  planName: 'Growth',
  stripeInvoiceId: 'in_123',
  razorpayInvoiceId: null,
  gateway: 'stripe',
  status: 'paid',
  currency: 'usd',
  totalAmount: 4900,
  createdAt: '2026-12-20T00:00:00.000Z',
  hostedInvoiceUrl: 'https://invoice.stripe.com/i/in_123',
  receiptUrl: 'https://pay.stripe.com/receipts/in_123',
};

const activityRow: GlobalBillingActivityRow = {
  id: 'log-1',
  subscriptionId: 'sub-1',
  orderId: 'ord-1',
  eventType: 'admin.payment_hold_imposed',
  oldStatus: 'active',
  newStatus: 'active',
  createdAt: '2026-12-28T10:00:00.000Z',
  organisationId: 'org-1',
  organisationName: 'Acme HVAC',
  gateway: 'stripe',
  amount: 4900,
  currency: 'usd',
  actorEmail: 'admin@synkazo.test',
  reason: 'Pending verification check',
  planName: 'Growth',
  gatewaySubscriptionId: 'sub_provider',
  paymentReferenceId: 'pi_123',
  environment: 'production',
  summary: 'Super Admin imposed payment hold',
  origin: 'admin',
  invoiceId: 'in_123',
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
    vi.mocked(superAdminBillingOperationsApi.subscriptions).mockResolvedValue({
      data: [subscription],
      total: 1,
      page: 1,
      limit: 20,
    });
    vi.mocked(superAdminBillingOperationsApi.charges).mockResolvedValue({
      data: [chargeRow],
      total: 1,
      page: 1,
      limit: 20,
    });
    vi.mocked(superAdminBillingOperationsApi.activity).mockResolvedValue({
      data: [activityRow],
      total: 1,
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
    vi.mocked(superAdminBillingOperationsApi.charge).mockResolvedValue({
      id: 'ord-1',
      organisationId: 'org-1',
      organisationName: 'Acme HVAC',
      subscriptionId: 'sub-1',
      isCurrentSubscription: true,
      gateway: 'razorpay',
      status: 'paid',
      environment: 'production',
      currency: 'usd',
      subtotal: 4900,
      discountAmount: 0,
      taxAmount: 0,
      totalAmount: 4900,
      amountPaid: 4900,
      refundedAmount: 0,
      netCollected: 4900,
      couponCode: null,
      invoiceNumber: 'in_123',
      stripeInvoiceId: 'in_123',
      razorpayInvoiceId: null,
      stripePaymentIntentId: 'pi_123',
      stripeChargeId: null,
      razorpayPaymentId: null,
      receiptUrl: 'https://pay.stripe.com/receipts/in_123',
      hostedInvoiceUrl: 'https://invoice.stripe.com/i/in_123',
      cardBrand: 'visa',
      cardLast4: '4242',
      periodStart: '2026-12-01T00:00:00.000Z',
      periodEnd: '2027-01-01T00:00:00.000Z',
      createdAt: '2026-12-20T00:00:00.000Z',
      paidAt: '2026-12-20T00:01:00.000Z',
      attempts: [],
    });
  });

  it('defaults to Live and opens a scoped inspector without leaving the list', async () => {
    renderPage();
    await screen.findByText('Acme HVAC');
    expect(superAdminBillingOperationsApi.subscriptions).toHaveBeenCalledWith(
      expect.objectContaining({
        environment: 'production',
        page: 1,
        sortBy: 'createdAt',
        sortOrder: 'desc',
      }),
    );
    expect(
      screen.queryByRole('combobox', { name: 'Upcoming milestone' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Next page' }),
    ).not.toBeInTheDocument();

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

    fireEvent.click(screen.getByRole('button', { name: 'Charges' }));
    const invoiceLink = await screen.findByRole('link', {
      name: /View invoice/,
    });
    expect(invoiceLink).toHaveAttribute(
      'href',
      'https://invoice.stripe.com/i/in_123',
    );
  });

  it('loads Test records only after the explicit mode selection and omits currencies & refund actions on charges', async () => {
    renderPage('/super-admin/subscriptions?mode=test&tab=charges');
    await waitFor(() =>
      expect(superAdminBillingOperationsApi.charges).toHaveBeenCalledWith(
        expect.objectContaining({
          environment: 'sandbox',
          sortBy: 'createdAt',
          sortOrder: 'desc',
        }),
      ),
    );
    expect(
      screen.queryByRole('combobox', { name: 'Currency' }),
    ).not.toBeInTheDocument();
    expect(superAdminBillingOperationsApi.subscriptions).not.toHaveBeenCalled();

    fireEvent.click(await screen.findByText('in_123'));
    await waitFor(() =>
      expect(superAdminBillingOperationsApi.charge).toHaveBeenCalledWith(
        'ord-1',
        'sandbox',
      ),
    );
    expect(
      screen.queryByRole('navigation', { name: 'Inspector sections' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Refund remaining amount/i }),
    ).not.toBeInTheDocument();
  });

  it('preserves deep-linked Marketplace origin filter and shows clear filters button', async () => {
    renderPage('/super-admin/subscriptions?subscriptionOrigin=marketplace');
    await waitFor(() =>
      expect(superAdminBillingOperationsApi.subscriptions).toHaveBeenCalledWith(
        expect.objectContaining({ subscriptionOrigin: 'marketplace' }),
      ),
    );
    const clearBtn = await screen.findByRole('button', {
      name: 'Clear filters',
    });
    fireEvent.click(clearBtn);
    await waitFor(() =>
      expect(superAdminBillingOperationsApi.subscriptions).toHaveBeenCalledWith(
        expect.objectContaining({ subscriptionOrigin: undefined, page: 1 }),
      ),
    );
  });

  it('renders activity timeline without view switcher or drawer, and expands rows inline', async () => {
    renderPage('/super-admin/subscriptions?tab=activity');
    await screen.findByText('Payment Hold Imposed');
    expect(
      screen.queryByRole('button', { name: 'Payments only' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Table view' }),
    ).not.toBeInTheDocument();

    const trigger = screen.getByRole('button', { name: /Acme HVAC/i });
    fireEvent.click(trigger);
    await screen.findByRole('link', { name: /Open organisation billing/ });
    expect(screen.getAllByText('Pending verification check').length).toBeGreaterThanOrEqual(2);
    expect(
      screen.getByRole('link', { name: /Open organisation billing/ }),
    ).toHaveAttribute('href', '/super-admin/organisations/org-1/billing');
    expect(superAdminBillingOperationsApi.subscription).not.toHaveBeenCalled();
  });

  it('shows pagination only when total exceeds one page and supports sorting by Date created', async () => {
    vi.mocked(superAdminBillingOperationsApi.subscriptions).mockResolvedValue({
      data: [subscription],
      total: 45,
      page: 1,
      limit: 20,
    });
    renderPage();
    await screen.findByText('Acme HVAC');
    expect(
      screen.getByRole('button', { name: 'Next page' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Date created' }));
    await waitFor(() =>
      expect(superAdminBillingOperationsApi.subscriptions).toHaveBeenCalledWith(
        expect.objectContaining({ sortBy: 'createdAt', sortOrder: 'asc' }),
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
