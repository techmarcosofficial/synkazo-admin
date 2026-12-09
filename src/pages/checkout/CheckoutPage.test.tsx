import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import CheckoutPage from './CheckoutPage';

vi.mock('@/components/theme-provider', () => ({
  useTheme: () => ({ theme: 'dark' }),
}));
vi.mock('@/lib/stripe', () => ({
  useStripeClient: () => ({
    stripePromise: Promise.resolve(null),
    isStripeConfigured: false,
    isLoading: false,
  }),
}));
vi.mock('@/lib/synkazoAuth', () => ({
  useSynkazoAuth: () => ({ currentUser: { id: 'u1', email: 'a@b.com', role: 'org_admin' } }),
}));
vi.mock('@/queries/usePaymentGateways', () => ({
  usePublicPaymentConfigQuery: () => ({
    data: { activeGateway: 'razorpay', razorpayKeyId: 'rzp_test_123' },
    isLoading: false,
  }),
}));
vi.mock('@/queries/useBilling', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/queries/useBilling')>();
  return {
    ...actual,
    usePlansQuery: () => ({
      data: [
        {
          id: 'plan-1',
          name: 'Pro',
          description: 'Pro tier',
          sortOrder: 1,
          prices: [
            {
              id: 'price-1',
              amount: 1000,
              currency: 'usd',
              billingInterval: 'month',
              discountPercent: null,
            },
          ],
          features: { max_jobs: '2', max_records_monthly: '20' },
        },
      ],
      isLoading: false,
    }),
    useSubscriptionQuery: () => ({ data: null, isLoading: false }),
    useRefreshPlanMutation: () => ({ mutateAsync: vi.fn() }),
    usePricingSettingsQuery: () => ({ data: { discountsEnabled: false } }),
    useCheckoutPreviewQuery: () => ({ data: null, isLoading: false }),
  };
});
vi.mock('./RazorpayCheckoutForm', () => ({
  RazorpayCheckoutForm: () => <div data-testid="razorpay-checkout-form" />,
  RazorpayChangePlanForm: () => <div data-testid="razorpay-change-plan-form" />,
}));

describe('CheckoutPage', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders the checkout header, footer, and expanded checkout layout', () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const { container } = render(
      <MemoryRouter initialEntries={['/checkout?plan=plan-1&interval=month']}>
        <QueryClientProvider client={client}>
          <CheckoutPage />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(document.querySelector('header')).toBeInTheDocument();
    expect(document.querySelector('footer')).toBeInTheDocument();
    expect(screen.getByText('Secure checkout')).toBeInTheDocument();
    expect(screen.getByText(/All rights reserved/i)).toBeInTheDocument();
    expect(screen.getByTestId('razorpay-checkout-form')).toBeInTheDocument();
    expect(container.querySelector('.max-w-6xl')).toBeInTheDocument();
  });
});
